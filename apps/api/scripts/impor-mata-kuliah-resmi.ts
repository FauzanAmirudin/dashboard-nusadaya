/**
 * AKD-052 · Impor mata kuliah resmi (pm-docs/Daftar Mata Kuliah.xlsx).
 *
 * Keputusan user 1 Des 2026: "Ganti total". Mata kuliah contoh beserta kelas,
 * peserta, nilai, pertemuan, item KRS, dan anggaran praktik DIHAPUS, lalu diisi
 * 40 mata kuliah resmi (6 semester) ke kurikulum id 1. Mode KRS: Paketan.
 * Data mahasiswa, akun, dan keuangan tidak disentuh.
 *
 * Setelah impor, dibuat kelas periode aktif (angkatan 17, Kelas A) untuk semester 1–6
 * dan KRS "disetujui PA" contoh untuk mahasiswa aktif sesuai semesternya.
 *
 * WAJIB backup dulu:  pg_dump -Fc $DATABASE_URL -f backups/database/pre-impor-mk-<waktu>.dump
 *
 * Jalankan dari apps/api:
 *   bun run scripts/impor-mata-kuliah-resmi.ts          (pratinjau)
 *   bun run scripts/impor-mata-kuliah-resmi.ts --apply  (jalankan)
 */
import { fileURLToPath } from "node:url";
import { and, eq, sql } from "drizzle-orm";
import * as XLSX from "xlsx";
import { db } from "../src/db";
import {
	academicTerms,
	courseEnrollments,
	courseMeetings,
	courses,
	curricula,
	curriculumPackages,
	curriculumSemesterSettings,
	krsItems,
	masterCourses,
	studentSemesterRegistrations,
	students,
} from "../src/db/schema";
import { openClassesFromPackage } from "../src/modules/academic/curriculum.service";

const apply = process.argv.includes("--apply");
const XLSX_PATH = fileURLToPath(
	new URL("../../../../pm-docs/Daftar Mata Kuliah.xlsx", import.meta.url),
);
const CURRICULUM_ID = 1;
const CURRICULUM_NAME = "Kurikulum Fleksibel Berbasis Kerja";
const COHORT = 17; // angkatan mahasiswa yang ada di DB lokal
const ROMBEL = "Kelas A";

// ── 1. Baca Excel ────────────────────────────────────────────────────────────
type Mk = {
	code: string;
	name: string;
	sks: number;
	semester: number;
	order: number;
};
const wb = XLSX.readFile(XLSX_PATH);
const rows = XLSX.utils.sheet_to_json<(string | null)[]>(
	wb.Sheets["Peta Kurikulum"],
	{ header: 1, defval: null },
);
const headerIdx = rows.findIndex((r) =>
	r[0]?.toString().startsWith("Semester"),
);
if (headerIdx < 0) throw new Error("Baris 'Semester 1…6' tidak ditemukan");
const items: Mk[] = [];
for (let r = headerIdx + 1; r < rows.length; r++) {
	for (let semIdx = 0; semIdx < 6; semIdx++) {
		const cell = rows[r][semIdx];
		if (!cell) continue;
		const parts = cell
			.toString()
			.split(/\r?\n/)
			.map((p) => p.trim())
			.filter(Boolean);
		const sks = Number(parts[parts.length - 1].match(/^(\d+)\s*SKS$/i)?.[1]);
		if (parts.length < 3 || !sks) {
			throw new Error(
				`Sel tidak dikenali (baris ${r + 1}): ${JSON.stringify(cell)}`,
			);
		}
		items.push({
			code: parts[0],
			name: parts.slice(1, -1).join(" "),
			sks,
			semester: semIdx + 1,
			order: r - headerIdx,
		});
	}
}
if (new Set(items.map((i) => i.code)).size !== items.length) {
	throw new Error("Kode mata kuliah ganda di Excel");
}
// shortcut: jenis MK ditebak dari awalan kode (MKK/WIL = praktik, selain itu teori);
// ubah per MK lewat tombol Edit di menu Kurikulum bila kampus punya acuan lain.
const typeOf = (code: string) =>
	code.startsWith("MKK") || code.startsWith("WIL") ? "praktik" : "teori";

const bySem = (s: number) => items.filter((i) => i.semester === s);
console.log(
	`Excel: ${items.length} MK, ${items.reduce((a, b) => a + b.sks, 0)} SKS. ` +
		`Per semester: ${[1, 2, 3, 4, 5, 6].map((s) => `S${s}=${bySem(s).reduce((a, b) => a + b.sks, 0)}`).join(" ")}`,
);

