import { eq } from "drizzle-orm";
import { db } from "../db";
import { feeDisbursementLogs, feeShareRecipients } from "../db/schema";
import { type AuthUser, hasRole } from "./permissions";
import { FEE_RECIPIENT_FIELDS, recordPmbChange } from "./pmb-audit";

export const FEE_STATUSES = [
	"belum_dibayarkan",
	"cair_sebagian",
	"sudah_dibayarkan",
] as const;

export function feeStatusFromDisbursement(paid: number, nominal: number) {
	if (paid >= nominal && nominal > 0) return "sudah_dibayarkan";
	if (paid > 0) return "cair_sebagian";
	return "belum_dibayarkan";
}

type Failure = { ok: false; status: number; message: string };
type Success = { ok: true; studentId: number };

const rupiah = (value: number) => `Rp ${value.toLocaleString("id-ID")}`;

/**
 * Aturan tunggal perubahan penerima fee, dipakai route PMB maupun Finance:
 * data penerima & nominal diisi PMB/Finance, status pencairan hanya Finance,
 * dan status selalu sejalan dengan riwayat pencairan.
 */
export async function updateFeeRecipient(options: {
	recipientId: number;
	/** Bila diisi, penerima harus milik mahasiswa ini */
	studentId?: number;
	body: Record<string, any>;
	user: AuthUser;
	request?: Request;
	/** Panel asal perubahan untuk audit trail */
	panel?: "pmb" | "finance";
}): Promise<Failure | Success> {
	const { recipientId, studentId, body, user } = options;
	let audit: {
		before: Record<string, unknown>;
		after: Record<string, unknown>;
	} | null = null;

	const result = await db.transaction(
		async (tx): Promise<Failure | Success> => {
			const [recipient] = await tx
				.select()
				.from(feeShareRecipients)
				.where(eq(feeShareRecipients.id, recipientId))
				.for("update");
			if (
				!recipient ||
				(studentId !== undefined && recipient.studentId !== studentId)
			) {
				return {
					ok: false,
					status: 404,
					message: "Penerima fee tidak ditemukan",
				};
			}

			const statusChange =
				body.statusPencairan !== undefined &&
				body.statusPencairan !== recipient.statusPencairan;
			if ((statusChange || body.tanggalCair) && !hasRole(user, "finance")) {
				return {
					ok: false,
					status: 403,
					message: "Status pencairan fee hanya dapat diubah oleh tim Finance.",
				};
			}
			if (
				statusChange &&
				!(FEE_STATUSES as readonly string[]).includes(body.statusPencairan)
			) {
				return {
					ok: false,
					status: 400,
					message: "Status pencairan tidak valid",
				};
			}

			const logs = await tx
				.select({ amount: feeDisbursementLogs.amount })
				.from(feeDisbursementLogs)
				.where(eq(feeDisbursementLogs.recipientId, recipientId));
			const paid = logs.reduce((sum, log) => sum + (log.amount || 0), 0);

			const updates: Record<string, any> = { updatedAt: new Date() };
			for (const key of [
				"kategori",
				"namaReferral",
				"namaInstitusi",
				"noHp",
				"noRekening",
				"namaBank",
			]) {
				if (body[key] !== undefined) updates[key] = body[key];
			}

			let nominalChanged = false;
			if (body.nominalFee !== undefined) {
				const nominal = Number(body.nominalFee);
				if (
					!Number.isInteger(nominal) ||
					nominal < 0 ||
					nominal > 999_999_999
				) {
					return {
						ok: false,
						status: 400,
						message: "Nominal fee harus bilangan bulat 0 - 999.999.999",
					};
				}
				if (nominal < paid) {
					return {
						ok: false,
						status: 400,
						message: `Nominal fee (${rupiah(nominal)}) tidak boleh di bawah total yang sudah dicairkan (${rupiah(paid)}).`,
					};
				}
				updates.nominalFee = nominal;
				nominalChanged = nominal !== (recipient.nominalFee || 0);
			}

			// Ditandai dibayar tanpa catatan termin: nominal adalah jumlah yang sudah
			// diterima, jadi baru boleh diubah setelah Finance membatalkan tandanya
			if (
				nominalChanged &&
				!statusChange &&
				logs.length === 0 &&
				recipient.statusPencairan === "sudah_dibayarkan"
			) {
				return {
					ok: false,
					status: 400,
					message:
						"Fee ini sudah ditandai dibayar. Batalkan tanda cair di Panel Finance sebelum mengubah nominal.",
				};
			}

			if (statusChange) {
				updates.statusPencairan = body.statusPencairan;
				if (body.statusPencairan === "sudah_dibayarkan") {
					updates.tanggalCair = body.tanggalCair
						? new Date(body.tanggalCair)
						: new Date();
				} else if (body.statusPencairan === "belum_dibayarkan") {
					updates.tanggalCair = null;
				}
			} else if (nominalChanged && logs.length > 0) {
				// Ada riwayat pencairan: status mengikuti angka, bukan penandaan lama
				updates.statusPencairan = feeStatusFromDisbursement(
					paid,
					updates.nominalFee,
				);
			}

			await tx
				.update(feeShareRecipients)
				.set(updates)
				.where(eq(feeShareRecipients.id, recipientId));
			audit = { before: recipient, after: { ...recipient, ...updates } };
			return { ok: true, studentId: recipient.studentId };
		},
	);

	// Diisi di dalam transaksi; TypeScript tidak melacak penugasan di callback
	const captured = audit as {
		before: Record<string, unknown>;
		after: Record<string, unknown>;
	} | null;
	if (result.ok && captured) {
		const { before, after } = captured;
		await recordPmbChange({
			user,
			request: options.request,
			studentId: result.studentId,
			panel: options.panel ?? "pmb",
			action: "FEE_RECIPIENT_UPDATED",
			entity: "fee_share_recipient",
			entityId: recipientId,
			label: `Penerima fee ${String(before.namaReferral ?? recipientId)}`,
			before,
			after,
			fields: FEE_RECIPIENT_FIELDS,
		});
	}
	return result;
}

