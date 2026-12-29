/**
 * Layanan KRS (Kartu Rencana Studi) sesuai prototipe alur akademik Bab 05–07.
 *
 * Status: draf → diajukan → (ditolak → diajukan) → disetujui_pa → final
 * - Peserta kelas dosen (course_enrollments) dibentuk saat KRS disetujui.
 * - Masa KRS per periode: isi (krsStart..krsEnd), pemeriksaan PA (s.d.
 *   krsReviewEnd), perbaikan (s.d. krsRevisionEnd). Lewat masa perbaikan,
 *   KRS yang disetujui menjadi Final (dikunci) secara otomatis.
 */
import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "../../db";
import {
	academicAuditLogs,
	type academicTerms,
	classSchedules,
	courseEnrollments,
	courseGrades,
	courses,
	curricula,
	curriculumSemesterSettings,
	financeSemesters,
	krsItems,
	masterCourses,
	studentSemesterRegistrations,
	students,
	users,
} from "../../db/schema";
import { getUserRoles, hasRole } from "../../lib/permissions";
import { notifyStudent } from "../notifications/notify.service";
import { getActiveAcademicTerm } from "./curriculum.service";

export type KrsStatus =
	| "draf"
	| "diajukan"
	| "ditolak"
	| "disetujui_pa"
	| "final";

export type KrsPhase =
	| "tanpa_jadwal"
	| "belum_dibuka"
	| "isi"
	| "pemeriksaan"
	| "perbaikan"
	| "tutup";

export class KrsError extends Error {
	constructor(
		message: string,
		public status = 400,
		public code?: string,
	) {
		super(message);
		this.name = "KrsError";
	}
}

type Term = typeof academicTerms.$inferSelect;
type Student = typeof students.$inferSelect;
type Registration = typeof studentSemesterRegistrations.$inferSelect;

/** Tanggal hari ini (WIB) dalam format YYYY-MM-DD. */
export function todayIso(now = new Date()): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Jakarta",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(now);
}

export function getKrsPhase(term: Term | null | undefined, today = todayIso()) {
	if (!term?.krsStartDate || !term.krsEndDate) return "tanpa_jadwal" as const;
	const reviewEnd = term.krsReviewEndDate || term.krsEndDate;
	const revisionEnd = term.krsRevisionEndDate || reviewEnd;
	if (today < term.krsStartDate) return "belum_dibuka" as const;
	if (today <= term.krsEndDate) return "isi" as const;
	if (today <= reviewEnd) return "pemeriksaan" as const;
	if (today <= revisionEnd) return "perbaikan" as const;
	return "tutup" as const;
}

function lastKrsDay(term: Term) {
	return (
		term.krsRevisionEndDate || term.krsReviewEndDate || term.krsEndDate || ""
	);
}

/** Kurikulum yang berlaku untuk mahasiswa (angkatan & sub-program). */
export async function resolveCurriculumForStudent(student: Student) {
	const list = await db.query.curricula.findMany({
		where: and(
			eq(curricula.isActive, true),
			lte(curricula.startCohort, student.cohort),
			or(isNull(curricula.endCohort), gte(curricula.endCohort, student.cohort)),
		),
	});
	const exact = list.find(
		(c) => c.subProgram && c.subProgram === student.subProgram,
	);
	return exact || list.find((c) => !c.subProgram) || list[0] || null;
}

export async function getKrsMode(
	curriculumId: number | undefined,
	semester: number,
) {
	if (!curriculumId) return "paket" as const;
	const setting = await db.query.curriculumSemesterSettings.findFirst({
		where: and(
			eq(curriculumSemesterSettings.curriculumId, curriculumId),
			eq(curriculumSemesterSettings.semester, semester),
		),
	});
	return setting?.krsMode === "per_mk"
		? ("per_mk" as const)
		: ("paket" as const);
}

/** SPP semester berjalan lunas? (wajib mulai Semester 2 — AKD-065) */
export async function isSppPaid(studentId: number, semester: number) {
	if (semester <= 1) return true;
	const row = await db.query.financeSemesters.findFirst({
		where: and(
			eq(financeSemesters.studentId, studentId),
			eq(financeSemesters.semesterNumber, semester),
			eq(financeSemesters.status, "LUNAS"),
		),
	});
	return Boolean(row);
}

