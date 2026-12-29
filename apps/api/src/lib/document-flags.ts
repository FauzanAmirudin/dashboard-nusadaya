import { eq } from "drizzle-orm";
import { db } from "../db";
import { academicData, internshipData, pmbData } from "../db/schema";
import { syncPmbIdentityToMagang, upsertInternshipFlags } from "./magang-sync";
import { isPasFotoKey, isPasFotoLengkap } from "./pas-foto";
import { applyPmbChecklist, PMB_DOC_FIELD_MAP } from "./pmb-checklist";

/** Kunci dokumen PMB -> kolom penanda di pmb_data (satu sumber dengan checklist PMB). */
export const pmbDocFieldMap = PMB_DOC_FIELD_MAP;

/** Kunci dokumen Magang -> penanda di internship_data. */
export const magangDocFieldMap: Record<
	string,
	Partial<typeof internshipData.$inferInsert>
> = {
	pas_foto: { praPasporPasFoto: true },
	ktm: { praPasporKtm: true },
	ktp: { praPasporKtp: true },
	kk: { praPasporKk: true },
	akta_kelahiran: { praPasporAktaKelahiran: true },
	surat_izin_ortu: { praPasporSuratIzinOrtu: true },
	sl21: { praPasporSl21: true },
	gap_year: { praPasporGapYear: true },
	los: { praPasporSkma: true, praPasporLos: true },
	skma: { praPasporSkma: true, praPasporLos: true },
	rekomendasi_disdik: { praPasporRekomendasiDisdik: true },
	ijazah: { praPasporIjazah: true },
	khs: { praPasporKhs: true },
	krs: { praPasporKrs: true },
	transkrip: { praPasporTranskrip: true },
	passport: { passportReady: true },
	interview: { interviewReady: true },
	mou: { mouReady: true, moaReady: true },
	loa: { loaConfirmed: true },
	contract: { contractReady: true },
	suhan: { suhanReady: true },
	mcu: { mcuReady: true },
	visa: { visaReady: true },
	ticket: { ticketReady: true },
	dokumentasi_keberangkatan: { dokumentasiReady: true },
	mitra_agen: { agenReady: true },
	asuransi_btn_bpjs: { asuransiBtnBpjsReady: true },
	asuransi_penempatan: { asuransiPenempatanReady: true },
	surat_keterangan_ahli_waris: { ahliWarisReady: true },
	sertifikasi_bahasa: { languageCertReady: true },
};

/** Buka kembali penanda "selesai" suatu berkas (dipakai saat berkas ditolak). */
export async function reopenDocumentFlag(
	panel: "pmb" | "magang" | "akademik",
	studentId: number,
	key: string,
	userId?: number | null,
) {
	if (panel === "pmb") {
		const field = pmbDocFieldMap[key];
		if (!field) return;
		// Lewat jalur checklist PMB: riwayat tercatat dan status dihitung ulang
		await applyPmbChecklist({
			studentId,
			changes: {
				[field]: false,
				...(isPasFotoKey(key) ? { pasFoto: false } : {}),
			},
			source: "reject",
			userId,
		});
	} else if (panel === "magang") {
		const flags = magangDocFieldMap[key];
		if (!flags) return;
		const off = Object.fromEntries(
			Object.keys(flags).map((k) => [k, false]),
		) as Partial<typeof internshipData.$inferInsert>;
		await upsertInternshipFlags(studentId, off);
	} else if (key === "assignments_completed") {
		await db
			.update(academicData)
			.set({ assignmentsCompleted: false, updatedAt: new Date() })
			.where(eq(academicData.studentId, studentId));
	}
}

/** True bila panel mahasiswa sudah di-ACC, sehingga unggahan baru ditutup. */
export async function isPanelLockedByAcc(
	panel: "pmb" | "magang" | "akademik",
	studentId: number,
) {
	if (panel === "pmb") {
		const r = await db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, studentId),
		});
		return !!r?.isAcc;
	}
	if (panel === "magang") {
		const r = await db.query.internshipData.findFirst({
			where: eq(internshipData.studentId, studentId),
		});
		return !!r?.isAcc;
	}
	const r = await db.query.academicData.findFirst({
		where: eq(academicData.studentId, studentId),
	});
	return !!r?.isAcc;
}

/** Pasang penanda "selesai" setelah berkas mahasiswa disetujui staf. */
export async function applyDocumentFlag(
	panel: "pmb" | "magang" | "akademik",
	studentId: number,
	key: string,
	userId?: number | null,
) {
	if (panel === "pmb") {
		const field = pmbDocFieldMap[key];
		if (field) {
			await applyPmbChecklist({
				studentId,
				changes: { [field]: true },
				source: "upload",
				userId,
			});
		}
		if (isPasFotoKey(key)) {
			const row = await db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, studentId),
			});
			if (row && isPasFotoLengkap(row)) {
				await applyPmbChecklist({
					studentId,
					changes: { pasFoto: true },
					source: "upload",
					userId,
				});
			}
		}
		if (isPasFotoKey(key) || ["ktp", "kk", "ijazah"].includes(key)) {
			await syncPmbIdentityToMagang(studentId);
		}
	} else if (panel === "magang") {
		const flags = magangDocFieldMap[key];
		if (flags) await upsertInternshipFlags(studentId, flags);
	} else if (key === "assignments_completed") {
		await db
			.update(academicData)
			.set({ assignmentsCompleted: true, updatedAt: new Date() })
			.where(eq(academicData.studentId, studentId));
	}
}
