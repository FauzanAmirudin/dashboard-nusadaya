import { and, eq, like } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../../db";
import { crmData, crmLogs } from "../../db/schema";
import { beforeAccRevoke } from "../../lib/acc-revoke";
import { computeCrmChecklist, crmStatusFor } from "../../lib/crm-checklist";
import { hasRole } from "../../lib/permissions";
import { crmWaitingPaymentGuard, invalidateCrmCaches } from "./crm";

const SESI_BERAKHIR = {
	success: false,
	message: "Sesi login berakhir. Silakan login kembali.",
};

/** ACC hanya boleh bila 12 indikator CRM lengkap (sumber: lib/crm-checklist). */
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

	const currentCrm = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, id),
	});
	const { items, totalChecks, isAllChecksDone } =
		computeCrmChecklist(currentCrm);
	if (!isAllChecksDone) {
		const belum = items.filter((i) => !i.done).map((i) => i.name);
		set.status = 400;
		return {
			success: false,
			message: `Semua ${totalChecks} indikator CRM harus selesai sebelum ACC. Belum: ${belum.join(", ")}.`,
		};
	}

	// Flag monitoring harus didukung catatan nyata (hindari flag basi tanpa catatan)
	const adaLog = async (prefix: string) =>
		Boolean(
			await db.query.crmLogs.findFirst({
				where: and(eq(crmLogs.studentId, id), like(crmLogs.logType, prefix)),
				columns: { id: true },
			}),
		);
	const tanpaCatatan = [
		...((await adaLog("orang_tua_%")) ? [] : ["Monitoring Orang Tua"]),
		...((await adaLog("industri_%")) ? [] : ["Monitoring Industri"]),
	];
	if (tanpaCatatan.length) {
		set.status = 400;
		return {
			success: false,
			message: `ACC ditolak: belum ada catatan untuk ${tanpaCatatan.join(", ")}.`,
		};
	}

	await db
		.update(crmData)
		.set({ isAcc: true, accAt: new Date(), accBy: user.id, status: "ACC" })
		.where(eq(crmData.studentId, id));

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

	const currentCrm = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, id),
	});
	const { completedCount, totalChecks } = computeCrmChecklist(currentCrm);

	await db
		.update(crmData)
		.set({
			isAcc: false,
			accAt: null,
			accBy: null,
			status: crmStatusFor(completedCount, totalChecks, false),
		})
		.where(eq(crmData.studentId, id));

	await invalidateCrmCaches(id);
	return { success: true };
}

export const crmAccRoutes = new Elysia()
	.onBeforeHandle(crmWaitingPaymentGuard)
	.post("/:id/crm/acc", (context) => giveAcc(context))
	.delete("/:id/crm/acc", (context) => cancelAcc(context))
	.post("/:id/crm/cancel-acc", (context) => cancelAcc(context));