function rombelMatches(
	courseRombel: string | null,
	studentRombel: string | null,
) {
	return (
		!courseRombel || courseRombel === "Semua" || courseRombel === studentRombel
	);
}

function peminatanMatches(coursePeminatan: string | null, sub: string | null) {
	return !coursePeminatan || !sub || coursePeminatan === sub;
}

/** Kelas di periode ini yang boleh diambil mahasiswa. */
async function getOpenClassesForStudent(student: Student, termId: number) {
	const rows = await db.query.courses.findMany({
		where: and(
			eq(courses.termId, termId),
			eq(courses.cohort, student.cohort),
			eq(courses.status, "dibuka"),
		),
	});
	return rows.filter(
		(c) =>
			rombelMatches(c.rombel, student.rombel) &&
			peminatanMatches(c.peminatan, student.subProgram),
	);
}

/** Cari bentrok jadwal di antara kumpulan kelas (AKD-069). */
export async function findScheduleConflicts(
	courseIds: number[],
	termId: number,
) {
	if (courseIds.length < 2) return [];
	const rows = await db
		.select()
		.from(classSchedules)
		.where(
			and(
				inArray(classSchedules.courseId, courseIds),
				eq(classSchedules.termId, termId),
			),
		);
	const conflicts: { a: string; b: string; day: string; time: string }[] = [];
	for (let i = 0; i < rows.length; i++) {
		for (let j = i + 1; j < rows.length; j++) {
			const x = rows[i];
			const y = rows[j];
			if (x.courseId === y.courseId) continue;
			if (x.dayOfWeek.toLowerCase() !== y.dayOfWeek.toLowerCase()) continue;
			if (x.startTime < y.endTime && x.endTime > y.startTime) {
				conflicts.push({
					a: x.subject,
					b: y.subject,
					day: x.dayOfWeek,
					time: `${x.startTime}–${x.endTime} / ${y.startTime}–${y.endTime}`,
				});
			}
		}
	}
	return conflicts;
}

async function getRegistration(studentId: number, termId: number) {
	return db.query.studentSemesterRegistrations.findFirst({
		where: and(
			eq(studentSemesterRegistrations.studentId, studentId),
			eq(studentSemesterRegistrations.termId, termId),
		),
	});
}

/**
 * Pastikan KRS mahasiswa untuk periode ini ada. Mode Paketan langsung
 * terisi otomatis dari kelas semester itu (AKD-066).
 */
async function ensureRegistration(student: Student, term: Term) {
	const existing = await getRegistration(student.id, term.id);
	const semester = existing?.semester || student.currentSemester || 1;
	let registration = existing;
	if (!registration) {
		const [created] = await db
			.insert(studentSemesterRegistrations)
			.values({
				studentId: student.id,
				termId: term.id,
				semester,
				status: "aktif",
				krsStatus: "draf",
			})
			.onConflictDoNothing()
			.returning();
		registration = created || (await getRegistration(student.id, term.id));
	}
	if (!registration) throw new KrsError("Gagal menyiapkan KRS", 500);

	// KRS draf yang masih kosong (mis. dibuat saat Pergantian Semester) diisi
	// otomatis bila mode Paketan (AKD-066)
	if (registration.krsStatus === "draf") {
		const hasItems = await db.query.krsItems.findFirst({
			where: and(
				eq(krsItems.registrationId, registration.id),
				eq(krsItems.isRepeat, false),
			),
		});
		if (!hasItems) {
			const curriculum = await resolveCurriculumForStudent(student);
			const mode = await getKrsMode(curriculum?.id, semester);
			if (mode === "paket") {
				const classes = (
					await getOpenClassesForStudent(student, term.id)
				).filter((c) => !c.semester || c.semester === semester);
				if (classes.length > 0) {
					await db
						.insert(krsItems)
						.values(
							classes.map((c) => ({
								registrationId: registration!.id,
								courseId: c.id,
								masterCourseId: c.masterCourseId,
							})),
						)
						.onConflictDoNothing();
				}
			}
		}
	}

	await syncRepeatItems(student, term, registration);
	return registration;
}

