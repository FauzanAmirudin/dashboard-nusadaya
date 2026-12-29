/**
 * Alur KRS: mahasiswa → PA → kelas dosen (prototipe Bab 05–07)
 * Uji integrasi dengan DB lokal. Data uji dibuat lalu dibersihkan;
 * data asli mahasiswa uji disimpan dulu dan dipulihkan di akhir.
 */
import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../src/db";
import {
	academicTerms,
	courseEnrollments,
	financeSemesters,
	krsItems,
	studentSemesterRegistrations,
	students,
	users,
} from "../src/db/schema";
import { cacheDel } from "../src/lib/cache";
import { getActiveAcademicTerm } from "../src/modules/academic/curriculum.service";
import {
	getStudentKrsView,
	KrsError,
	listPendingKrs,
	reviewKrs,
	submitStudentKrs,
} from "../src/modules/academic/krs.service";

describe("Alur KRS: mahasiswa → PA → kelas dosen (prototipe Bab 05–07)", () => {
	it("semua skenario prototipe terpenuhi", async () => {
		const failures: string[] = [];
		const ok = (c: boolean, m: string) => {
			if (!c) failures.push(m);
		};
		const term = (await getActiveAcademicTerm())!;
		const orig = {
			krsStartDate: term.krsStartDate,
			krsEndDate: term.krsEndDate,
			krsReviewEndDate: term.krsReviewEndDate,
			krsRevisionEndDate: term.krsRevisionEndDate,
		};
		const setWin = async (w: any) => {
			await db
				.update(academicTerms)
				.set(w)
				.where(eq(academicTerms.id, term.id));
			await cacheDel("cache:academic-term:active");
		};
		const st = (await db.query.students.findFirst({
			where: eq(students.id, 173),
		}))!;
		const origSem = st.currentSemester;
		const origSub = st.subProgram;
		await db
			.update(students)
			.set({ currentSemester: 5, subProgram: "Malaysia-Hospitality" })
			.where(eq(students.id, st.id));
		let finId: number | null = null;
		// Simpan & lepas sementara KRS/peserta kelas yang sudah ada, lalu pulihkan di akhir
		const snapReg = await db.query.studentSemesterRegistrations.findFirst({
			where: and(
				eq(studentSemesterRegistrations.studentId, st.id),
				eq(studentSemesterRegistrations.termId, term.id),
			),
		});
		const snapItems = snapReg
			? await db.query.krsItems.findMany({
					where: eq(krsItems.registrationId, snapReg.id),
				})
			: [];
		const snapEnr = await db.query.courseEnrollments.findMany({
			where: and(
				eq(courseEnrollments.studentId, st.id),
				eq(courseEnrollments.termId, term.id),
			),
		});
		if (snapReg)
			await db
				.delete(studentSemesterRegistrations)
				.where(eq(studentSemesterRegistrations.id, snapReg.id));
		await db
			.delete(courseEnrollments)
			.where(
				and(
					eq(courseEnrollments.studentId, st.id),
					eq(courseEnrollments.termId, term.id),
				),
			);
		try {
			await setWin({
				krsStartDate: "2026-12-10",
				krsEndDate: "2026-12-16",
				krsReviewEndDate: "2026-12-19",
				krsRevisionEndDate: "2026-12-22",
			});
			let v = await getStudentKrsView(st.id);
			ok(
				/SPP Semester 5 belum lunas/.test(v.gate.reason || ""),
				`SPP belum lunas → "${v.gate.reason}"`,
			);
			const [fin] = await db
				.insert(financeSemesters)
				.values({ studentId: st.id, semesterNumber: 5, status: "LUNAS" })
				.returning();
			finId = fin.id;
			v = await getStudentKrsView(st.id);
			ok(
				v.phase === "belum_dibuka" &&
					/dibuka mulai 2026-12-10/.test(v.gate.reason || ""),
				`Belum dibuka → "${v.gate.reason}"`,
			);
			await setWin({
				krsStartDate: "2026-11-28",
				krsEndDate: "2026-12-04",
				krsReviewEndDate: "2026-12-07",
				krsRevisionEndDate: "2026-12-10",
			});
			v = await getStudentKrsView(st.id);
			ok(
				v.phase === "isi" &&
					v.status === "draf" &&
					v.gate.canSubmit &&
					v.items.length > 0,
				`Paketan terisi otomatis: ${v.items.length} MK, ${v.totalSks} SKS, status ${v.status}`,
			);
			ok(!v.canPrint, "Cetak KRS terkunci saat Draf");
			v = await submitStudentKrs(st.id);
			ok(
				v.status === "diajukan" && !v.gate.canEdit,
				"Ajukan → Diajukan & terkunci",
			);
			const paUser = (await db.query.users.findFirst({
				where: eq(users.id, st.paId!),
			}))!;
			const otherPa = (await db.query.users.findFirst({
				where: eq(users.id, 51),
			}))!;
			const pending = await listPendingKrs(paUser as any);
			ok(
				pending.items.some((i: any) => i.student.id === st.id),
				"Muncul di Persetujuan KRS milik PA-nya",
			);
			const otherList = await listPendingKrs(otherPa as any);
			ok(
				!otherList.items.some((i: any) => i.student.id === st.id),
				"Tidak muncul di daftar PA lain",
			);
			try {
				await reviewKrs({
					registrationId: v.registrationId!,
					reviewer: otherPa as any,
					decision: "approve",
				});
				ok(false, "PA lain bisa menyetujui");
			} catch (e) {
				ok(e instanceof KrsError && e.status === 403, "PA lain ditolak (403)");
			}
			try {
				await reviewKrs({
					registrationId: v.registrationId!,
					reviewer: paUser as any,
					decision: "reject",
				});
				ok(false, "Tolak tanpa catatan lolos");
			} catch (e) {
				ok(e instanceof KrsError, "Tolak tanpa catatan ditolak");
			}
			await reviewKrs({
				registrationId: v.registrationId!,
				reviewer: paUser as any,
				decision: "reject",
				note: "Tambahkan MK praktik",
			});
			v = await getStudentKrsView(st.id);
			ok(
				v.status === "ditolak" &&
					v.rejectionNote === "Tambahkan MK praktik" &&
					v.gate.canSubmit,
				"Ditolak + catatan tampil, bisa ajukan ulang",
			);
			v = await submitStudentKrs(st.id);
			ok(v.status === "diajukan", "Ajukan ulang → kembali ke PA");
			await setWin({
				krsStartDate: "2026-11-20",
				krsEndDate: "2026-11-25",
				krsReviewEndDate: "2026-11-28",
				krsRevisionEndDate: "2026-12-05",
			});
			const akd = (await db.query.users.findFirst({
				where: eq(users.role, "akademik"),
			}))!;
			const akdList = await listPendingKrs(akd as any);
			const row = akdList.items.find((i: any) => i.student.id === st.id);
			ok(
				!!row?.overdue,
				"Lewat masa pemeriksaan → peringatan (overdue) di Akademik",
			);
			await reviewKrs({
				registrationId: v.registrationId!,
				reviewer: akd as any,
				decision: "approve",
			});
			v = await getStudentKrsView(st.id);
			const enr = await db.query.courseEnrollments.findMany({
				where: and(
					eq(courseEnrollments.studentId, st.id),
					eq(courseEnrollments.termId, term.id),
					eq(courseEnrollments.status, "aktif"),
				),
			});
			ok(
				v.status === "disetujui_pa" && v.canPrint,
				"Akademik menyetujui menggantikan PA → Cetak KRS terbuka",
			);
			ok(enr.length === v.items.length, `Nama masuk ${enr.length} kelas dosen`);
			ok(v.gate.canRevise, "Masa perbaikan masih buka → boleh revisi");
			await setWin({
				krsStartDate: "2026-11-10",
				krsEndDate: "2026-11-16",
				krsReviewEndDate: "2026-11-19",
				krsRevisionEndDate: "2026-11-22",
			});
			v = await getStudentKrsView(st.id);
			ok(
				v.status === "final" && !v.gate.canRevise,
				"Lewat masa perbaikan → Final & terkunci",
			);
			await db
				.update(students)
				.set({ studentStatus: "cuti" })
				.where(eq(students.id, st.id));
			v = await getStudentKrsView(st.id);
			ok(
				/cuti/.test(v.gate.reason || ""),
				`Mahasiswa cuti → "${v.gate.reason}"`,
			);
		} catch (e: any) {
			failures.push(String(e));
		} finally {
			await db
				.update(students)
				.set({
					studentStatus: "aktif",
					currentSemester: origSem,
					subProgram: origSub,
				})
				.where(eq(students.id, st.id));
			const reg = await db.query.studentSemesterRegistrations.findFirst({
				where: and(
					eq(studentSemesterRegistrations.studentId, st.id),
					eq(studentSemesterRegistrations.termId, term.id),
				),
			});
			if (reg) {
				await db.delete(krsItems).where(eq(krsItems.registrationId, reg.id));
				await db
					.delete(studentSemesterRegistrations)
					.where(eq(studentSemesterRegistrations.id, reg.id));
			}
			await db
				.delete(courseEnrollments)
				.where(
					and(
						eq(courseEnrollments.studentId, st.id),
						eq(courseEnrollments.termId, term.id),
					),
				);
			if (finId)
				await db.delete(financeSemesters).where(eq(financeSemesters.id, finId));
			if (snapReg)
				await db.insert(studentSemesterRegistrations).values(snapReg);
			if (snapItems.length) await db.insert(krsItems).values(snapItems);
			if (snapEnr.length) await db.insert(courseEnrollments).values(snapEnr);
			await setWin(orig);
			console.log(
				"Data uji dibersihkan, KRS asli dipulihkan, tanggal periode dikembalikan.",
			);
		}
		expect(failures).toEqual([]);
	}, 60000);
});
