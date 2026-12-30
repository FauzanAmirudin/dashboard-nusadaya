import { and, eq, isNull, like } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../../db";
import { crmData, crmLogs } from "../../db/schema";
import { beforeAccRevoke } from "../../lib/acc-revoke";
import { recordGraduationStatusAudit } from "../../lib/audit.service";
import {
	accKeysToSave,
	computeCrmChecklist,
	crmStatusFor,
} from "../../lib/crm-checklist";
import { withCrmRow } from "../../lib/crm-store";
import { hasRole } from "../../lib/permissions";
import { crmWaitingPaymentGuard, invalidateCrmCaches } from "./crm";

const SESI_BERAKHIR = {
	success: false,
	message: "Sesi login berakhir. Silakan login kembali.",
};

/** Grup catatan monitoring yang belum punya catatan aktif (bukan arsip). */
async function monitoringWithoutNotes(studentId: number): Promise<string[]> {
	const hasNote = async (prefix: string) =>
		Boolean(
			await db.query.crmLogs.findFirst({
				where: and(
					eq(crmLogs.studentId, studentId),
					like(crmLogs.logType, prefix),
					isNull(crmLogs.archivedAt),
				),
				columns: { id: true },
			}),
		);
	return [
		...((await hasNote("orang_tua_%")) ? [] : ["Monitoring Orang Tua"]),
		...((await hasNote("industri_%")) ? [] : ["Monitoring Industri"]),
	];
}

/** ACC hanya boleh bila checklist CRM lengkap (sumber: lib/crm-checklist). */
async function giveAcc(context: any) {
	const { params, set } = context;
	const user = context.user;
	const id = Number(params.id);
	if (!user) {
		set.status = 401;
		return SESI_BERAKHIR;
	}
	if (!hasRole(user, "crm", "superadmin")) {
		set.status = 403;
		return {
			success: false,
			message:
				"Akses ditolak: Hanya role CRM dan Superadmin yang diizinkan memberikan ACC CRM.",
		};
	}

	// Flag monitoring harus didukung catatan nyata (hindari flag basi tanpa catatan)
	const tanpaCatatan = await monitoringWithoutNotes(id);

	// Baris dikunci: checklist yang diperiksa pasti checklist yang di-ACC,
	// walau staf lain mengubah data pada saat bersamaan
	const { checklist, before, granted } = await withCrmRow(
		id,
		{ user, request: context.request, reason: "pemberian ACC" },
		async (tx, current) => {
			const checklist = computeCrmChecklist(current);
			const granted = checklist.isComplete && tanpaCatatan.length === 0;
			if (granted) {
				await tx
					.update(crmData)
					.set({
						isAcc: true,
						accAt: new Date(),
						accBy: user.id,
						accChecklistKeys: accKeysToSave(checklist),
						status: "ACC",
					})
					.where(eq(crmData.studentId, id));
			}
			return {
				checklist,
				granted,
				before: { isAcc: current.isAcc, status: current.status },
			};
		},
	);
	if (!checklist.isComplete) {
		set.status = 400;
		return {
			success: false,
			code: "CRM_CHECKLIST",
			message: `Semua ${checklist.total} indikator CRM harus selesai sebelum ACC. Belum: ${checklist.missing.join(", ")}.`,
		};
	}
	if (!granted) {
		set.status = 400;
		return {
			success: false,
			code: "CRM_MONITORING_NOTES",
			message: `ACC ditolak: belum ada catatan untuk ${tanpaCatatan.join(", ")}.`,
		};
	}

	await recordGraduationStatusAudit({
		user,
		studentId: id,
		panel: "crm",
		action: "CRM_ACC_GRANTED",
		entity: "crm_data",
		entityId: id,
		targetLabel: "Persetujuan (ACC) Panel CRM",
		beforeData: { isAcc: Boolean(before.isAcc), status: before.status ?? null },
		afterData: {
			isAcc: true,
			status: "ACC",
			accChecklistKeys: accKeysToSave(checklist),
		},
		summary: "Memberikan ACC kelayakan pada panel CRM",
		request: context.request,
	});

	await invalidateCrmCaches(id);
	return { success: true };
}

/** Batal ACC: dipakai oleh DELETE /crm/acc dan POST /crm/cancel-acc (rute lama). */
async function cancelAcc(context: any) {
	const { params, set } = context;
	const user = context.user;
	if (!user) {
		set.status = 401;
		return SESI_BERAKHIR;
	}
	if (!hasRole(user, "crm", "superadmin")) {
		set.status = 403;
		return {
			success: false,
			message:
				"Akses ditolak: Hanya role CRM dan Superadmin yang diizinkan membatalkan ACC CRM.",
		};
	}
	const id = Number(params.id);
	// Setelah direktur menyetujui hanya superadmin; dicatat & mahasiswa diberi tahu
	const revoked = await beforeAccRevoke({
		studentId: id,
		panel: "crm",
		user,
		reason: (context.query?.alasan ?? "") as string,
	});
	if (revoked) {
		set.status = revoked.status;
		return { success: false, message: revoked.message };
	}
	const change = await withCrmRow(
		id,
		{ user, request: context.request, reason: "pembatalan ACC" },
		async (tx, current) => {
			// Sudah tidak ACC: tidak ada yang diubah maupun dicatat
			if (!current.isAcc) return null;
			const checklist = computeCrmChecklist(current);
			const status = crmStatusFor(checklist.completed, checklist.total, false);
			await tx
				.update(crmData)
				.set({
					isAcc: false,
					accAt: null,
					accBy: null,
					accChecklistKeys: null,
					status,
				})
				.where(eq(crmData.studentId, id));
			return { before: current.status ?? null, status };
		},
	);

	if (change) {
		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "crm",
			action: "CRM_ACC_REVOKED",
			entity: "crm_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Panel CRM",
			beforeData: { isAcc: true, status: change.before },
			afterData: { isAcc: false, status: change.status },
			summary: `Membatalkan ACC panel CRM (status kembali menjadi ${change.status})`,
			request: context.request,
		});
	}

	await invalidateCrmCaches(id);
	return { success: true };
}

export const crmAccRoutes = new Elysia()
	.onBeforeHandle(crmWaitingPaymentGuard)
	.post("/:id/crm/acc", (context) => giveAcc(context))
	// DELETE /crm/acc dan POST /crm/cancel-acc (cadangan di web) melakukan hal yang sama
	.delete("/:id/crm/acc", (context) => cancelAcc(context))
	.post("/:id/crm/cancel-acc", (context) => cancelAcc(context));
