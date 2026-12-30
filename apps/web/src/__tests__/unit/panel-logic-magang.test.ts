import { describe, expect, it } from "bun:test";
import {
	calculateCrmChecklist,
	calculateFinanceChecklist,
	calculateInternshipDokumenChecklist,
	calculatePraPasporChecklist,
	canTakePraMagang,
	checkPembiasaanEligible,
	getAgencyPaymentReminders,
	getAgencyPaymentTermsSummary,
	getInternshipAccRequirements,
	getInternshipProgress,
	getMagangDashboardChecklist,
	getMagangDashboardStatus,
	getMagangPrerequisites,
	getPenempatanLabel,
	INTERNSHIP_MAIN_KEYS,
	isTaiwanDestination,
	PRA_PASPOR_ACC_KEYS,
	praMagangMaxEnd,
} from "../../utils/panel-logic";

describe("Panel Magang — Business Logic", () => {
	// ============================================================
	// PANEL: INTERNSHIP / MAGANG (Tasks 3.12 & 3.13)
	// ============================================================
	describe("Panel Internship (InternshipPanel)", () => {
		describe("Task 3.12 — Internship Pra-Paspor Checklist (16 Item)", () => {
			it("should return completedCount = 16 when all 16 items are true", () => {
				const all16Data = {
					praPasporPasFoto: true,
					praPasporKtm: true,
					praPasporKtp: true,
					praPasporKk: true,
					praPasporAktaKelahiran: true,
					praPasporSuratIzinOrtu: true,
					praPasporSl21: true,
					praPasporSkma: true,
					praPasporRekomendasiDisdik: true,
					praPasporKhs: true,
					praPasporKrs: true,
					praPasporTranskrip: true,
					praPasporIjazah: true,
					praPasporGapYear: true,
					praPasporBukuRekening: true,
					praPasporSertifikatBahasa: true,
				};
				const res = calculatePraPasporChecklist(all16Data);
				expect(res.completedCount).toBe(16);
				expect(res.totalCount).toBe(16);
			});

			it("should return completedCount = 0 when no items are true", () => {
				const res = calculatePraPasporChecklist({});
				expect(res.completedCount).toBe(0);
				expect(res.totalCount).toBe(16);
			});

			it("should return completedCount = 10 for partial 10 items", () => {
				const partialData = {
					praPasporPasFoto: true,
					praPasporKtm: true,
					praPasporKtp: true,
					praPasporKk: true,
					praPasporAktaKelahiran: true,
					praPasporSuratIzinOrtu: true,
					praPasporSl21: true,
					praPasporSkma: true,
					praPasporRekomendasiDisdik: true,
					praPasporKhs: true,
				};
				const res = calculatePraPasporChecklist(partialData);
				expect(res.completedCount).toBe(10);
			});

			it("should handle null internshipData safely without crash", () => {
				const res = calculatePraPasporChecklist(null);
				expect(res.completedCount).toBe(0);
				expect(res.totalCount).toBe(16);
			});
		});

		describe("Task 3.13 — Internship Main Flow Checklist", () => {
			it("should count passportReady when true", () => {
				const res = calculateInternshipDokumenChecklist({
					passportReady: true,
				});
				expect(res.completedCount).toBe(1);
			});

			it("should count interviewReady when true", () => {
				const res = calculateInternshipDokumenChecklist({
					interviewReady: true,
				});
				expect(res.completedCount).toBe(1);
			});

			it("should count suhanReady when true", () => {
				const res = calculateInternshipDokumenChecklist(
					{ suhanReady: true },
					"Taiwan",
				);
				expect(res.completedCount).toBe(1);
			});

			it("should count mouReady when true", () => {
				const res = calculateInternshipDokumenChecklist({ mouReady: true });
				expect(res.completedCount).toBe(1);
			});

			it("should count loaConfirmed when true", () => {
				const res = calculateInternshipDokumenChecklist({
					loaConfirmed: true,
				});
				expect(res.completedCount).toBe(1);
			});

			it("should count visaReady and ticketReady when true", () => {
				const res = calculateInternshipDokumenChecklist({
					visaReady: true,
					ticketReady: true,
				});
				expect(res.completedCount).toBe(2);
			});

			it("should return isInternshipReady = true when all main flow items are done", () => {
				const allReady = {
					passportReady: true,
					interviewReady: true,
					mouReady: true,
					loaConfirmed: true,
					contractReady: true,
					suhanReady: true,
					mcuReady: true,
					visaReady: true,
					ticketReady: true,
					asesmenReady: true,
					dokumentasiReady: true,
					agenReady: true,
					asuransiBtnBpjsReady: true,
					asuransiPenempatanReady: true,
					ahliWarisReady: true,
				};
				const res = calculateInternshipDokumenChecklist(allReady, "Taiwan");
				expect(res.isInternshipReady).toBe(true);
				expect(res.completedCount).toBe(15);

				// Non-Taiwan: Suhan tidak dihitung (14 item)
				const nonTaiwan = calculateInternshipDokumenChecklist(
					{ ...allReady, suhanReady: false },
					"Indonesia",
				);
				expect(nonTaiwan.totalCount).toBe(14);
				expect(nonTaiwan.isInternshipReady).toBe(true);
			});
		});
	});

	describe("Panel Magang — syarat ACC (cermin server)", () => {
		const allDone = (gap = false) => ({
			praPasporPasFoto: true,
			praPasporKtm: true,
			praPasporKtp: true,
			praPasporKk: true,
			praPasporAktaKelahiran: true,
			praPasporSuratIzinOrtu: true,
			praPasporSl21: true,
			praPasporLos: true,
			praPasporRekomendasiDisdik: true,
			praPasporKhs: true,
			praPasporKrs: true,
			praPasporTranskrip: true,
			praPasporIjazah: true,
			...(gap ? { praPasporGapYear: true } : {}),
			passportReady: true,
			interviewReady: true,
			moaReady: true,
			loaConfirmed: true,
			contractReady: true,
			suhanReady: true,
			mcuReady: true,
			visaReady: true,
			ticketReady: true,
			pdtReady: true,
			dokumentasiReady: true,
			agenReady: true,
			asuransiBtnBpjsReady: true,
			asuransiPenempatanReady: true,
			ahliWarisReady: true,
			logbookReady: true,
			laporanAkhirReady: true,
			videoDokumentasiReady: true,
		});

		it("counts 13 + 15 = 28 pre-departure items, keeps syaratAkhir non-blocking, and accepts LOS in place of SKMA", () => {
			const r = getInternshipAccRequirements(allDone(), false, "Taiwan");
			expect(r.praPaspor).toEqual({ done: 13, total: 13, ok: true });
			expect(r.dokumen.total).toBe(15);
			expect(r.syaratAkhir).toEqual({ done: 3, total: 3, ok: true });
			expect(r.total).toBe(28);
			expect(r.ok).toBe(true);

			const preDepartureOnly = {
				...allDone(),
				logbookReady: false,
				laporanAkhirReady: false,
				videoDokumentasiReady: false,
			};
			const rPre = getInternshipAccRequirements(
				preDepartureOnly,
				false,
				"Taiwan",
			);
			expect(rPre.syaratAkhir).toEqual({ done: 0, total: 3, ok: false });
			expect(rPre.ok).toBe(true);
		});

		it("adds Gap Year item only for gap-year students", () => {
			const r = getInternshipAccRequirements(allDone(), true, "Taiwan");
			expect(r.praPaspor.total).toBe(14);
			expect(r.ok).toBe(false);
			expect(
				getInternshipAccRequirements(allDone(true), true, "Taiwan").ok,
			).toBe(true);
		});

		it("tidak mewajibkan Suhan untuk tujuan non-Taiwan", () => {
			const data = { ...allDone(), suhanReady: false };
			expect(getInternshipAccRequirements(data, false, "Taiwan").ok).toBe(
				false,
			);
			const nonTaiwan = getInternshipAccRequirements(data, false, "Indonesia");
			expect(nonTaiwan.dokumen.total).toBe(14);
			expect(nonTaiwan.ok).toBe(true);
		});

		it("mewajibkan asuransi BTN BPJS TK, asuransi penempatan, dan ahli waris untuk ACC", () => {
			expect(
				getInternshipAccRequirements(
					{ ...allDone(), asuransiBtnBpjsReady: false },
					false,
					"Taiwan",
				).ok,
			).toBe(false);
			expect(
				getInternshipAccRequirements(
					{ ...allDone(), asuransiPenempatanReady: false },
					false,
					"Taiwan",
				).ok,
			).toBe(false);
			expect(
				getInternshipAccRequirements(
					{ ...allDone(), ahliWarisReady: false },
					false,
					"Taiwan",
				).ok,
			).toBe(false);
		});

		it("ignores languageCertReady (not an ACC requirement)", () => {
			const r = getInternshipAccRequirements({ languageCertReady: true });
			expect(r.completed).toBe(0);
			expect(r.ok).toBe(false);
		});
	});

	describe("Perbaikan uji E2E (T-02, T-04, T-11, T-16)", () => {
		it("T-16: pembiasaan 0/0 sesi atau di bawah 80% tidak boleh disetujui", () => {
			const zero = checkPembiasaanEligible([
				{ label: "Piket", total: 0, rate: 0 },
				{ label: "ODS", total: 5, rate: 100 },
			]);
			expect(zero.ok).toBe(false);
			expect(zero.blockers[0]).toContain("Piket");

			const low = checkPembiasaanEligible([
				{ label: "Piket", total: 10, rate: 70 },
			]);
			expect(low.ok).toBe(false);
			expect(low.blockers[0]).toContain("70%");

			expect(
				checkPembiasaanEligible([{ label: "ODS", total: 5, rate: 80 }]).ok,
			).toBe(true);
		});

		it("T-02: pos 'Tidak berlaku' tidak dihitung sebagai syarat ACC", () => {
			const fin = {
				metodePembayaran: "mandiri",
				registrasiStatus: true,
				mandiriSemesterStatus: true,
				mandiriInterviewStatus: true,
				mandiriKeberangkatanStatus: true,
				toeicStatus: false,
				pasporStatus: false,
			};
			const before = calculateFinanceChecklist(fin);
			expect(before.totalChecks).toBe(6);
			expect(before.isFinanceReady).toBe(false);

			const after = calculateFinanceChecklist({
				...fin,
				tidakBerlakuItems: [
					{ key: "toeic", note: "Peminatan Indonesia" },
					{ key: "paspor", note: "Tanpa paspor" },
				],
			});
			expect(after.totalChecks).toBe(4);
			expect(after.isFinanceReady).toBe(true);
			expect(after.items.find((i) => i.key === "toeic")?.notApplicable).toBe(
				true,
			);
		});

		it("T-04: label penempatan mengikuti negara tujuan", () => {
			expect(getPenempatanLabel("Taiwan")).toContain("Taiwan");
			expect(getPenempatanLabel("Malaysia")).toContain("Malaysia");
			expect(getPenempatanLabel("Indonesia")).toContain("Indonesia");
			expect(getPenempatanLabel("Timur Tengah")).toContain("Timur Tengah");
			// Tanpa negara dikenali: tidak lagi otomatis "Taiwan"
			expect(getPenempatanLabel(null)).not.toContain("Taiwan");
			expect(isTaiwanDestination("taiwan batch 1")).toBe(true);
			expect(isTaiwanDestination("Indonesia")).toBe(false);
		});

		it("Pra magang: butuh ODS >= 5, maksimal 1 bulan", () => {
			expect(canTakePraMagang(4)).toBe(false);
			expect(canTakePraMagang(5)).toBe(true);
			expect(praMagangMaxEnd("2026-12-15")).toBe("2027-01-15");
			// format timestamp dari DB (spasi) dan data tidak valid tidak boleh crash
			expect(praMagangMaxEnd("2026-10-20 00:00:00")).toBe("2026-11-20");
			expect(praMagangMaxEnd("bukan tanggal")).toBe("");
		});

		it("T-11: progres CRM satu sumber, 16 indikator (ODS 1–10)", () => {
			const r = calculateCrmChecklist({
				isMonitoringParent: true,
				odsDetails: JSON.stringify([{ isDone: true }]),
			});
			expect(r.totalChecks).toBe(16);
			expect(r.items).toHaveLength(16);
			expect(r.completedCount).toBe(2);
			expect(r.items.map((i) => i.name)).toContain("Video Konten Bulanan");
		});
	});

	describe("Prasyarat Panel Magang (cermin server)", () => {
		const accAll = {
			pmb: { isAcc: true },
			crm: { isAcc: true },
			academic: { isAcc: true },
		};

		it("lolos bila ACC PMB/CRM/Akademik + registrasi & SPP Sem 1 (mandiri) lunas", () => {
			const r = getMagangPrerequisites({
				...accAll,
				finance: {
					metodePembayaran: "mandiri",
					registrasiStatus: true,
					mandiriSemesterStatus: true,
				},
			});
			expect(r.ok).toBe(true);
			expect(r.missing).toEqual([]);
		});

		it("tidak mewajibkan termin keberangkatan / ACC Finance", () => {
			const r = getMagangPrerequisites({
				...accAll,
				finance: {
					isAcc: false,
					registrasiStatus: true,
					mandiriSemesterStatus: true,
					mandiriKeberangkatanStatus: false,
				},
			});
			expect(r.ok).toBe(true);
		});

		it("talangan 1 tahap: semester 1 tetap harus dibayar atau dialihkan", () => {
			const finance = {
				metodePembayaran: "dana_talangan",
				talanganTipe: "1_tahap",
				registrasiStatus: true,
			};
			const ok = (extra = {}) =>
				getMagangPrerequisites({
					...accAll,
					finance: { ...finance, ...extra },
				}).ok;
			expect(ok()).toBe(false);
			expect(ok({ mandiriSemesterStatus: true })).toBe(true);
			expect(ok({ t1SemesterStatus: true })).toBe(true);
		});

		it("menyebut syarat yang belum terpenuhi", () => {
			const r = getMagangPrerequisites({
				pmb: { isAcc: true },
				crm: { isAcc: false },
				academic: null,
				finance: { metodePembayaran: "dana_talangan", talanganTipe: "2_tahap" },
			});
			expect(r.ok).toBe(false);
			expect(r.missing).toEqual([
				"ACC CRM",
				"ACC Akademik",
				"Registrasi lunas",
				"Cicilan Biaya Pendidikan Semester 1 lunas",
			]);
		});
	});

	describe("Pengingat termin agensi", () => {
		it("tidak ada pengingat sebelum Suhan/Visa terbit", () => {
			expect(getAgencyPaymentReminders({})).toEqual([]);
		});
		it("DP diingatkan setelah Suhan (Taiwan), hilang setelah dibayar", () => {
			expect(
				getAgencyPaymentReminders({ suhanReady: true }, "Taiwan").map(
					(r) => r.key,
				),
			).toEqual(["dp"]);
			expect(
				getAgencyPaymentReminders(
					{ suhanReady: true, agenDpPaid: true },
					"Taiwan",
				),
			).toEqual([]);
		});

		it("non-Taiwan: DP memakai acuan kontrak magang, bukan Suhan", () => {
			expect(
				getAgencyPaymentReminders({ suhanReady: true }, "Indonesia"),
			).toEqual([]);
			expect(
				getAgencyPaymentReminders({ contractReady: true }, "Indonesia").map(
					(r) => r.key,
				),
			).toEqual(["dp"]);
		});
		it("pelunasan diingatkan setelah Visa terbit", () => {
			expect(
				getAgencyPaymentReminders(
					{ suhanReady: true, agenDpPaid: true, visaReady: true },
					"Taiwan",
				).map((r) => r.key),
			).toEqual(["pelunasan"]);
		});

		it("getAgencyPaymentTermsSummary mengembalikan ringkasan DP & Pelunasan beserta nominal dan tanggal", () => {
			const terms = getAgencyPaymentTermsSummary(
				{
					suhanReady: true,
					agenDpPaid: true,
					agenDpNominal: 5000000,
					agenDpDate: "2026-11-10T00:00:00.000Z",
					visaReady: true,
					agenPelunasanPaid: false,
					agenPelunasanNominal: 12000000,
				},
				"Taiwan",
			);
			expect(terms).toHaveLength(2);
			expect(terms[0]).toMatchObject({
				key: "dp",
				triggerLabel: "Suhan terbit",
				triggerReady: true,
				paid: true,
				isOverdue: false,
				nominal: 5000000,
			});
			expect(terms[1]).toMatchObject({
				key: "pelunasan",
				triggerLabel: "Visa terbit",
				triggerReady: true,
				paid: false,
				isOverdue: true,
				nominal: 12000000,
				paidDate: null,
			});
		});

		it("getAgencyPaymentTermsSummary memakai pemicu kontrak magang untuk non-Taiwan dan mengabaikan nominal <= 0", () => {
			const terms = getAgencyPaymentTermsSummary(
				{
					contractReady: true,
					agenDpNominal: 0,
				},
				"Jepang",
			);
			expect(terms[0]).toMatchObject({
				key: "dp",
				triggerLabel: "Kontrak magang selesai",
				triggerReady: true,
				isOverdue: true,
				nominal: null,
			});
		});
	});

	describe("Dashboard Magang — status tunggal", () => {
		it("returns BUTUH_PERHATIAN for empty internship", () => {
			expect(getMagangDashboardChecklist(null).completed).toBe(0);
			expect(getMagangDashboardStatus(null)).toBe("BUTUH_PERHATIAN");
		});

		it("status mengikuti syarat ACC, bukan ringkasan 6 tahap", () => {
			const sixStages = {
				passportReady: true,
				loaConfirmed: true,
				suhanReady: true,
				mcuReady: true,
				visaReady: true,
				pdtReady: true,
			};
			expect(getMagangDashboardChecklist(sixStages, "Taiwan").completed).toBe(
				6,
			);
			// 6 tahap lengkap belum berarti siap di-ACC (pra-paspor belum ada)
			expect(getMagangDashboardStatus(sixStages, "Taiwan")).toBe(
				"BUTUH_PERHATIAN",
			);
			const ready = Object.fromEntries(
				[
					...PRA_PASPOR_ACC_KEYS,
					...INTERNSHIP_MAIN_KEYS.filter((k) => k !== "suhanReady"),
				].map((k) => [k, true]),
			);
			expect(getMagangDashboardStatus(ready, "Malaysia")).toBe("AMAN");
			expect(getMagangDashboardStatus(ready, "Taiwan")).toBe("PROSES");
			expect(getMagangDashboardStatus(ready, "Malaysia", true)).toBe("PROSES");
		});

		it("progres daftar sama dengan syarat ACC", () => {
			// 13 pra-paspor + 15 dokumen (termasuk BTN/BPJS, asuransi penempatan, ahli waris)
			const p = getInternshipProgress({ praPasporLos: true }, false, "Taiwan");
			expect(p.total).toBe(28);
			expect(p.items.find((i) => i.name === "SKMA / LOS")?.done).toBe(true);
			expect(getInternshipProgress(null, true, "Malaysia").total).toBe(28);
		});

		it("returns ACC when isAcc regardless of checklist", () => {
			expect(getMagangDashboardStatus({ isAcc: true })).toBe("ACC");
		});
	});
});
