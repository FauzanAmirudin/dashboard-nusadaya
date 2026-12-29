import { and, count, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "../../db";
import {
	academicData,
	courseGrades,
	courseMeetingAttendances,
	courseMeetings,
	courses,
	financeCustomFields,
	financeSemesterInstallments,
	financeSemesters,
	studentStatusRequests,
} from "../../db/schema";
import { MIN_ATTENDANCE_RATE } from "../../lib/academic-acc-requirements";
import { getStudentKrsView } from "../academic/krs.service";
import { getOwnWeekSchedule, nowWib } from "./schedule.service";

/** Sama dengan GPA_WARNING_BELOW di web/src/utils/panel-logic.ts (IPK < 2,00, AKD-173). */
const GPA_WARNING_BELOW = 200;

export type TodoItem = {
	key: string;
	kind: "krs" | "absen" | "tagihan" | "pengajuan" | "peringatan";
	title: string;
	detail: string | null;
	href: string;
	actionLabel: string;
};

const rupiah = (n: number) =>
	new Intl.NumberFormat("id-ID", {
		style: "currency",
		currency: "IDR",
		maximumFractionDigits: 0,
	}).format(n);

const tanggal = (iso: string | null | undefined) =>
	iso
		? new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString(
				"id-ID",
				{ day: "numeric", month: "long", year: "numeric", timeZone: "UTC" },
			)
		: null;

const REQUEST_LABEL: Record<string, string> = {
	cuti: "cuti",
	aktif_kembali: "aktif kembali",
	mengundurkan_diri: "mengundurkan diri",
};
const REQUEST_STATUS: Record<string, string> = {
	menunggu_pa: "Menunggu pertimbangan PA",
	menunggu_akademik: "Menunggu keputusan Bagian Akademik",
	menunggu_direksi: "Menunggu keputusan Direksi",
};

/** Rekap kehadiran per MK milik sendiri (sumber: course_grades, sama dengan layar dosen/Akademik). */
export async function getOwnAttendanceSummary(studentId: number) {
	const rows = await db.query.courseGrades.findMany({
		where: eq(courseGrades.studentId, studentId),
		columns: {
			id: true,
			courseId: true,
			courseCode: true,
			courseName: true,
			semester: true,
			attendanceRate: true,
			attendancePresent: true,
			totalMeetings: true,
		},
		orderBy: [desc(courseGrades.semester), courseGrades.courseName],
	});
	// Kelas yang masih berjalan: dihitung dari pertemuan yang sudah diisi, bukan 16.
	// Nilai akhir & syarat ACC tetap memakai jumlah pertemuan penuh.
	const terisi = await db
		.select({
			courseId: courseMeetings.courseId,
			total: count(),
			hadir:
				sql<number>`count(*) filter (where ${courseMeetingAttendances.status} = 'hadir')`.mapWith(
					Number,
				),
		})
		.from(courseMeetingAttendances)
		.innerJoin(
			courseMeetings,
			eq(courseMeetings.id, courseMeetingAttendances.meetingId),
		)
		.innerJoin(courses, eq(courses.id, courseMeetings.courseId))
		.where(
			and(
				eq(courseMeetingAttendances.studentId, studentId),
				isNotNull(courseMeetingAttendances.status),
				ne(courses.status, "ditutup"),
			),
		)
		.groupBy(courseMeetings.courseId);
	const terisiBy = new Map(terisi.map((t) => [t.courseId, t]));
	return rows.map(({ courseId, ...r }) => {
		const t = terisiBy.get(courseId ?? 0);
		const row = t
			? {
					...r,
					attendancePresent: t.hadir,
					totalMeetings: t.total,
					attendanceRate: Math.round((t.hadir / t.total) * 100),
				}
			: r;
		return {
			...row,
			berjalan: Boolean(t),
			// Belum ada pertemuan yang diisi bukan berarti kehadirannya rendah.
			isLow:
				(t !== undefined || (r.attendancePresent ?? 0) > 0) &&
				(row.attendanceRate ?? 0) < MIN_ATTENDANCE_RATE,
		};
	});
}

async function krsTodos(studentId: number): Promise<TodoItem[]> {
	let view: Awaited<ReturnType<typeof getStudentKrsView>>;
	try {
		view = await getStudentKrsView(studentId);
	} catch {
		return []; // data KRS belum siap (mis. kurikulum belum diatur): tidak ada tugas
	}
	const { gate, status, term } = view;
	if (gate.canSubmit && status === "ditolak") {
		return [
			{
				key: "krs-ditolak",
				kind: "krs",
				title: "KRS ditolak PA, perbaiki lalu ajukan kembali",
				detail:
					view.rejectionNote ||
					(term?.krsRevisionEndDate
						? `Batas perbaikan ${tanggal(term.krsRevisionEndDate)}`
						: null),
				href: "/mahasiswa/kuliah",
				actionLabel: "Perbaiki KRS",
			},
		];
	}
	if (gate.canSubmit && status === "draf") {
		return [
			{
				key: "krs-isi",
				kind: "krs",
				title: "Isi dan ajukan KRS semester ini",
				detail: term?.krsEndDate ? `Batas ${tanggal(term.krsEndDate)}` : null,
				href: "/mahasiswa/kuliah",
				actionLabel: "Isi KRS",
			},
		];
	}
	if (status === "diajukan") {
		return [
			{
				key: "krs-menunggu",
				kind: "krs",
				title: "KRS menunggu pemeriksaan PA",
				detail: null,
				href: "/mahasiswa/kuliah",
				actionLabel: "Lihat KRS",
			},
		];
	}
	if (gate.reason?.startsWith("SPP")) {
		return [
			{
				key: "krs-spp",
				kind: "tagihan",
				title: "KRS terkunci: SPP belum lunas",
				detail: gate.reason,
				href: "/mahasiswa/tagihan",
				actionLabel: "Lihat tagihan",
			},
		];
	}
	return [];
}

async function financeTodos(studentId: number): Promise<TodoItem[]> {
	const [extras, semesters] = await Promise.all([
		db.query.financeCustomFields.findMany({
			where: eq(financeCustomFields.studentId, studentId),
			columns: { nominal: true, status: true },
		}),
		db.query.financeSemesters.findMany({
			where: eq(financeSemesters.studentId, studentId),
			columns: { id: true },
		}),
	]);
	const installments = semesters.length
		? await db.query.financeSemesterInstallments.findMany({
				where: inArray(
					financeSemesterInstallments.semesterId,
					semesters.map((s) => s.id),
				),
				columns: { dueDate: true, nominalScheduled: true, nominalPaid: true },
			})
		: [];
	const unpaid = installments
		.filter(
			(i) => i.dueDate && (i.nominalPaid ?? 0) < (i.nominalScheduled ?? 0),
		)
		.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));

	const todos: TodoItem[] = [];
	const next = unpaid[0];
	if (next) {
		todos.push({
			key: "tagihan-cicilan",
			kind: "tagihan",
			title: "Cicilan belum lunas",
			detail: `${rupiah((next.nominalScheduled ?? 0) - (next.nominalPaid ?? 0))} · jatuh tempo ${tanggal(String(next.dueDate))}`,
			href: "/mahasiswa/tagihan",
			actionLabel: "Lihat tagihan",
		});
	}
	// status = true berarti sudah lunas (ditandai Keuangan)
	const extraTotal = extras
		.filter((e) => !e.status)
		.reduce((sum, e) => sum + (e.nominal ?? 0), 0);
	if (extraTotal > 0) {
		todos.push({
			key: "tagihan-tambahan",
			kind: "tagihan",
			title: "Biaya tambahan belum lunas",
			detail: rupiah(extraTotal),
			href: "/mahasiswa/tagihan",
			actionLabel: "Lihat tagihan",
		});
	}
	return todos;
}

