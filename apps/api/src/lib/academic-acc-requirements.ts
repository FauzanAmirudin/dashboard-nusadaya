/**
 * Satu aturan syarat ACC Akademik (AKD-143) sesuai prototipe alur akademik Bab 13.
 * Dipakai server (tombol ACC) dan semua halaman: Semua Mahasiswa, Panel
 * Akademik, Detail Akademik, Dashboard Akademik.
 *
 * Dicek otomatis oleh sistem:
 *   1. Terdaftar PDDIKTI (dicatat manual Akademik)
 *   2. KRS sudah Disetujui PA / Final
 *   3. Kehadiran rata-rata minimal 80%
 *   4. Semua mata kuliah sudah dinilai & lulus batas minimal (nilai kosong ≠ lulus)
 *   5. Sudah mendapat ACC PA
 * Dicek Bagian Akademik:
 *   6. Lulus Asesmen Pra-Keberangkatan
 *   7. Sikap & Komunikasi layak
 *   8. Berkas Taiwan lengkap (khusus tujuan Taiwan)
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import {
	academicData,
	courseEnrollments,
	courseGrades,
	overseasProgramChecklists,
	paData,
	studentSemesterRegistrations,
	students,
} from "../db/schema";
import { pilihPercobaanTerbaik } from "../modules/academic/nilai-terbaik";

export const MIN_ATTENDANCE_RATE = 80;
const NOT_PASSED = new Set(["-", "C-", "D", "E", ""]);

export type AccRequirement = {
	key:
		| "pddikti"
		| "krs"
		| "kehadiran"
		| "nilai"
		| "acc_pa"
		| "asesmen"
		| "sikap"
		| "taiwan";
	label: string;
	auto: boolean;
	applicable: boolean;
	met: boolean;
	detail: string | null;
};

export type AccRequirementResult = {
	studentId: number;
	items: AccRequirement[];
	metCount: number;
	totalCount: number;
	allMet: boolean;
	missing: string[];
};

const TAIWAN_FIELDS = [
	"pasFotoChecked",
	"cvChecked",
	"ktmChecked",
	"khsChecked",
	"sl21Checked",
	"aktifChecked",
	"gapYearChecked",
	"pddiktiChecked",
	"pribadiChecked",
	"lolChecked",
	"loaChecked",
	"suhhanChecked",
] as const;

function groupBy<T>(rows: T[], key: (r: T) => number) {
	const map = new Map<number, T[]>();
	for (const r of rows) map.set(key(r), [...(map.get(key(r)) || []), r]);
	return map;
}

/** Hitung 8 syarat ACC Akademik untuk banyak mahasiswa sekaligus. */
export async function getAcademicAccRequirementsBulk(
	studentIds: number[],
): Promise<Map<number, AccRequirementResult>> {
	const ids = [...new Set(studentIds)].filter(Boolean);
	const result = new Map<number, AccRequirementResult>();
	if (ids.length === 0) return result;

	const [
		studentRows,
		acadRows,
		paRows,
		taiwanRows,
		regRows,
		gradeRows,
		enrollRows,
	] = await Promise.all([
		db.query.students.findMany({
			where: inArray(students.id, ids),
			columns: { id: true, destinationCountry: true, subProgram: true },
		}),
		db.query.academicData.findMany({
			where: inArray(academicData.studentId, ids),
		}),
		db.query.paData.findMany({ where: inArray(paData.studentId, ids) }),
		db.query.overseasProgramChecklists.findMany({
			where: inArray(overseasProgramChecklists.studentId, ids),
		}),
		db.query.studentSemesterRegistrations.findMany({
			where: inArray(studentSemesterRegistrations.studentId, ids),
			orderBy: [desc(studentSemesterRegistrations.termId)],
		}),
		db.query.courseGrades.findMany({
			where: inArray(courseGrades.studentId, ids),
			columns: {
				id: true,
				studentId: true,
				courseId: true,
				courseCode: true,
				grade: true,
				gradePoint: true,
			},
		}),
		db.query.courseEnrollments.findMany({
			where: and(
				inArray(courseEnrollments.studentId, ids),
				eq(courseEnrollments.status, "aktif"),
			),
			columns: { studentId: true, courseId: true },
		}),
	]);

	const acadBy = new Map(acadRows.map((r) => [r.studentId, r]));
	const paBy = new Map(paRows.map((r) => [r.studentId, r]));
	const taiwanBy = new Map(taiwanRows.map((r) => [r.studentId, r]));
	const regsBy = groupBy(regRows, (r) => r.studentId);
	const gradesBy = groupBy(gradeRows, (r) => r.studentId);
	const enrollBy = groupBy(enrollRows, (r) => r.studentId);

	for (const s of studentRows) {
		const acad = acadBy.get(s.id);
		const pa = paBy.get(s.id);
		const items: AccRequirement[] = [];

		// 1. PDDIKTI
		const pddiktiOk =
			acad?.pddiktiStatus === "terdaftar" || Boolean(acad?.pddiktiInput);
		items.push({
			key: "pddikti",
			label: "Terdaftar PDDIKTI",
			auto: true,
			applicable: true,
			met: pddiktiOk,
			detail: pddiktiOk
				? null
				: acad?.pddiktiStatus === "menunggu"
					? "Masih menunggu PDDIKTI"
					: acad?.pddiktiStatus === "ditolak"
						? "Ditolak PDDIKTI, perlu diajukan ulang"
						: "Belum diajukan ke PDDIKTI",
		});

		// 2. KRS terakhir disetujui PA / final
		const latestReg = regsBy.get(s.id)?.[0];
		const krsOk =
			latestReg?.krsStatus === "disetujui_pa" ||
			latestReg?.krsStatus === "final";
		items.push({
			key: "krs",
			label: "KRS disetujui PA / final",
			auto: true,
			applicable: true,
			met: krsOk,
			detail: krsOk
				? null
				: latestReg
					? `Status KRS: ${latestReg.krsStatus}`
					: "Belum ada KRS",
		});

		// 3. Kehadiran ≥ 80%
		const total = acad?.attendanceTotal ?? 0;
		const present = acad?.attendancePresent ?? 0;
		const rate = total > 0 ? Math.round((present / total) * 100) : null;
		items.push({
			key: "kehadiran",
			label: `Kehadiran minimal ${MIN_ATTENDANCE_RATE}%`,
			auto: true,
			applicable: true,
			met: rate !== null && rate >= MIN_ATTENDANCE_RATE,
			detail: rate === null ? "Belum ada data kehadiran" : `Kehadiran ${rate}%`,
		});

		// 4. Semua MK pada KRS sudah dinilai & lulus (nilai kosong ≠ lulus — AKD-144)
		const enrolledIds = new Set(
			(enrollBy.get(s.id) || []).map((e) => e.courseId),
		);
		const grades = (gradesBy.get(s.id) || []).filter(
			(g) => g.courseId && enrolledIds.has(g.courseId),
		);
		const ungraded = enrolledIds.size - grades.length;
		// MK yang diulang dihitung sekali dengan nilai terbaik, sama dengan transkrip
		const notPassed = pilihPercobaanTerbaik(grades).filter((g) =>
			NOT_PASSED.has(g.grade || ""),
		).length;
		const nilaiOk = enrolledIds.size > 0 && ungraded === 0 && notPassed === 0;
		items.push({
			key: "nilai",
			label: "Semua mata kuliah dinilai & lulus",
			auto: true,
			applicable: true,
			met: nilaiOk,
			detail: nilaiOk
				? null
				: enrolledIds.size === 0
					? "Belum ada mata kuliah"
					: `${ungraded + notPassed} mata kuliah belum dinilai atau belum lulus`,
		});

		// 5. ACC PA
		items.push({
			key: "acc_pa",
			label: "Sudah mendapat ACC PA",
			auto: true,
			applicable: true,
			met: Boolean(pa?.isAcc),
			detail: pa?.isAcc ? null : "PA belum memberi ACC",
		});

		// 6. Asesmen
		items.push({
			key: "asesmen",
			label: "Lulus Asesmen Pra-Keberangkatan",
			auto: false,
			applicable: true,
			met: Boolean(acad?.assessmentCompleted),
			detail: acad?.assessmentCompleted ? null : "Nilai asesmen belum diisi",
		});

		// 7. Sikap & komunikasi
		const sikapOk = Boolean(
			acad?.attitudeIndicator && acad?.academicCommunication,
		);
		items.push({
			key: "sikap",
			label: "Sikap & komunikasi layak",
			auto: false,
			applicable: true,
			met: sikapOk,
			detail: sikapOk ? null : "Belum dinyatakan layak",
		});

		// 8. Berkas Taiwan (hanya tujuan Taiwan)
		const taiwan = taiwanBy.get(s.id);
		const isTaiwan =
			taiwan?.programType === "taiwan" ||
			/taiwan/i.test(s.destinationCountry || "") ||
			/taiwan/i.test(s.subProgram || "");
		const taiwanDone = taiwan
			? TAIWAN_FIELDS.filter((f) => Boolean(taiwan[f])).length
			: 0;
		items.push({
			key: "taiwan",
			label: "Berkas Taiwan lengkap",
			auto: false,
			applicable: isTaiwan,
			met: !isTaiwan || taiwanDone === TAIWAN_FIELDS.length,
			detail: !isTaiwan
				? "Tidak berlaku (bukan tujuan Taiwan)"
				: `${taiwanDone}/${TAIWAN_FIELDS.length} berkas lengkap`,
		});

		const counted = items.filter((i) => i.applicable);
		const metCount = counted.filter((i) => i.met).length;
		result.set(s.id, {
			studentId: s.id,
			items,
			metCount,
			totalCount: counted.length,
			allMet: metCount === counted.length,
			missing: counted.filter((i) => !i.met).map((i) => i.label),
		});
	}
	return result;
}

export async function getAcademicAccRequirements(studentId: number) {
	const map = await getAcademicAccRequirementsBulk([studentId]);
	return map.get(studentId) ?? null;
}
