import { eq } from "drizzle-orm";
import { db } from "../db";
import { financeSemesters } from "../db/schema";

/**
 * Metode bukan (lagi) dana talangan: biaya semester yang dialihkan kembali
 * dibayar sendiri, dan status lunasnya mengikuti cicilan yang benar-benar masuk.
 * Mengembalikan kolom finance_data yang harus ikut diubah (kosong bila tidak perlu).
 */
export async function lepasSemesterTalangan(
	studentId: number,
	current:
		| { metodePembayaran: string | null; t1SemesterStatus: boolean | null }
		| undefined,
	updates: {
		metodePembayaran?: string | null;
		t1SemesterStatus?: boolean | null;
	},
) {
	const metode = updates.metodePembayaran ?? current?.metodePembayaran;
	const ditandai = updates.t1SemesterStatus || current?.t1SemesterStatus;
	const dariTalangan = current?.metodePembayaran === "dana_talangan";
	if (metode === "dana_talangan" || !(ditandai || dariTalangan)) return {};

	const semesters = await db.query.financeSemesters.findMany({
		where: eq(financeSemesters.studentId, studentId),
		with: { installments: true },
	});
	if (!ditandai && !semesters.some((s) => s.isTalangan)) return {};

	let semester1Lunas = false;
	for (const s of semesters) {
		const dibayar = s.installments.reduce((sum, i) => sum + i.nominalPaid, 0);
		const status =
			dibayar === 0
				? "BELUM_BAYAR"
				: dibayar >= (s.totalBilled || 0)
					? "LUNAS"
					: "SEBAGIAN";
		if (s.semesterNumber === 1) semester1Lunas = status === "LUNAS";
		await db
			.update(financeSemesters)
			.set({ isTalangan: false, status, updatedAt: new Date() })
			.where(eq(financeSemesters.id, s.id));
	}
	return {
		t1SemesterStatus: false,
		t1SemesterNominalTotal: 0,
		mandiriSemesterStatus: semester1Lunas,
		...(semester1Lunas ? {} : { mandiriSemesterPaidDate: null }),
	};
}
