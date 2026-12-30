import { and, eq } from "drizzle-orm";
import { db } from "../db";
import {
	financeData,
	financeSemesters,
	financeTalanganInstallments,
	internshipData,
} from "../db/schema";
import { computeFinanceAccRequirements } from "./finance-acc-requirements";

type FinanceUpdate = Partial<typeof financeData.$inferInsert>;

/** Status panel keuangan dari pos yang lunas. ACC batal bila syaratnya tidak lagi terpenuhi. */
export function hitungStatusAcc(
	finance: Record<string, unknown>,
): FinanceUpdate {
	const syarat = computeFinanceAccRequirements(finance);
	if (finance.isAcc && syarat.ok) return { status: "ACC" };
	return {
		status: syarat.ok ? "AMAN" : syarat.done > 0 ? "PROSES" : "BUTUH_PERHATIAN",
		...(finance.isAcc ? { isAcc: false, accAt: null, accBy: null } : {}),
	};
}

/** Simpan perubahan tanda lunas, lalu sesuaikan status panel dan ACC. */
export async function simpanTandaLunas(studentId: number, ubah: FinanceUpdate) {
	const current = await db.query.financeData.findFirst({
		where: eq(financeData.studentId, studentId),
	});
	if (!current) return;
	await db
		.update(financeData)
		.set({
			...ubah,
			...hitungStatusAcc({ ...current, ...ubah }),
			updatedAt: new Date(),
		})
		.where(eq(financeData.studentId, studentId));
}

/** Tahap talangan yang pembayarannya sudah penuh. */
async function tahapPenuh(studentId: number) {
	const [f, semesterDitalangi, pembayaran] = await Promise.all([
		db.query.financeData.findFirst({
			where: eq(financeData.studentId, studentId),
		}),
		db.query.financeSemesters.findMany({
			where: and(
				eq(financeSemesters.studentId, studentId),
				eq(financeSemesters.isTalangan, true),
			),
		}),
		db.query.financeTalanganInstallments.findMany({
			where: eq(financeTalanganInstallments.studentId, studentId),
		}),
	]);
	if (f?.metodePembayaran !== "dana_talangan") {
		return { tahap1: false, tahap2: false };
	}
	const satuTahap = f.talanganTipe === "1_tahap";
	const semester = semesterDitalangi.length
		? semesterDitalangi.reduce((sum, s) => sum + (s.totalBilled || 0), 0)
		: f.t1SemesterStatus
			? f.t1SemesterNominalTotal || 0
			: 0;
	const penuh = (stage: string, total: number) =>
		total > 0 &&
		pembayaran
			.filter((p) => p.stage === stage)
			.reduce((sum, p) => sum + p.nominalPaid, 0) >= total;
	return {
		tahap1:
			!satuTahap && penuh("tahap_1", semester + (f.t1InterviewNominal || 0)),
		tahap2: penuh(
			"tahap_2",
			(satuTahap && f.talanganTotalPengajuan) || f.t2KeberangkatanNominal || 0,
		),
	};
}

/**
 * Jalankan perubahan pembayaran talangan, lalu tandai termin lunas saat
 * pembayarannya menjadi penuh dan lepas saat tidak lagi penuh. Tanda yang
 * dicentang manual tanpa pembayaran penuh tidak disentuh.
 */
export async function ubahPembayaranTalangan<T>(
	studentId: number,
	ubah: () => Promise<T>,
): Promise<T> {
	const sebelum = await tahapPenuh(studentId);
	const hasil = await ubah();
	const sesudah = await tahapPenuh(studentId);

	const tanda: FinanceUpdate = {};
	if (sesudah.tahap1 !== sebelum.tahap1) {
		tanda.t1InterviewStatus = sesudah.tahap1;
		tanda.t1InterviewPaidDate = sesudah.tahap1 ? new Date() : null;
	}
	if (sesudah.tahap2 !== sebelum.tahap2) {
		// Tahap 2 baru boleh lunas setelah visa turun, sama seperti centang manual
		const magang = await db.query.internshipData.findFirst({
			where: eq(internshipData.studentId, studentId),
			columns: { visaReady: true },
		});
		const lunas = sesudah.tahap2 && Boolean(magang?.visaReady);
		if (lunas || !sesudah.tahap2) {
			tanda.t2KeberangkatanStatus = lunas;
			tanda.t2KeberangkatanPaidDate = lunas ? new Date() : null;
		}
	}
	if (Object.keys(tanda).length > 0) await simpanTandaLunas(studentId, tanda);
	return hasil;
}
