/**
 * Alur KRS: mahasiswa → PA → kelas dosen (prototipe Bab 05–07)
 * Uji integrasi dengan DB lokal. Data uji dibuat lalu dibersihkan;
 * data asli mahasiswa uji disimpan dulu dan dipulihkan di akhir.
 */
import { describe, expect, it } from "bun:test";
import { and, eq, ne } from "drizzle-orm";
import { db } from "../src/db";
import {
	academicTerms,
	courseEnrollments,
	courses,
	financeSemesters,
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
import {
	ANGKATAN_UJI,
	buatMahasiswaUji,
	hapusMahasiswaUji,
	hari,
} from "./mahasiswa-uji";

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
		const st = await buatMahasiswaUji();
		const pengampu = (await db.query.users.findFirst({
			where: eq(users.role, "dosen"),
		}))!;
		const [kelas] = await db
			.insert(courses)
			.values({
				code: `UJI-KRS-${Date.now()}`,
				name: "MK Uji KRS",
				type: "teori",
				sks: 2,
				dosenId: pengampu.id,
				cohort: ANGKATAN_UJI,
				rombel: "Kelas A",
				semester: 5,
				termId: term.id,
				status: "dibuka",
			})
			.returning();
		await db
			.update(students)
			.set({ currentSemester: 5, subProgram: "Malaysia-Hospitality" })
			.where(eq(students.id, st.id));
		try {
			await setWin({
				krsStartDate: hari(8),
				krsEndDate: hari(14),
				krsReviewEndDate: hari(17),
				krsRevisionEndDate: hari(20),
			});
			let v = await getStudentKrsView(st.id);
			ok(
				/SPP Semester 5 belum lunas/.test(v.gate.reason || ""),
				`SPP belum lunas → "${v.gate.reason}"`,
			);
			await db
				.insert(financeSemesters)
				.values({ studentId: st.id, semesterNumber: 5, status: "LUNAS" });
			v = await getStudentKrsView(st.id);
			ok(
				v.phase === "belum_dibuka" &&
					(v.gate.reason || "").includes(`dibuka mulai ${hari(8)}`),
				`Belum dibuka → "${v.gate.reason}"`,
			);
			await setWin({
				krsStartDate: hari(-4),
				krsEndDate: hari(2),
				krsReviewEndDate: hari(5),
				krsRevisionEndDate: hari(8),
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
				where: and(eq(users.role, "pa"), ne(users.id, st.paId!)),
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
				krsStartDate: hari(-12),
				krsEndDate: hari(-7),
				krsReviewEndDate: hari(-4),
				krsRevisionEndDate: hari(3),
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
			ok(!v.gate.canRevise, "Paketan: tidak ada revisi setelah disetujui");
			await setWin({
				krsStartDate: hari(-22),
				krsEndDate: hari(-16),
				krsReviewEndDate: hari(-13),
				krsRevisionEndDate: hari(-10),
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
			await setWin(orig);
			await hapusMahasiswaUji(st.id);
			await db.delete(courses).where(eq(courses.id, kelas.id));
		}
		expect(failures).toEqual([]);
	}, 60000);
});