/**
 * Mata kuliah wajib ulang (AKD-170–172): otomatis masuk KRS semester ini
 * dengan tanda "Mengulang". Bila kelasnya belum dibuka, ditandai
 * "menunggu_dibuka" lalu masuk sendiri begitu kelasnya dibuka.
 */
async function syncRepeatItems(
	student: Student,
	term: Term,
	registration: Registration,
) {
	if (registration.krsStatus === "final") return;

	const failed = await db
		.select({
			courseId: courseGrades.courseId,
			masterCourseId: courses.masterCourseId,
			courseTermId: courses.termId,
		})
		.from(courseGrades)
		.innerJoin(courses, eq(courses.id, courseGrades.courseId))
		.where(
			and(
				eq(courseGrades.studentId, student.id),
				eq(courseGrades.mustRepeat, true),
			),
		);
	// Hanya MK dari periode sebelumnya yang belum diulang/lulus
	const pending = failed.filter(
		(f) => f.masterCourseId && f.courseTermId !== term.id,
	);
	if (pending.length === 0) return;

	const items = await db.query.krsItems.findMany({
		where: eq(krsItems.registrationId, registration.id),
	});
	let attached = false;

	for (const f of pending) {
		const masterId = f.masterCourseId as number;
		const existingItem = items.find((i) => i.masterCourseId === masterId);
		// AKD-171: MK ulang yang sengaja dilepas mahasiswa tidak dimasukkan lagi
		if (existingItem && existingItem.status === "dilepas") continue;
		if (existingItem && existingItem.status === "dipilih") {
			if (!existingItem.isRepeat) {
				await db
					.update(krsItems)
					.set({ isRepeat: true })
					.where(eq(krsItems.id, existingItem.id));
			}
			continue;
		}

		// Cari kelas MK yang sama di periode ini (utamakan rombel mahasiswa)
		const openClasses = await db.query.courses.findMany({
			where: and(
				eq(courses.termId, term.id),
				eq(courses.masterCourseId, masterId),
				eq(courses.status, "dibuka"),
			),
		});
		const target =
			openClasses.find((c) => rombelMatches(c.rombel, student.rombel)) ||
			openClasses[0];

		if (target) {
			// Kelasnya sudah ada di KRS (mis. dari paket) → cukup ditandai Mengulang
			const sameClass = items.find((i) => i.courseId === target.id);
			if (sameClass) {
				await db
					.update(krsItems)
					.set({ isRepeat: true, masterCourseId: masterId, status: "dipilih" })
					.where(eq(krsItems.id, sameClass.id));
				if (existingItem && existingItem.id !== sameClass.id) {
					await db.delete(krsItems).where(eq(krsItems.id, existingItem.id));
				}
			} else if (existingItem) {
				await db
					.update(krsItems)
					.set({ courseId: target.id, status: "dipilih" })
					.where(eq(krsItems.id, existingItem.id));
			} else {
				await db
					.insert(krsItems)
					.values({
						registrationId: registration.id,
						courseId: target.id,
						masterCourseId: masterId,
						isRepeat: true,
						status: "dipilih",
					})
					.onConflictDoNothing();
			}
			attached = true;
		} else if (!existingItem) {
			await db.insert(krsItems).values({
				registrationId: registration.id,
				courseId: null,
				masterCourseId: masterId,
				isRepeat: true,
				status: "menunggu_dibuka",
			});
		}
	}

	// KRS yang sudah disetujui: kelas ulang yang baru dibuka langsung masuk kelas dosen
	if (attached && registration.krsStatus === "disetujui_pa") {
		await syncEnrollmentsFromKrs(registration, registration.krsReviewedBy);
	}
}

/** Lewat masa perbaikan: KRS yang disetujui menjadi Final (AKD-087). */
async function finalizeIfClosed(registration: Registration, term: Term) {
	if (
		registration.krsStatus === "disetujui_pa" &&
		getKrsPhase(term) === "tutup"
	) {
		const [updated] = await db
			.update(studentSemesterRegistrations)
			.set({ krsStatus: "final", updatedAt: new Date() })
			.where(eq(studentSemesterRegistrations.id, registration.id))
			.returning();
		await notifyStudent(registration.studentId, {
			title: "KRS sudah final",
			body: "Masa perbaikan KRS sudah ditutup.",
			link: "/mahasiswa/kuliah",
		});
		return updated;
	}
	return registration;
}