// ── 2. Pratinjau data yang dihapus ───────────────────────────────────────────
const TABLES_TO_CLEAR = [
	"course_meeting_attendances",
	"course_meeting_activities",
	"course_meetings",
	"krs_items",
	"course_enrollments",
	"course_grades",
	"practices_material_reports",
	"practices_budget_requests",
	"class_schedules",
	"practicum_schedules",
	"courses",
	"curriculum_packages",
	"master_courses",
	"student_semester_registrations",
];
console.log("Akan DIHAPUS:");
for (const t of TABLES_TO_CLEAR) {
	const [{ n }] = (await db.execute(
		sql.raw(`select count(*)::int as n from ${t}`),
	)) as unknown as { n: number }[];
	console.log(`  ${t}: ${n}`);
}
if (!apply) {
	console.log(
		"\nPratinjau saja. Tambahkan --apply untuk menjalankan sungguhan.",
	);
	process.exit(0);
}

// ── 3. Hapus + isi ulang dalam satu transaksi ────────────────────────────────
await db.transaction(async (tx) => {
	for (const t of TABLES_TO_CLEAR)
		await tx.execute(sql.raw(`delete from ${t}`));
	// Ringkasan nilai & kehadiran kuliah di data akademik ikut dinolkan
	await tx.execute(
		sql`update academic_data set gpa = 0, attendance_total = 0, attendance_present = 0`,
	);

	await tx
		.update(curricula)
		.set({ name: CURRICULUM_NAME, updatedAt: new Date() })
		.where(eq(curricula.id, CURRICULUM_ID));

	const inserted = await tx
		.insert(masterCourses)
		.values(
			items.map((i) => ({
				code: i.code,
				name: i.name,
				sks: i.sks,
				type: typeOf(i.code) as "teori" | "praktik",
				meetingCount: 16, // shortcut: semua 16 sesi; atur per MK di Kurikulum (mis. Magang)
			})),
		)
		.returning({ id: masterCourses.id, code: masterCourses.code });
	const idByCode = new Map(inserted.map((r) => [r.code, r.id]));

	await tx.insert(curriculumPackages).values(
		items.map((i) => ({
			curriculumId: CURRICULUM_ID,
			masterCourseId: idByCode.get(i.code) as number,
			semester: i.semester,
			isRequired: true,
			orderIndex: i.order,
		})),
	);

	await tx
		.delete(curriculumSemesterSettings)
		.where(eq(curriculumSemesterSettings.curriculumId, CURRICULUM_ID));
	await tx.insert(curriculumSemesterSettings).values(
		[1, 2, 3, 4, 5, 6].map((semester) => ({
			curriculumId: CURRICULUM_ID,
			semester,
			krsMode: "paket",
		})),
	);
});
console.log("Mata kuliah resmi terimpor.");

// ── 4. Kelas periode aktif (semester 1–6) ────────────────────────────────────
const activeTerm = await db.query.academicTerms.findFirst({
	where: eq(academicTerms.status, "berjalan"),
});
if (!activeTerm) throw new Error("Tidak ada periode berjalan");
for (let semester = 1; semester <= 6; semester++) {
	await openClassesFromPackage({
		termId: activeTerm.id,
		curriculumId: CURRICULUM_ID,
		cohort: COHORT,
		semester,
		rombel: ROMBEL,
	});
}
// Sebar dosen contoh (dosen id 40–49) agar tiap dosen mengampu beberapa kelas
const DOSEN_IDS = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49];
const newClasses = await db
	.select()
	.from(courses)
	.where(eq(courses.termId, activeTerm.id))
	.orderBy(courses.id);
for (const [idx, c] of newClasses.entries()) {
	const dosenId = DOSEN_IDS[idx % DOSEN_IDS.length];
	await db.update(courses).set({ dosenId }).where(eq(courses.id, c.id));
	await db
		.update(courseMeetings)
		.set({ dosenPengajarId: dosenId })
		.where(eq(courseMeetings.courseId, c.id));
}
console.log(`${newClasses.length} kelas dibuka di ${activeTerm.name}.`);

// ── 5. KRS contoh untuk mahasiswa aktif ──────────────────────────────────────
let krsCount = 0;
let itemCount = 0;
const activeStudents = await db
	.select()
	.from(students)
	.where(and(eq(students.studentStatus, "aktif"), eq(students.cohort, COHORT)));
for (const s of activeStudents) {
	const semester = s.currentSemester || 1;
	const classes = newClasses.filter((c) => c.semester === semester);
	if (classes.length === 0) continue;
	const [reg] = await db
		.insert(studentSemesterRegistrations)
		.values({
			studentId: s.id,
			termId: activeTerm.id,
			semester,
			status: "aktif",
			krsStatus: "disetujui_pa",
		})
		.returning();
	krsCount++;
	for (const c of classes) {
		await db.insert(krsItems).values({
			registrationId: reg.id,
			courseId: c.id,
			masterCourseId: c.masterCourseId,
		});
		await db.insert(courseEnrollments).values({
			courseId: c.id,
			studentId: s.id,
			termId: activeTerm.id,
			source: "paket",
			status: "aktif",
			notes: "KRS contoh hasil impor mata kuliah resmi",
		});
		itemCount++;
	}
}
console.log(`${krsCount} KRS contoh, ${itemCount} item KRS & peserta kelas.`);
process.exit(0);
