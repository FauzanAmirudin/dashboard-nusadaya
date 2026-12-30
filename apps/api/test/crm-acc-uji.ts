import { and, eq, isNull, like } from "drizzle-orm";
import { db } from "../src/db";
import { crmLogs } from "../src/db/schema";

/**
 * Data uji ACC CRM bersama: 16 indikator lengkap (ODS 1–10) dan catatan
 * monitoring aktif. Sejak PR #4 ACC CRM mensyaratkan catatan orang tua &
 * industri yang belum diarsipkan, bukan flag monitoring saja.
 */
export const CRM_ALL_DONE = {
	isMonitoringParent: true,
	isMonitoringIndustry: true,
	isVocabComplete: true,
	practiceAttendance: true,
	isOds1Report: true,
	isOds2Report: true,
	isOds3Report: true,
	isOds4Report: true,
	isOds5Report: true,
	odsDetails: Array.from({ length: 10 }, () => ({
		isDone: true,
		date: "2026-09-01",
		industry: "Hotel Uji",
	})),
	isPrammagangReport: true,
	isMonthlyVideo: true,
	isTriDharma: true,
};

/** Pastikan ada catatan orang tua & industri aktif; kembalikan id catatan orang tua. */
export async function ensureMonitoringLogs(studentId: number): Promise<number> {
	// crm_logs.author_id wajib: pakai pengguna mana pun yang ada di DB uji
	const author = await db.query.users.findFirst({ columns: { id: true } });
	if (!author) throw new Error("DB uji belum punya pengguna");
	const authorId = author.id;
	const active = (prefix: string) =>
		db.query.crmLogs.findFirst({
			where: and(
				eq(crmLogs.studentId, studentId),
				like(crmLogs.logType, `${prefix}%`),
				isNull(crmLogs.archivedAt),
			),
		});
	const parent =
		(await active("orang_tua_")) ??
		(
			await db
				.insert(crmLogs)
				.values({
					studentId,
					authorId,
					logType: "orang_tua_komunikasi",
					logText: "Wali dihubungi (uji ACC)",
				})
				.returning()
		)[0];
	if (!(await active("industri_"))) {
		await db.insert(crmLogs).values({
			studentId,
			authorId,
			logType: "industri_komunikasi",
			logText: "Industri dihubungi (uji ACC)",
		});
	}
	return parent.id;
}