/** Finalkan semua KRS disetujui di satu periode (dipakai saat pergantian semester). */
export async function finalizeTermKrs(termId: number) {
	await db
		.update(studentSemesterRegistrations)
		.set({ krsStatus: "final", updatedAt: new Date() })
		.where(
			and(
				eq(studentSemesterRegistrations.termId, termId),
				eq(studentSemesterRegistrations.krsStatus, "disetujui_pa"),
			),
		);
}

async function loadItems(registrationId: number) {
	const items = await db.query.krsItems.findMany({
		where: eq(krsItems.registrationId, registrationId),
	});
	const ids = items.map((i) => i.courseId).filter((x): x is number => !!x);
	const courseRows = ids.length
		? await db.query.courses.findMany({
				where: inArray(courses.id, ids),
				with: { dosen: { columns: { id: true, fullName: true } } },
			})
		: [];
	const byId = new Map(courseRows.map((c) => [c.id, c]));
	const masterIds = items
		.filter((i) => !i.courseId && i.masterCourseId)
		.map((i) => i.masterCourseId as number);
	const masterRows = masterIds.length
		? await db.query.masterCourses.findMany({
				where: inArray(masterCourses.id, masterIds),
			})
		: [];
	const masterById = new Map(masterRows.map((m) => [m.id, m]));
	return items.map((i) => {
		const c = i.courseId ? byId.get(i.courseId) : undefined;
		const m = i.masterCourseId ? masterById.get(i.masterCourseId) : undefined;
		return {
			id: i.id,
			courseId: i.courseId,
			status: i.status,
			isRepeat: i.isRepeat,
			code: c?.code ?? m?.code ?? null,
			name: c?.name ?? m?.name ?? null,
			sks: c?.sks ?? 0,
			type: c?.type ?? null,
			dosen: c?.dosen?.fullName ?? null,
		};
	});
}

/** Gerbang & aksi yang tersedia untuk mahasiswa (AKD-063/064/065/072/083/084). */
function computeStudentGate(params: {
	student: Student;
	term: Term | null;
	registration: Registration | null;
	sppPaid: boolean;
}) {
	const { student, term, registration, sppPaid } = params;
	const deny = (reason: string) => ({
		canEdit: false,
		canSubmit: false,
		canRevise: false,
		reason,
	});

	if (student.studentStatus === "cuti") {
		return deny("Anda sedang cuti, jadi tidak mengisi KRS semester ini.");
	}
	if (student.studentStatus !== "aktif") {
		return deny("Status Anda belum aktif.");
	}
	if (!term) return deny("Belum ada periode akademik yang aktif.");
	const phase = getKrsPhase(term);
	if (phase === "tanpa_jadwal") {
		return deny("Masa isi KRS belum diatur oleh Bagian Akademik.");
	}
	if (!sppPaid) {
		return deny(
			`SPP Semester ${student.currentSemester || 1} belum lunas. Lunasi SPP di Keuangan untuk membuka KRS.`,
		);
	}
	if (phase === "belum_dibuka") {
		return deny(`Masa isi KRS dibuka mulai ${term.krsStartDate}.`);
	}

	const status = (registration?.krsStatus || "draf") as KrsStatus;
	const today = todayIso();
	const beforeRevisionEnd = today <= lastKrsDay(term);

	switch (status) {
		case "draf":
			if (phase === "isi") {
				return {
					canEdit: true,
					canSubmit: true,
					canRevise: false,
					reason: null,
				};
			}
			return deny("Masa isi KRS sudah tutup dan KRS belum diajukan.");
		case "ditolak":
			if (beforeRevisionEnd) {
				return {
					canEdit: true,
					canSubmit: true,
					canRevise: false,
					reason: null,
				};
			}
			return deny("Masa perbaikan KRS sudah lewat.");
		case "diajukan":
			return deny("KRS sedang menunggu pemeriksaan PA.");
		case "disetujui_pa":
			return {
				canEdit: false,
				canSubmit: false,
				canRevise: beforeRevisionEnd,
				reason: beforeRevisionEnd
					? null
					: "KRS sudah disetujui dan masa perbaikan sudah lewat.",
			};
		default:
			return deny("KRS sudah final dan terkunci.");
	}
}

