import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { pmbChecklistHistory, pmbData, pmbDocuments } from "../db/schema";
import { PMB_REQUIRED_DOC_FIELDS } from "./pmb-acc-requirements";

/** documentKey (nama berkas) -> kolom checklist di pmb_data */
export const PMB_DOC_FIELD_MAP: Record<string, string> = {
	pas_foto: "pasFoto",
	pas_foto_merah: "pasFotoMerah",
	pas_foto_putih: "pasFotoPutih",
	pas_foto_badan: "pasFotoBadan",
	pas_foto_senyum: "pasFotoSenyum",
	ktp: "docKtp",
	kk: "docKk",
	cv: "docCv",
	ijazah: "docIjazah",
	transkrip: "docTranskrip",
	passport_depan: "docPassportDepan",
	passport_visa: "docPassportVisa",
	skbm: "docSkbm",
	pre_mcu: "docPreMcu",
	mcu: "docMcu",
	bpjs: "docBpjs",
	sla: "docSla",
	sertifikasi_bahasa: "docSertifikasiBahasa",
	form_received: "formReceived",
	documents_complete: "documentsComplete",
	data_inputted: "dataInputted",
	initial_follow_up: "initialFollowUp",
};

export const PMB_CHECKLIST_FIELDS = [
	...new Set(Object.values(PMB_DOC_FIELD_MAP)),
];

/** Isian profil yang ikut tercatat di riwayat tetapi tidak memengaruhi status */
const PMB_PROFILE_FLAGS = ["isGapYear"];

export type ChecklistSource = "manual" | "upload" | "delete" | "reject";

/**
 * Status panel dari 13 berkas wajib. ACC dipertahankan selama semua berkas
 * wajib tetap lengkap (mencentang berkas opsional tidak menurunkan status).
 */
export function computePmbStatus(
	row: Record<string, unknown>,
): "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN" {
	const checked = PMB_REQUIRED_DOC_FIELDS.filter((k) => Boolean(row[k])).length;
	if (checked === PMB_REQUIRED_DOC_FIELDS.length) {
		return row.isAcc ? "ACC" : "AMAN";
	}
	return checked >= 4 ? "PROSES" : "BUTUH_PERHATIAN";
}

/**
 * Satu-satunya jalur perubahan checklist: hanya kolom yang dikirim yang
 * ditulis, setiap perubahan dicatat (siapa, kapan, sumber), lalu status
 * dihitung ulang. ACC dicabut bila ada berkas wajib yang tidak lagi tercentang.
 */
export async function applyPmbChecklist(options: {
	studentId: number;
	changes: Record<string, unknown>;
	source: ChecklistSource;
	userId?: number | null;
}) {
	const { studentId, source, userId } = options;

	await db.transaction(async (tx) => {
		// Kunci baris agar dua penyimpanan bersamaan tidak saling menimpa status
		const [current] = await tx
			.select()
			.from(pmbData)
			.where(eq(pmbData.studentId, studentId))
			.for("update");
		if (!current) return;

		const before = current as unknown as Record<string, unknown>;
		const updates: Record<string, boolean> = {};
		for (const field of [...PMB_CHECKLIST_FIELDS, ...PMB_PROFILE_FLAGS]) {
			const next = options.changes[field];
			if (typeof next !== "boolean") continue;
			if (Boolean(before[field]) !== next) updates[field] = next;
		}

		const merged = { ...before, ...updates };
		const requiredComplete = PMB_REQUIRED_DOC_FIELDS.every((k) =>
			Boolean(merged[k]),
		);
		if (!requiredComplete) {
			Object.assign(merged, { isAcc: false });
		}

		// Perubahan isian profil saja tidak boleh menyentuh status maupun ACC
		const checklistSent = PMB_CHECKLIST_FIELDS.some(
			(field) => typeof options.changes[field] === "boolean",
		);

		await tx
			.update(pmbData)
			.set({
				...updates,
				...(checklistSent ? { status: computePmbStatus(merged) } : {}),
				...(checklistSent && !requiredComplete
					? { isAcc: false, accAt: null, accBy: null }
					: {}),
				updatedAt: new Date(),
			})
			.where(eq(pmbData.studentId, studentId));

		const history = Object.entries(updates).map(([field, value]) => ({
			studentId,
			field,
			value,
			source,
			changedBy: userId ?? null,
		}));
		if (history.length > 0) {
			await tx.insert(pmbChecklistHistory).values(history);
		}
	});
}

/** Centang otomatis saat berkas diunggah. */
export async function checkPmbItemOnUpload(
	studentId: number,
	documentKey: string,
	userId?: number | null,
) {
	const field = PMB_DOC_FIELD_MAP[documentKey];
	if (!field) return;
	await applyPmbChecklist({
		studentId,
		changes: { [field]: true },
		source: "upload",
		userId,
	});
}

/** Buka centang bila berkas terakhir untuk kunci tersebut sudah dihapus. */
export async function uncheckPmbItemIfNoFile(
	studentId: number,
	documentKey: string,
	userId?: number | null,
) {
	const field = PMB_DOC_FIELD_MAP[documentKey];
	if (!field) return;
	const remaining = await db.query.pmbDocuments.findFirst({
		where: and(
			eq(pmbDocuments.studentId, studentId),
			eq(pmbDocuments.documentKey, documentKey),
		),
		columns: { id: true },
	});
	if (remaining) return;
	await applyPmbChecklist({
		studentId,
		changes: { [field]: false },
		source: "delete",
		userId,
	});
}