/**
 * Penerima yang sudah punya riwayat pencairan tidak boleh dihapus.
 * Berkas invoice tidak dihapus fisik agar tetap ikut backup.
 */
export async function deleteFeeRecipient(options: {
	recipientId: number;
	studentId: number;
	user?: AuthUser;
	request?: Request;
}): Promise<Failure | Success> {
	const { recipientId, studentId } = options;
	let deleted: Record<string, unknown> | null = null;
	const result = await db.transaction(
		async (tx): Promise<Failure | Success> => {
			const [recipient] = await tx
				.select()
				.from(feeShareRecipients)
				.where(eq(feeShareRecipients.id, recipientId))
				.for("update");
			if (!recipient || recipient.studentId !== studentId) {
				return {
					ok: false,
					status: 404,
					message: "Penerima fee tidak ditemukan",
				};
			}
			const log = await tx
				.select({ id: feeDisbursementLogs.id })
				.from(feeDisbursementLogs)
				.where(eq(feeDisbursementLogs.recipientId, recipientId))
				.limit(1);
			if (log.length > 0 || recipient.statusPencairan !== "belum_dibayarkan") {
				return {
					ok: false,
					status: 400,
					message:
						"Penerima yang sudah memiliki pencairan tidak dapat dihapus. Batalkan pencairan di Panel Finance terlebih dahulu.",
				};
			}
			await tx
				.delete(feeShareRecipients)
				.where(eq(feeShareRecipients.id, recipientId));
			deleted = recipient;
			return { ok: true, studentId };
		},
	);

	const removed = deleted as Record<string, unknown> | null;
	if (result.ok && removed && options.user) {
		await recordPmbChange({
			user: options.user,
			request: options.request,
			studentId,
			action: "FEE_RECIPIENT_DELETED",
			entity: "fee_share_recipient",
			entityId: recipientId,
			label: `Penerima fee ${String(removed.namaReferral ?? recipientId)}`,
			before: removed,
			after: null,
			fields: FEE_RECIPIENT_FIELDS,
		});
	}
	return result;
}
