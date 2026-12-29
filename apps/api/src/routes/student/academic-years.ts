import { asc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { academicTerms, studentSemesterRegistrations } from "../../db/schema";

/** Tahun akademik tiap semester yang pernah diregistrasi (untuk cetak KHS). */
export const academicYearsRoutes = new Elysia().get(
	"/:id/academic/years",
	async ({ params }) => {
		const data = await db
			.select({
				semester: studentSemesterRegistrations.semester,
				academicYear: academicTerms.academicYear,
			})
			.from(studentSemesterRegistrations)
			.innerJoin(
				academicTerms,
				eq(studentSemesterRegistrations.termId, academicTerms.id),
			)
			.where(eq(studentSemesterRegistrations.studentId, params.id))
			.orderBy(asc(academicTerms.startDate));
		return { success: true, data };
	},
	{ params: t.Object({ id: t.Numeric() }) },
);