/** Data KRS lengkap untuk layar "KRS Saya" (AKD-062, AKD-071). */
export async function getStudentKrsView(studentId: number) {
	const student = await db.query.students.findFirst({
		where: eq(students.id, studentId),
	});
	if (!student) throw new KrsError("Data mahasiswa tidak ditemukan", 404);

	const term = (await getActiveAcademicTerm()) as Term | null;
	const semester = student.currentSemester || 1;
	const sppPaid = await isSppPaid(student.id, semester);
	const curriculum = await resolveCurriculumForStudent(student);
	const mode = await getKrsMode(curriculum?.id, semester);
	const maxSks = curriculum?.maxSksPerSemester ?? 24;

	let registration: Registration | null = null;
	if (term) {
		const phase = getKrsPhase(term);
		const canPrepare =
			student.studentStatus === "aktif" &&
			sppPaid &&
			(phase === "isi" || phase === "pemeriksaan" || phase === "perbaikan");
		registration = canPrepare
			? await ensureRegistration(student, term)
			: ((await getRegistration(student.id, term.id)) ?? null);
		if (registration) registration = await finalizeIfClosed(registration, term);
	}

	const allItems = registration ? await loadItems(registration.id) : [];
	const items = allItems.filter((i) => i.status !== "dilepas");
	const releasedRepeats = allItems.filter((i) => i.status === "dilepas");
	const baseGate = computeStudentGate({
		student,
		term,
		registration,
		sppPaid,
	});
	// Paketan: mata kuliah tidak bisa diubah, jadi tidak ada revisi setelah disetujui.
	const gate = mode === "paket" ? { ...baseGate, canRevise: false } : baseGate;
	const status = (registration?.krsStatus || "draf") as KrsStatus;

	let available: Awaited<ReturnType<typeof getOpenClassesForStudent>> = [];
	if (term && mode === "per_mk" && (gate.canEdit || gate.canRevise)) {
		available = await getOpenClassesForStudent(student, term.id);
	}

	const pa = student.paId
		? await db.query.users.findFirst({
				where: eq(users.id, student.paId),
				columns: { fullName: true },
			})
		: null;

	const chosenIds = items
		.filter((i) => i.status === "dipilih" && i.courseId)
		.map((i) => i.courseId as number);
	const conflicts = term ? await findScheduleConflicts(chosenIds, term.id) : [];

	return {
		student: {
			id: student.id,
			name: student.name,
			nim: student.nim,
			cohort: student.cohort,
			rombel: student.rombel,
			program: student.program,
			subProgram: student.subProgram,
			semester,
			paName: pa?.fullName ?? null,
		},
		term: term
			? {
					id: term.id,
					name: term.name,
					krsStartDate: term.krsStartDate,
					krsEndDate: term.krsEndDate,
					krsReviewEndDate: term.krsReviewEndDate,
					krsRevisionEndDate: term.krsRevisionEndDate,
				}
			: null,
		phase: getKrsPhase(term),
		mode,
		maxSks,
		status,
		rejectionNote: registration?.krsRejectionNote ?? null,
		registrationId: registration?.id ?? null,
		items,
		// AKD-171: MK ulang yang dilepas mahasiswa (ikut diperiksa PA)
		releasedRepeats: releasedRepeats.map((i) => ({
			code: i.code,
			name: i.name,
		})),
		totalSks: items.reduce((sum, i) => sum + (i.sks || 0), 0),
		conflicts,
		available: available.map((c) => ({
			courseId: c.id,
			code: c.code,
			name: c.name,
			sks: c.sks,
			type: c.type,
			semester: c.semester,
		})),
		gate,
		canPrint: status === "disetujui_pa" || status === "final",
	};
}

