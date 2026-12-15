import { eq } from "drizzle-orm";
import { db } from "../db";
import { academicData, internshipData, pmbData } from "../db/schema";
import { syncPmbIdentityToMagang, upsertInternshipFlags } from "./magang-sync";
import { isPasFotoKey, isPasFotoLengkap } from "./pas-foto";

/** Kunci dokumen PMB -> kolom penanda di pmb_data. */
export const pmbDocFieldMap: Record<string, string> = {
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
) {
	if (panel === "pmb") {
		const field = pmbDocFieldMap[key];
		if (!field) return;
		const set: Record<string, unknown> = {
			[field]: false,
			updatedAt: new Date(),
		};
		if (isPasFotoKey(key)) set.pasFoto = false;
		await db.update(pmbData).set(set).where(eq(pmbData.studentId, studentId));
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
) {
	if (panel === "pmb") {
		const field = pmbDocFieldMap[key];
		if (field) {
			await db
				.update(pmbData)
				.set({ [field]: true, updatedAt: new Date() } as never)
				.where(eq(pmbData.studentId, studentId));
		}
		if (isPasFotoKey(key)) {
			const row = await db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, studentId),
			});
			if (row && isPasFotoLengkap(row)) {
				await db
					.update(pmbData)
					.set({ pasFoto: true, updatedAt: new Date() })
					.where(eq(pmbData.studentId, studentId));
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