async function requestTodos(studentId: number): Promise<TodoItem[]> {
	const rows = await db.query.studentStatusRequests.findMany({
		where: eq(studentStatusRequests.studentId, studentId),
		columns: { id: true, type: true, status: true },
	});
	// Hanya pengajuan buatan mahasiswa; usulan DO dari Akademik tidak termasuk.
	return rows
		.filter((r) => r.type in REQUEST_LABEL && r.status in REQUEST_STATUS)
		.map((r) => ({
			key: `pengajuan-${r.id}`,
			kind: "pengajuan" as const,
			title: `Pengajuan ${REQUEST_LABEL[r.type] ?? r.type} sedang diproses`,
			detail: REQUEST_STATUS[r.status],
			href: "/mahasiswa/kuliah#pengajuan",
			actionLabel: "Lihat pengajuan",
		}));
}

async function warningTodos(
	studentId: number,
	currentSemester: number,
): Promise<TodoItem[]> {
	const [academic, attendance] = await Promise.all([
		db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
			columns: { gpa: true },
		}),
		getOwnAttendanceSummary(studentId),
	]);
	const todos: TodoItem[] = [];
	const gpa = academic?.gpa ?? 0;
	if (gpa > 0 && gpa < GPA_WARNING_BELOW) {
		todos.push({
			key: "peringatan-ipk",
			kind: "peringatan",
			title: "Peringatan akademik: IPK di bawah 2,00",
			detail: "Diskusikan rencana belajar dengan PA Anda.",
			href: "/mahasiswa/kuliah",
			actionLabel: "Lihat nilai",
		});
	}
	const low = attendance.filter(
		(a) => a.isLow && a.semester === currentSemester,
	);
	if (low.length > 0) {
		todos.push({
			key: "peringatan-hadir",
			kind: "peringatan",
			title: `Kehadiran di bawah ${MIN_ATTENDANCE_RATE}% di ${low.length} mata kuliah`,
			detail: low
				.slice(0, 3)
				.map((a) => `${a.courseName} ${a.attendanceRate ?? 0}%`)
				.join(", "),
			href: "/mahasiswa/jadwal#kehadiran",
			actionLabel: "Lihat kehadiran",
		});
	}
	return todos;
}

/**
 * Isi Beranda mahasiswa: daftar "Perlu dilakukan" + jadwal hari ini.
 * Semua dihitung dari data yang sudah ada; tidak ada tabel baru.
 */
export async function getStudentHome(student: {
	id: number;
	cohort: number;
	studentStatus: string | null;
	currentSemester: number | null;
}) {
	const schedule = await getOwnWeekSchedule(student);
	const { time } = nowWib();
	const today = schedule.items.filter((i) => i.isToday);
	const absenTodos: TodoItem[] = today
		.filter(
			(i) =>
				i.type !== "praktikum" &&
				!i.attendance &&
				(!i.endTime || i.endTime >= time),
		)
		.map((i) => ({
			key: `absen-${i.key}`,
			kind: "absen",
			title: `Absen ${i.title}`,
			detail: [i.startTime && `${i.startTime}–${i.endTime ?? ""}`, i.room]
				.filter(Boolean)
				.join(" · "),
			href: "/mahasiswa/jadwal",
			actionLabel: "Absen sekarang",
		}));

	const [krs, finance, requests, warnings] = await Promise.all([
		krsTodos(student.id),
		financeTodos(student.id),
		requestTodos(student.id),
		warningTodos(student.id, student.currentSemester || 1),
	]);

	return {
		studentStatus: student.studentStatus,
		// Urutan = paling mendesak dulu
		todos: [...krs, ...absenTodos, ...finance, ...requests, ...warnings],
		today,
	};
}