async function requireEditableRegistration(studentId: number) {
	const view = await getStudentKrsView(studentId);
	if (!view.registrationId) {
		throw new KrsError(view.gate.reason || "KRS belum bisa diisi.");
	}
	return view;
}

/** Simpan pilihan MK (mode Per Mata Kuliah) — AKD-067/068/069. */
export async function saveStudentKrsSelection(
	studentId: number,
	courseIds: number[],
) {
	const view = await requireEditableRegistration(studentId);
	if (!view.gate.canEdit) {
		throw new KrsError(view.gate.reason || "KRS tidak bisa diubah sekarang.");
	}
	if (view.mode !== "per_mk") {
		throw new KrsError(
			"Semester ini memakai mode Paketan: mata kuliah sudah terisi otomatis.",
		);
	}
	const uniqueIds = [...new Set(courseIds)];
	const allowed = new Map(view.available.map((c) => [c.courseId, c]));
	const invalid = uniqueIds.filter((id) => !allowed.has(id));
	if (invalid.length > 0) {
		throw new KrsError("Ada mata kuliah yang tidak dibuka untuk Anda.");
	}
	const totalSks = uniqueIds.reduce(
		(sum, id) => sum + (allowed.get(id)?.sks || 0),
		0,
	);
	if (totalSks > view.maxSks) {
		throw new KrsError(
			`Total ${totalSks} SKS melebihi batas ${view.maxSks} SKS.`,
			400,
			"SKS_LIMIT",
		);
	}
	const conflicts = await findScheduleConflicts(uniqueIds, view.term!.id);
	if (conflicts.length > 0) {
		const c = conflicts[0];
		throw new KrsError(
			`Jadwal bentrok: ${c.a} dan ${c.b} (${c.day}).`,
			400,
			"SCHEDULE_CONFLICT",
		);
	}

	const registrationId = view.registrationId!;
	const current = await db.query.krsItems.findMany({
		where: eq(krsItems.registrationId, registrationId),
	});
	// AKD-171: MK ulang yang dilepas mahasiswa ditandai "dilepas" (tidak dihapus)
	const released = current.filter(
		(i) =>
			i.isRepeat &&
			i.status === "dipilih" &&
			i.courseId &&
			!uniqueIds.includes(i.courseId),
	);
	// Item mengulang yang menunggu dibuka tetap dipertahankan
	await db
		.delete(krsItems)
		.where(
			and(
				eq(krsItems.registrationId, registrationId),
				eq(krsItems.status, "dipilih"),
			),
		);
	// Dipilih lagi → hapus penanda "dilepas" untuk kelas itu
	if (uniqueIds.length > 0) {
		await db
			.delete(krsItems)
			.where(
				and(
					eq(krsItems.registrationId, registrationId),
					eq(krsItems.status, "dilepas"),
					inArray(krsItems.courseId, uniqueIds),
				),
			);
		await db
			.insert(krsItems)
			.values(uniqueIds.map((courseId) => ({ registrationId, courseId })));
	}
	if (released.length > 0) {
		await db.insert(krsItems).values(
			released.map((i) => ({
				registrationId,
				courseId: i.courseId,
				masterCourseId: i.masterCourseId,
				isRepeat: true,
				status: "dilepas",
			})),
		);
	}
	return getStudentKrsView(studentId);
}

