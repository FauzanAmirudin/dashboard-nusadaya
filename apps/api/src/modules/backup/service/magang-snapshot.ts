/**
 * Arsip data Panel Magang dalam bentuk JSON (`00_Data/magang.json`), ditulis
 * ke folder backup per mahasiswa bersama berkasnya. Berisi isian Magang
 * (checklist, paspor, visa, penempatan, ahli waris, termin agensi), riwayat
 * wawancara, jadwal monitoring, serta asesmen keberangkatan dan catatannya.
 * Pemulihan sistem tetap memakai dump database; berkas ini untuk arsip.
 */
import { asc, eq } from "drizzle-orm";
import { db } from "../../../db";
import {
	departureAssessmentNotes,
	departureAssessments,
	internshipData,
	internshipInterviews,
	internshipMonitoringSchedule,
	users,
} from "../../../db/schema";
import { wrap } from "./pmb-snapshot";

export async function collectMagangSnapshot(studentId: number) {
	const [internship, interviews, monitoring, assessment] = await Promise.all([
		db
			.select()
			.from(internshipData)
			.where(eq(internshipData.studentId, studentId)),
		db
			.select()
			.from(internshipInterviews)
			.where(eq(internshipInterviews.studentId, studentId))
			.orderBy(asc(internshipInterviews.interviewDate)),
		db
			.select()
			.from(internshipMonitoringSchedule)
			.where(eq(internshipMonitoringSchedule.studentId, studentId))
			.orderBy(asc(internshipMonitoringSchedule.scheduledDate)),
		db
			.select()
			.from(departureAssessments)
			.where(eq(departureAssessments.studentId, studentId)),
	]);

	const notes = assessment[0]
		? await db
				.select({ note: departureAssessmentNotes, authorName: users.fullName })
				.from(departureAssessmentNotes)
				.leftJoin(users, eq(users.id, departureAssessmentNotes.createdBy))
				.where(eq(departureAssessmentNotes.assessmentId, assessment[0].id))
				.orderBy(asc(departureAssessmentNotes.createdAt))
		: [];

	if (
		internship.length === 0 &&
		interviews.length === 0 &&
		monitoring.length === 0 &&
		assessment.length === 0
	) {
		return null;
	}
	return wrap(
		{
			internshipData: internship[0] ?? null,
			interviews,
			monitoringSchedule: monitoring,
			departureAssessment: assessment[0] ?? null,
			assessmentNotes: notes.map((row) => ({
				...row.note,
				authorName: row.authorName,
			})),
		},
		studentId,
	);
}
