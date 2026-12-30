import { eq } from "drizzle-orm";
import { db } from "../db";
import {
	academicData,
	crmData,
	financeData,
	internshipData,
	pmbData,
} from "../db/schema";

/** Divisi yang belum ACC. Dosen & PA berada di bawah Akademik, tidak dihitung terpisah. */
export async function divisiBelumAcc(studentId: number): Promise<string[]> {
	const columns = { isAcc: true } as const;
	const [pmb, crm, finance, akademik, magang] = await Promise.all([
		db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, studentId),
			columns,
		}),
		db.query.crmData.findFirst({
			where: eq(crmData.studentId, studentId),
			columns,
		}),
		db.query.financeData.findFirst({
			where: eq(financeData.studentId, studentId),
			columns,
		}),
		db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
			columns,
		}),
		db.query.internshipData.findFirst({
			where: eq(internshipData.studentId, studentId),
			columns,
		}),
	]);
	return Object.entries({
		PMB: pmb,
		CRM: crm,
		Finance: finance,
		Akademik: akademik,
		Magang: magang,
	})
		.filter(([, row]) => !row?.isAcc)
		.map(([nama]) => nama);
}