/** Ajukan KRS ke PA, juga untuk ajukan ulang & revisi (AKD-070, 083, 084). */
export async function submitStudentKrs(studentId: number) {
	const view = await requireEditableRegistration(studentId);
	const canAct = view.gate.canSubmit || view.gate.canRevise;
	if (!canAct) {
		throw new KrsError(view.gate.reason || "KRS tidak bisa diajukan sekarang.");
	}
	const chosen = view.items.filter((i) => i.status === "dipilih" && i.courseId);
	if (chosen.length === 0) {
		throw new KrsError(
			view.mode === "paket"
				? "Belum ada kelas yang dibuka untuk Anda semester ini. Hubungi Bagian Akademik."
				: "Belum ada mata kuliah di KRS. Pilih mata kuliah dulu.",
		);
	}
	// Cek ulang saat mengajukan, semua mode: kelas masih dibuka, SKS, jadwal.
	const classes = await db.query.courses.findMany({
		where: inArray(
			courses.id,
			chosen.map((i) => i.courseId as number),
		),
		columns: { id: true, name: true, status: true },
	});
	const closed = classes.find((c) => c.status !== "dibuka");
	if (closed) {
		throw new KrsError(
			`Kelas "${closed.name}" sudah ditutup. Muat ulang KRS atau hubungi Bagian Akademik.`,
			400,
			"CLASS_CLOSED",
		);
	}
	if (view.totalSks > view.maxSks) {
		throw new KrsError(
			`Total ${view.totalSks} SKS melebihi batas ${view.maxSks} SKS.`,
			400,
			"SKS_LIMIT",
		);
	}
	if (view.conflicts.length > 0) {
		const c = view.conflicts[0];
		throw new KrsError(
			`Jadwal bentrok: ${c.a} dan ${c.b} (${c.day}).`,
			400,
			"SCHEDULE_CONFLICT",
		);
	}
	await db
		.update(studentSemesterRegistrations)
		.set({
			krsStatus: "diajukan",
			krsSubmittedAt: new Date(),
			krsRejectionNote: null,
			sksTaken: view.totalSks,
			updatedAt: new Date(),
		})
		.where(eq(studentSemesterRegistrations.id, view.registrationId!));
	return getStudentKrsView(studentId);
}

/** Peserta kelas dosen = KRS terakhir yang disetujui (AKD-090). */
async function syncEnrollmentsFromKrs(
	registration: Registration,
	actorId: number | null,
) {
	const items = await db.query.krsItems.findMany({
		where: and(
			eq(krsItems.registrationId, registration.id),
			eq(krsItems.status, "dipilih"),
		),
	});
	const courseIds = items
		.map((i) => i.courseId)
		.filter((x): x is number => !!x);

	for (const item of items) {
		if (!item.courseId) continue;
		await db
			.insert(courseEnrollments)
			.values({
				courseId: item.courseId,
				studentId: registration.studentId,
				termId: registration.termId,
				addedBy: actorId || null,
				source: item.isRepeat ? "mengulang" : "paket",
				status: "aktif",
			})
			.onConflictDoUpdate({
				target: [courseEnrollments.courseId, courseEnrollments.studentId],
				set: {
					status: "aktif",
					termId: registration.termId,
					source: item.isRepeat ? "mengulang" : "paket",
					updatedAt: new Date(),
				},
			});
	}

	// Kelas di periode ini yang tidak lagi ada di KRS → dibatalkan
	const current = await db.query.courseEnrollments.findMany({
		where: and(
			eq(courseEnrollments.studentId, registration.studentId),
			eq(courseEnrollments.termId, registration.termId),
			eq(courseEnrollments.status, "aktif"),
		),
	});
	const toCancel = current
		.filter((e) => !courseIds.includes(e.courseId))
		.map((e) => e.id);
	if (toCancel.length > 0) {
		await db
			.update(courseEnrollments)
			.set({
				status: "dibatalkan",
				reason: "Tidak ada di KRS yang disetujui",
				updatedAt: new Date(),
			})
			.where(inArray(courseEnrollments.id, toCancel));
	}
}

type Reviewer = {
	id: number;
	username: string;
	role: string;
	roles?: string[];
};

/** PA yang dibatasi ke mahasiswa bimbingannya (bukan akademik/superadmin). */
function isRestrictedPa(reviewer: Reviewer) {
	const roles = getUserRoles(reviewer);
	return !roles.includes("akademik") && !roles.includes("superadmin");
}

