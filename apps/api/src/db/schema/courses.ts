import {
	boolean,
	date,
	index,
	integer,
	jsonb,
	pgTable,
	serial,
	text,
	timestamp,
	unique,
} from "drizzle-orm/pg-core";
import {
	academicTerms,
	masterCourses,
	studentSemesterRegistrations,
} from "./curriculum";
import { activityTypeEnum, courseTypeEnum, meetingTypeEnum } from "./enums";
import { students, users } from "./shared";

// ─────────────────────────────────────────────────────────────────────────────
// MANAJEMEN MATA KULIAH (COURSES)
// ─────────────────────────────────────────────────────────────────────────────

export const courses = pgTable(
	"courses",
	{
		id: serial("id").primaryKey(),
		code: text("code").notNull(),
		name: text("name").notNull(),
		sks: integer("sks").default(2).notNull(),
		dosenId: integer("dosen_id")
			.references(() => users.id)
			.notNull(),
		dosenPendampingId: integer("dosen_pendamping_id").references(
			() => users.id,
		),
		peminatan: text("peminatan"),
		cohort: integer("cohort").notNull(),
		rombel: text("rombel").default("Kelas A").notNull(),
		type: courseTypeEnum("type").default("teori").notNull(),
		masterCourseId: integer("master_course_id").references(
			() => masterCourses.id,
		),
		termId: integer("term_id").references(() => academicTerms.id),
		semester: integer("semester"), // 1 - 6
		// Jumlah pertemuan termasuk UTS (tengah) & UAS (akhir) (AKD-044)
		meetingCount: integer("meeting_count").default(16).notNull(),
		// Bobot nilai per MK dalam persen (AKD-122); null = bobot bawaan tipe MK.
		// { attendance, theory, practical, uts, uas } — total 100.
		gradeWeights: jsonb("grade_weights").$type<{
			attendance: number;
			theory: number;
			practical: number;
			uts: number;
			uas: number;
		}>(),
		status: text("status").default("dibuka").notNull(), // "draft" | "dibuka" | "ditutup"
		notes: text("notes"),
		createdBy: integer("created_by").references(() => users.id),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(t) => [
		// Kode boleh dipakai ulang di periode/angkatan/rombel berbeda (AKD-046)
		unique("uq_courses_code_term_cohort_rombel").on(
			t.code,
			t.termId,
			t.cohort,
			t.rombel,
		),
		index("idx_courses_cohort").on(t.cohort),
		index("idx_courses_dosen_id").on(t.dosenId),
		index("idx_courses_dosen_pendamping_id").on(t.dosenPendampingId),
		index("idx_courses_term_id").on(t.termId),
		index("idx_courses_master_id").on(t.masterCourseId),
	],
);

export const courseMeetings = pgTable(
	"course_meetings",
	{
		id: serial("id").primaryKey(),
		courseId: integer("course_id")
			.references(() => courses.id)
			.notNull(),
		meetingNumber: integer("meeting_number").notNull(), // 1 to 16
		meetingType: meetingTypeEnum("meeting_type").notNull(), // regular, uts, uas
		sessionType: text("session_type"), // "teori" | "praktik" | "keduanya"
		meetingLabel: text("meeting_label").notNull(),
		description: text("description"),
		meetingDate: date("meeting_date"),
		dosenPengajarId: integer("dosen_pengajar_id").references(() => users.id),
		attendedDosenIds: jsonb("attended_dosen_ids").$type<number[]>().default([]),
		isTeamTeachingAttended: boolean("is_team_teaching_attended").default(false),
		teachingStatus: text("teaching_status").default("terlaksana"),
		teachingNotes: text("teaching_notes"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(t) => [
		index("idx_course_meetings_course_id").on(t.courseId),
		index("idx_course_meetings_dosen_pengajar_id").on(t.dosenPengajarId),
		index("idx_course_meetings_date").on(t.meetingDate),
	],
);

export const courseMeetingActivities = pgTable("course_meeting_activities", {
	id: serial("id").primaryKey(),
	meetingId: integer("meeting_id")
		.references(() => courseMeetings.id)
		.notNull(),
	activityType: activityTypeEnum("activity_type").notNull(),
	score: integer("score"),
	notes: text("notes"),
	documentUrl: text("document_url"),
	documentName: text("document_name"),
	createdAt: timestamp("created_at").defaultNow().notNull(),
	updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const courseMeetingAttendances = pgTable("course_meeting_attendances", {
	id: serial("id").primaryKey(),
	meetingId: integer("meeting_id")
		.references(() => courseMeetings.id)
		.notNull(),
	studentId: integer("student_id")
		.references(() => students.id)
		.notNull(),
	status: text("status"), // hadir, izin, sakit, alpha, or null if unassigned
	theoryScore: integer("theory_score"),
	practicalScore: integer("practical_score"),
	notes: text("notes"),
	createdAt: timestamp("created_at").defaultNow().notNull(),
	updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const courseEnrollments = pgTable(
	"course_enrollments",
	{
		id: serial("id").primaryKey(),
		courseId: integer("course_id")
			.references(() => courses.id)
			.notNull(),
		studentId: integer("student_id")
			.references(() => students.id)
			.notNull(),
		addedBy: integer("added_by").references(() => users.id),
		termId: integer("term_id").references(() => academicTerms.id),
		source: text("source").default("paket").notNull(), // "paket" | "manual" | "mengulang" | "konversi"
		status: text("status").default("aktif").notNull(), // "aktif" | "dibatalkan"
		reason: text("reason"),
		notes: text("notes"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(t) => [
		index("idx_course_enrollments_course_id").on(t.courseId),
		index("idx_course_enrollments_student_id").on(t.studentId),
		unique("uq_course_enrollment").on(t.courseId, t.studentId),
		index("idx_course_enrollments_term_id").on(t.termId),
	],
);

// Item KRS (pilihan mata kuliah mahasiswa) — AKD-061.
// Peserta kelas dosen (course_enrollments) baru dibuat saat KRS disetujui PA.
// status: "dipilih" | "menunggu_dibuka" (MK ulang yang kelasnya belum dibuka)
export const krsItems = pgTable(
	"krs_items",
	{
		id: serial("id").primaryKey(),
		registrationId: integer("registration_id")
			.notNull()
			.references(() => studentSemesterRegistrations.id, {
				onDelete: "cascade",
			}),
		courseId: integer("course_id").references(() => courses.id, {
			onDelete: "set null",
		}),
		masterCourseId: integer("master_course_id").references(
			() => masterCourses.id,
		),
		isRepeat: boolean("is_repeat").default(false).notNull(),
		status: text("status").default("dipilih").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [
		unique("uq_krs_item_course").on(t.registrationId, t.courseId),
		index("idx_krs_items_registration").on(t.registrationId),
	],
);
