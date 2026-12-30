/**
 * Cuti, aktif kembali, mengundurkan diri & DO (prototipe Bab 17–18)
 * Uji integrasi dengan DB lokal. Data uji dibuat lalu dibersihkan;
 * data asli mahasiswa uji disimpan dulu dan dipulihkan di akhir.
 */
import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db";
import {
	academicTerms,
	financeCustomFields,
	studentStatusRequests,
	students,
	studentWarnings,
	users,
} from "../src/db/schema";
import { cacheDel } from "../src/lib/cache";
import { getActiveAcademicTerm } from "../src/modules/academic/curriculum.service";
import * as S from "../src/modules/academic/student-status.service";
import { getStudentLoginBlock } from "../src/modules/auth/service/auth.service";
import { buatMahasiswaUji, hapusMahasiswaUji, hari } from "./mahasiswa-uji";

describe("Cuti, aktif kembali, mengundurkan diri & DO (prototipe Bab 17–18)", () => {
	it("semua skenario prototipe terpenuhi", async () => {
		const failures: string[] = [];
		const ok = (c: boolean, m: string) => {
			if (!c) failures.push(m);
		};
		const expectErr = async (p: Promise<any>, m: string) => {
			try {
				await p;
				ok(false, m + " (tidak ditolak)");
			} catch (e: any) {
				ok(e instanceof S.StatusRequestError, `${m} → "${e.message}"`);
			}
		};
		const term = (await getActiveAcademicTerm())!;
		const origKrs = term.krsStartDate;
		const setKrs = async (d: string | null) => {
			await db
				.update(academicTerms)
				.set({ krsStartDate: d })
				.where(eq(academicTerms.id, term.id));
			await cacheDel("cache:academic-term:active");
		};
		const st = await buatMahasiswaUji();
		const orig = {
			currentSemester: st.currentSemester,
			studentStatus: st.studentStatus,
			isArchived: st.isArchived,
			paId: st.paId,
		};
		const pa = (await db.query.users.findFirst({
			where: eq(users.role, "pa"),
		}))!;
		const akd = (await db.query.users.findFirst({
			where: eq(users.role, "akademik"),
		}))! as any;
		const sa = (await db.query.users.findFirst({
			where: eq(users.role, "superadmin"),
		}))! as any;
		const actorId = akd.id;
		await db
			.update(students)
			.set({ paId: pa.id, currentSemester: 1 })
			.where(eq(students.id, st.id));
		try {
			await setKrs(hari(30));
			await expectErr(
				S.submitStudentRequest({
					studentId: st.id,
					actorId,
					type: "cuti",
					reason: "Sakit",
				}),
				"Cuti di Semester 1",
			);
			await db
				.update(students)
				.set({ currentSemester: 3 })
				.where(eq(students.id, st.id));
			await setKrs(hari(-30));
			await expectErr(
				S.submitStudentRequest({
					studentId: st.id,
					actorId,
					type: "cuti",
					reason: "Sakit",
				}),
				"Cuti setelah masa KRS dibuka",
			);
			await setKrs(hari(30));
			const big = await S.submitStudentRequest({
				studentId: st.id,
				actorId,
				type: "cuti",
				reason: "x",
				semesters: 3,
			});
			ok(big.semesters === 2, "Permintaan cuti 3 semester dipotong ke batas 2");
			await db
				.delete(studentStatusRequests)
				.where(eq(studentStatusRequests.studentId, st.id));
			const r = await S.submitStudentRequest({
				studentId: st.id,
				actorId,
				type: "cuti",
				reason: "Merawat orang tua",
				semesters: 1,
			});
			ok(r.status === "menunggu_pa", "Ajukan cuti → menunggu pertimbangan PA");
			await expectErr(
				S.submitStudentRequest({
					studentId: st.id,
					actorId,
					type: "cuti",
					reason: "dobel",
				}),
				"Pengajuan ganda",
			);
			const r2 = await S.paReview({
				requestId: r.id,
				actor: pa as any,
				recommendation: "setuju",
				note: "Layak",
			});
			ok(
				r2.status === "menunggu_akademik",
				"PA memberi pertimbangan → menunggu Akademik",
			);
			await S.akademikDecision({
				requestId: r.id,
				actor: akd,
				decision: "approve",
				fee: 500000,
			});
			let s1 = (await db.query.students.findFirst({
				where: eq(students.id, st.id),
			}))!;
			ok(
				s1.studentStatus === "cuti",
				"Akademik setuju (biaya Rp 500.000) → status cuti",
			);
			const cutiFee = await db.query.financeCustomFields.findFirst({
				where: eq(financeCustomFields.studentId, st.id),
			});
			ok(
				cutiFee?.fieldType === "biaya_tambahan" &&
					cutiFee.nominal === 500000 &&
					cutiFee.status === false,
				"Biaya cuti otomatis jadi tagihan Biaya Tambahan di Keuangan (belum lunas)",
			);
			ok(
				getStudentLoginBlock("cuti") === null,
				"Mahasiswa cuti tetap bisa masuk (baca saja)",
			);
			await expectErr(
				S.submitStudentRequest({
					studentId: st.id,
					actorId,
					type: "cuti",
					reason: "lagi",
					semesters: 2,
				}),
				"Cuti melebihi total 2 semester",
			);
			const back = await S.submitStudentRequest({
				studentId: st.id,
				actorId,
				type: "aktif_kembali",
				reason: "Siap kuliah",
			});
			await S.akademikDecision({
				requestId: back.id,
				actor: akd,
				decision: "approve",
			});
			s1 = (await db.query.students.findFirst({
				where: eq(students.id, st.id),
			}))!;
			ok(s1.studentStatus === "aktif", "Aktif kembali disetujui → aktif");
			await expectErr(
				S.submitStudentRequest({
					studentId: st.id,
					actorId,
					type: "mengundurkan_diri",
					reason: "Bekerja",
				}),
				"Mundur tanpa persetujuan ortu",
			);
			const m = await S.submitStudentRequest({
				studentId: st.id,
				actorId,
				type: "mengundurkan_diri",
				reason: "Bekerja",
				parentConsent: "Bapak Saputra (ayah)",
			});
			await expectErr(
				S.akademikDecision({
					requestId: m.id,
					actor: akd,
					decision: "approve",
				}),
				"Mundur tanpa bebas tanggungan",
			);
			const m2 = await S.akademikDecision({
				requestId: m.id,
				actor: akd,
				decision: "approve",
				clearanceFinance: true,
				clearanceItems: true,
			});
			ok(
				m2.status === "menunggu_direksi",
				"Bebas tanggungan → diteruskan ke Direksi",
			);
			await expectErr(
				S.direksiDecision({ requestId: m.id, actor: akd, decision: "approve" }),
				"Akademik tidak bisa memutuskan bagian Direksi",
			);
			await S.direksiDecision({
				requestId: m.id,
				actor: sa,
				decision: "approve",
			});
			s1 = (await db.query.students.findFirst({
				where: eq(students.id, st.id),
			}))!;
			ok(
				s1.studentStatus === "mengundurkan_diri" &&
					!!s1.isArchived &&
					getStudentLoginBlock(s1.studentStatus)?.code === "ACCOUNT_CLOSED",
				"Direksi setuju → mengundurkan diri, diarsipkan, akun ditutup",
			);
			const listA = await S.listRequests(akd);
			ok(
				listA.some((x) => x.request.id === m.id),
				"Muncul di daftar 'perlu lapor PDDIKTI' Akademik",
			);
			await S.markPddiktiReported(m.id, akd);
			await db
				.update(students)
				.set({ studentStatus: "aktif", isArchived: false })
				.where(eq(students.id, st.id));
			await expectErr(
				S.proposeDropout({
					studentId: st.id,
					actor: akd,
					reason: "Tidak aktif",
					evidence: "Absen 2 semester",
				}),
				"Usulan DO tanpa surat peringatan",
			);
			await S.addWarning({
				actor: akd,
				studentId: st.id,
				letterNumber: "SP-01/2026",
				level: 1,
				issuedAt: hari(-30),
				reason: "Tidak isi KRS",
				considerationNote: "Masih bisa dibina",
			});
			const d = await S.proposeDropout({
				studentId: st.id,
				actor: akd,
				reason: "Tidak aktif",
				evidence: "Absen 2 semester",
			});
			ok(d.status === "menunggu_direksi", "Setelah SP → usulan DO ke Direksi");
			await S.direksiDecision({
				requestId: d.id,
				actor: sa,
				decision: "approve",
			});
			s1 = (await db.query.students.findFirst({
				where: eq(students.id, st.id),
			}))!;
			ok(
				s1.studentStatus === "dropout" &&
					getStudentLoginBlock("dropout")?.code === "ACCOUNT_CLOSED",
				"Direksi setuju DO → dropout & akun ditutup",
			);
			const wl = await S.getStatusWatchlist();
			ok(
				Array.isArray(wl.inactive) &&
					Array.isArray(wl.cutiExpired) &&
					Array.isArray(wl.overStudyLimit),
				`Daftar pantau berjalan (tidak aktif: ${wl.inactive.length}, cuti habis: ${wl.cutiExpired.length})`,
			);
		} catch (e) {
			failures.push(String(e));
		} finally {
			await db
				.delete(studentStatusRequests)
				.where(eq(studentStatusRequests.studentId, st.id));
			await db
				.delete(studentWarnings)
				.where(eq(studentWarnings.studentId, st.id));
			await db
				.delete(financeCustomFields)
				.where(eq(financeCustomFields.studentId, st.id));
			await db.update(students).set(orig).where(eq(students.id, st.id));
			await setKrs(origKrs);
			console.log("Data uji dibersihkan.");
			await hapusMahasiswaUji(st.id);
		}
		expect(failures).toEqual([]);
	}, 60000);
});