/** PA (atau Akademik menggantikan PA) memeriksa KRS — AKD-081/082/086. */
export async function reviewKrs(params: {
	registrationId: number;
	reviewer: Reviewer;
	decision: "approve" | "reject";
	note?: string;
}) {
	const { registrationId, reviewer, decision, note } = params;
	if (!hasRole(reviewer, "pa", "akademik", "superadmin")) {
		throw new KrsError("Forbidden", 403);
	}
	const registration = await db.query.studentSemesterRegistrations.findFirst({
		where: eq(studentSemesterRegistrations.id, registrationId),
	});
	if (!registration) throw new KrsError("KRS tidak ditemukan", 404);
	const student = await db.query.students.findFirst({
		where: eq(students.id, registration.studentId),
	});
	if (!student) throw new KrsError("Mahasiswa tidak ditemukan", 404);

	const restricted = isRestrictedPa(reviewer);
	if (restricted && student.paId !== reviewer.id) {
		throw new KrsError("Mahasiswa ini bukan bimbingan Anda", 403);
	}
	if (registration.krsStatus !== "diajukan") {
		throw new KrsError("KRS ini tidak sedang menunggu pemeriksaan.");
	}
	if (decision === "reject" && !note?.trim()) {
		throw new KrsError("Tulis catatan perbaikan untuk mahasiswa.");
	}

	const isApprove = decision === "approve";
	const [updated] = await db
		.update(studentSemesterRegistrations)
		.set({
			krsStatus: isApprove ? "disetujui_pa" : "ditolak",
			krsRejectionNote: isApprove ? null : note!.trim(),
			krsReviewedBy: reviewer.id,
			krsReviewedAt: new Date(),
			...(isApprove ? { approvedBy: reviewer.id, approvedAt: new Date() } : {}),
			updatedAt: new Date(),
		})
		.where(eq(studentSemesterRegistrations.id, registration.id))
		.returning();

	if (isApprove) await syncEnrollmentsFromKrs(updated, reviewer.id);
	await notifyStudent(
		student.id,
		isApprove
			? {
					title: "KRS disetujui",
					body: "Jadwal kuliah Anda tampil di menu Jadwal.",
					link: "/mahasiswa/kuliah",
				}
			: {
					title: "KRS perlu diperbaiki",
					body: note!.trim(),
					link: "/mahasiswa/kuliah",
				},
	);

	// Akademik memutuskan menggantikan PA → tercatat (AKD-086)
	if (!restricted && student.paId !== reviewer.id) {
		await db.insert(academicAuditLogs).values({
			termId: registration.termId,
			studentId: student.id,
			action: "krs_override",
			details: { decision, registrationId },
			reason: note?.trim() || "Diperiksa Bagian Akademik menggantikan PA",
			performedBy: reviewer.id,
		});
	}
	return updated;
}

/** Daftar KRS yang menunggu pemeriksaan (AKD-080, AKD-085). */
export async function listPendingKrs(reviewer: Reviewer) {
	const term = (await getActiveAcademicTerm()) as Term | null;
	if (!term) return { term: null, items: [] };
	const restricted = isRestrictedPa(reviewer);

	const rows = await db
		.select({
			registration: studentSemesterRegistrations,
			student: {
				id: students.id,
				name: students.name,
				nim: students.nim,
				cohort: students.cohort,
				rombel: students.rombel,
				paId: students.paId,
			},
		})
		.from(studentSemesterRegistrations)
		.innerJoin(
			students,
			eq(students.id, studentSemesterRegistrations.studentId),
		)
		.where(
			and(
				eq(studentSemesterRegistrations.termId, term.id),
				eq(studentSemesterRegistrations.krsStatus, "diajukan"),
				restricted ? eq(students.paId, reviewer.id) : undefined,
			),
		);

	const today = todayIso();
	const reviewEnd = term.krsReviewEndDate || term.krsEndDate;
	const result = [];
	for (const r of rows) {
		const allItems = await loadItems(r.registration.id);
		const items = allItems.filter((i) => i.status !== "dilepas");
		result.push({
			registrationId: r.registration.id,
			student: r.student,
			semester: r.registration.semester,
			submittedAt: r.registration.krsSubmittedAt,
			totalSks: items.reduce((s, i) => s + (i.sks || 0), 0),
			items,
			releasedRepeats: allItems
				.filter((i) => i.status === "dilepas")
				.map((i) => ({ code: i.code, name: i.name })),
			// Lewat masa pemeriksaan tetapi belum diperiksa → peringatan ke Akademik
			overdue: Boolean(reviewEnd && today > reviewEnd),
		});
	}
	return {
		term: { id: term.id, name: term.name, krsReviewEndDate: reviewEnd },
		items: result,
	};
}
