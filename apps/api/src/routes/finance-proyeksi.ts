import { and, eq, or } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	dpPayments,
	financeData,
	financeProjectionTargets,
	financeSemesterInstallments,
	financeSemesters,
	financeTalanganInstallments,
	students,
} from "../db/schema";
import { invalidateFinanceCache } from "../lib/finance-cache";
import { hasRole } from "../lib/permissions";

/** Sumber pendapatan di halaman proyeksi, urut seperti tampil di layar. */
const SUMBER = [
	{
		category: "pmb",
		label: "PMB (Registrasi Awal)",
		subLabel: "Biaya masuk / daftar ulang mahasiswa baru",
	},
	{
		category: "spp_taiwan",
		label: "SPP Taiwan",
		subLabel: "Biaya kuliah semester program persiapan Taiwan",
	},
	{
		category: "spp_malaysia",
		label: "SPP D3 Malaysia",
		subLabel: "Biaya kuliah semester program vokasi Malaysia",
	},
	{
		category: "spp_indonesia",
		label: "SPP D3 Indonesia",
		subLabel: "Biaya kuliah semester program vokasi Indonesia",
	},
	{
		category: "spp_timur_tengah",
		label: "SPP Timur Tengah",
		subLabel: "Biaya kuliah semester program persiapan Timur Tengah",
	},
	{
		category: "kontrak_suhan",
		label: "Kontrak / Suhan",
		subLabel: "Pembayaran saat kontrak magang atau Suhan turun",
	},
	{
		category: "visa_penempatan",
		label: "Visa / Penempatan",
		subLabel: "Pembayaran visa, penempatan, dan tiket penerbangan",
	},
] as const;

type Kategori = (typeof SUMBER)[number]["category"];

const nominalKosong = () =>
	Object.fromEntries(SUMBER.map((s) => [s.category, 0])) as Record<
		Kategori,
		number
	>;
const jumlah = (n: Record<Kategori, number>) =>
	Object.values(n).reduce((sum, x) => sum + x, 0);

/** Proyeksi target & realisasi pendapatan. Digabung ke financeRouter di finance.ts. */
export const financeProyeksiRouter = new Elysia()
	// FIN-01: Executive Financial Dashboard Proyeksi Target & Realisasi
	.get("/projections", async ({ query, set, user }: any) => {
		if (
			!hasRole(
				user,
				"finance",
				"superadmin",
				"director",
				"evaluator",
				"akademik",
				"pa",
			)
		) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const cohortParam = query.cohort || "all";
		const yearParam = Number(query.year) || new Date().getFullYear();
		const monthParam = Number(query.month) || 0;
		const startDate = query.startDate ? new Date(query.startDate) : null;
		const endDate = query.endDate ? new Date(query.endDate) : null;
		if (endDate && !query.endDate.includes("T")) {
			endDate.setHours(23, 59, 59, 999);
		}

		const cohortNum = cohortParam === "all" ? 0 : Number(cohortParam) || 0;

		// 1. Fetch Target records from finance_projection_targets
		const targetRecords = await db
			.select()
			.from(financeProjectionTargets)
			.where(
				and(
					eq(financeProjectionTargets.year, yearParam),
					eq(financeProjectionTargets.month, monthParam),
					cohortNum > 0
						? eq(financeProjectionTargets.cohort, cohortNum)
						: or(
								eq(financeProjectionTargets.cohort, 0),
								eq(financeProjectionTargets.cohort, 15),
								eq(financeProjectionTargets.cohort, 16),
							),
				),
			);

		// Target per sumber: angkatan terpilih, atau target global. Bila target global
		// belum pernah diisi, jumlahkan target per angkatan.
		const adaGlobal = targetRecords.some((r) => r.cohort === 0);
		const target = nominalKosong();
		for (const r of targetRecords) {
			if (!(r.category in target)) continue;
			if (cohortNum === 0 && adaGlobal && r.cohort !== 0) continue;
			target[r.category as Kategori] += Number(r.targetNominal) || 0;
		}

		// 2. Fetch all students with financeData
		const studentsList = await db
			.select({
				id: students.id,
				name: students.name,
				cohort: students.cohort,
				program: students.program,
				subProgram: students.subProgram,
				destinationCountry: students.destinationCountry,
				createdAt: students.createdAt,
				finance: financeData,
			})
			.from(students)
			.leftJoin(financeData, eq(students.id, financeData.studentId));

		// 3. Fetch all semester installments joined with financeSemesters
		const rawInstallments = await db
			.select({
				studentId: financeSemesters.studentId,
				nominalPaid: financeSemesterInstallments.nominalPaid,
				paymentDate: financeSemesterInstallments.paymentDate,
				createdAt: financeSemesterInstallments.createdAt,
			})
			.from(financeSemesterInstallments)
			.innerJoin(
				financeSemesters,
				eq(financeSemesterInstallments.semesterId, financeSemesters.id),
			);

		const installmentsByStudent = new Map<number, typeof rawInstallments>();
		for (const inst of rawInstallments) {
			const arr = installmentsByStudent.get(inst.studentId) || [];
			arr.push(inst);
			installmentsByStudent.set(inst.studentId, arr);
		}

		// 3b. Fetch all talangan installments (Tahap 1 & Tahap 2)
		const rawTalanganInstallments = await db
			.select({
				studentId: financeTalanganInstallments.studentId,
				nominalPaid: financeTalanganInstallments.nominalPaid,
				paymentDate: financeTalanganInstallments.paymentDate,
				createdAt: financeTalanganInstallments.createdAt,
				stage: financeTalanganInstallments.stage,
			})
			.from(financeTalanganInstallments);

		const talanganByStudent = new Map<number, typeof rawTalanganInstallments>();
		for (const inst of rawTalanganInstallments) {
			const arr = talanganByStudent.get(inst.studentId) || [];
			arr.push(inst);
			talanganByStudent.set(inst.studentId, arr);
		}

		// 3c. Pembayaran DP (bisa dicicil sebelum lunas)
		const dpByStudent = Map.groupBy(
			await db.select().from(dpPayments),
			(dp) => dp.studentId,
		);

		const isWithinDate = (d?: string | Date | null) => {
			if (!startDate || !endDate) return true;
			if (!d) return false;
			const dateObj = new Date(d);
			if (Number.isNaN(dateObj.getTime())) return false;
			return dateObj >= startDate && dateObj <= endDate;
		};

		// Available cohorts (Format Angkatan resmi: 14, 15, 16, 17, 18, dst. - bukan format tahun 4 digit)
		const cohortsSet = new Set<number>();
		studentsList.forEach((s) => {
			if (s.cohort && s.cohort > 0 && s.cohort < 100) {
				cohortsSet.add(s.cohort);
			}
		});
		// Pastikan angkatan standar institusi (14, 15, 16, 17, 18) selalu tersedia
		[14, 15, 16, 17, 18].forEach((c) => cohortsSet.add(c));
		const availableCohorts = Array.from(cohortsSet).sort((a, b) => b - a);

		const realisasi = nominalKosong();

		// Rincian per angkatan untuk grafik perbandingan
		const perAngkatan = new Map<number, Record<Kategori, number>>();

		studentsList.forEach((s) => {
			const fin = s.finance;
			const masuk = nominalKosong();
			const catat = (
				kategori: Kategori,
				nominal: number | null | undefined,
				tanggal: string | Date | null | undefined,
			) => {
				if (nominal && nominal > 0 && isWithinDate(tanggal)) {
					masuk[kategori] += nominal;
				}
			};

			const dest =
				`${s.subProgram || ""} ${s.destinationCountry || ""} ${s.program || ""}`.toLowerCase();
			const isTimurTengah =
				dest.includes("timur tengah") ||
				dest.includes("timur-tengah") ||
				dest.includes("middle east") ||
				dest.includes("arab");
			const isIndonesia =
				dest.includes("indonesia") ||
				dest.includes("reguler") ||
				!dest.includes("taiwan");
			const spp: Kategori = dest.includes("malaysia")
				? "spp_malaysia"
				: isTimurTengah
					? "spp_timur_tengah"
					: isIndonesia
						? "spp_indonesia"
						: "spp_taiwan";

			// 1. Cicilan semester yang dibayar sendiri
			const cicilanSemester = (installmentsByStudent.get(s.id) ?? []).filter(
				(i) => (i.nominalPaid || 0) > 0,
			);
			for (const i of cicilanSemester) {
				catat(spp, i.nominalPaid, i.paymentDate || i.createdAt);
			}

			const isTalangan = fin?.metodePembayaran === "dana_talangan";
			const isSatuTahap = isTalangan && fin?.talanganTipe === "1_tahap";

			// 2. Dana talangan: Tahap 1 = kontrak, Tahap 2 = penempatan. Bila biaya
			// semester 1 dialihkan ke talangan, uang pertama menutup semester itu dulu.
			const cicilanTalangan = (talanganByStudent.get(s.id) ?? [])
				.filter((i) => (i.nominalPaid || 0) > 0)
				.map((i) => ({ ...i, tanggal: i.paymentDate || i.createdAt }))
				.sort((a, b) => +new Date(a.tanggal) - +new Date(b.tanggal));
			let sisaSemester = fin?.t1SemesterStatus
				? fin.t1SemesterNominalTotal || 0
				: 0;
			const tahapSemester = isSatuTahap ? "tahap_2" : "tahap_1";
			for (const i of cicilanTalangan) {
				const nominal = i.nominalPaid || 0;
				const untukSemester =
					i.stage === tahapSemester ? Math.min(nominal, sisaSemester) : 0;
				sisaSemester -= untukSemester;
				catat(spp, untukSemester, i.tanggal);
				catat(
					i.stage === "tahap_1" ? "kontrak_suhan" : "visa_penempatan",
					nominal - untukSemester,
					i.tanggal,
				);
			}

			if (fin) {
				// 3. Registrasi awal. Cicilan DP dihitung per tanggal bayarnya; sisanya
				// (atau DP lama tanpa catatan cicilan) dihitung saat ditandai lunas.
				let dpDicicil = 0;
				for (const dp of dpByStudent.get(s.id) ?? []) {
					dpDicicil += dp.nominal;
					catat("pmb", dp.nominal, dp.paidDate);
				}
				if (fin.registrasiStatus) {
					catat(
						"pmb",
						(fin.registrasiNominal || 0) - dpDicicil,
						fin.registrasiPaidDate || fin.updatedAt || s.createdAt,
					);
				}

				// 4. Data lama tanpa rincian cicilan. Semester yang dialihkan ke
				// talangan bertanda lunas, tetapi belum tentu ada uang masuk.
				if (cicilanSemester.length === 0 && cicilanTalangan.length === 0) {
					if (fin.mandiriSemesterStatus && fin.mandiriSemesterNominal) {
						if (!(isTalangan && fin.t1SemesterStatus)) {
							catat(
								spp,
								fin.mandiriSemesterNominal,
								fin.mandiriSemesterPaidDate || fin.updatedAt,
							);
						}
					} else {
						catat(
							spp,
							fin.t1SemesterNominalDibayar,
							fin.t1SemesterPaidDate || fin.updatedAt,
						);
					}
				}

				// 5. Kontrak / Suhan yang dibayar sendiri (mandiri & talangan 1 tahap)
				if (
					(fin.metodePembayaran === "mandiri" || isSatuTahap) &&
					(fin.mandiriInterviewStatus || fin.kontrakMagangStatus)
				) {
					catat(
						"kontrak_suhan",
						fin.mandiriInterviewNominal,
						fin.mandiriInterviewPaidDate ||
							fin.kontrakMagangPaidDate ||
							fin.updatedAt,
					);
				}

				// 6. Penempatan / keberangkatan yang dibayar sendiri
				if (
					fin.metodePembayaran === "mandiri" &&
					fin.mandiriKeberangkatanStatus
				) {
					catat(
						"visa_penempatan",
						fin.mandiriKeberangkatanNominal,
						fin.mandiriKeberangkatanPaidDate || fin.updatedAt,
					);
				}
			}

			const angkatan = s.cohort
				? (perAngkatan.get(s.cohort) ?? nominalKosong())
				: null;
			if (s.cohort && angkatan) perAngkatan.set(s.cohort, angkatan);
			for (const { category } of SUMBER) {
				if (angkatan) angkatan[category] += masuk[category];
				if (cohortNum === 0 || s.cohort === cohortNum) {
					realisasi[category] += masuk[category];
				}
			}
		});

		const computePct = (real: number, target: number) => {
			if (!target || target <= 0) return 0;
			return Number(((real / target) * 100).toFixed(1));
		};

		const ringkas = (target: number, realisasi: number) => ({
			target,
			targetSemester: Math.round(target / 2),
			targetBulanan: Math.round(target / 12),
			realisasi,
			percentage: computePct(realisasi, target),
			sisa: Math.max(0, target - realisasi),
			surplus: Math.max(0, realisasi - target),
		});

		const streams = SUMBER.map((s) => ({
			...s,
			...ringkas(target[s.category], realisasi[s.category]),
		}));
		const total = ringkas(jumlah(target), jumlah(realisasi));

		const cohortBreakdown = [...perAngkatan]
			.map(([cohort, n]) => ({ cohort, ...n, total: jumlah(n) }))
			.sort((a, b) => b.cohort - a.cohort);

		return {
			success: true,
			data: {
				cohort: cohortParam,
				year: yearParam,
				academicYear: `${yearParam}/${yearParam + 1}`,
				availableCohorts,
				availableYears: [2024, 2025, 2026, 2027],
				streams,
				total,
				cohortBreakdown,
			},
		};
	})

	// Batch Update Target Proyeksi (FIN-01)
	.post(
		"/projections/batch-update",
		async ({ body, set, user }: any) => {
			if (!hasRole(user, "finance", "superadmin")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Forbidden: Hanya role finance & superadmin yang dapat mengubah target",
				};
			}

			const cohort = Number(body.cohort) || 0;
			const year = Number(body.year) || new Date().getFullYear();
			const academicYear = body.academicYear
				? String(body.academicYear)
				: `${year}/${year + 1}`;
			const targets = Array.isArray(body.targets) ? body.targets : [];

			for (const item of targets) {
				const cat = String(item.category);
				const nominal = Math.max(0, Number(item.targetNominal) || 0);
				const notes = item.notes
					? String(item.notes)
					: `Pagu Target T.A. ${academicYear}`;

				// 1. Simpan target tahunan (month: 0, periodType: 'yearly')
				await db
					.insert(financeProjectionTargets)
					.values({
						cohort,
						category: cat,
						year,
						month: 0,
						periodType: "yearly",
						targetNominal: nominal,
						notes,
						updatedBy: user.id,
						updatedAt: new Date(),
					})
					.onConflictDoUpdate({
						target: [
							financeProjectionTargets.cohort,
							financeProjectionTargets.category,
							financeProjectionTargets.year,
							financeProjectionTargets.month,
						],
						set: {
							targetNominal: nominal,
							periodType: "yearly",
							notes,
							updatedBy: user.id,
							updatedAt: new Date(),
						},
					});

				// 2. Pembagian otomatis per bulan (12 bulan per 1 tahun ajaran)
				const monthlyNominal = Math.round(nominal / 12);
				for (let m = 1; m <= 12; m++) {
					await db
						.insert(financeProjectionTargets)
						.values({
							cohort,
							category: cat,
							year,
							month: m,
							periodType: "monthly",
							targetNominal: monthlyNominal,
							notes: `Alokasi Otomatis Bulan ke-${m} (T.A. ${academicYear})`,
							updatedBy: user.id,
							updatedAt: new Date(),
						})
						.onConflictDoUpdate({
							target: [
								financeProjectionTargets.cohort,
								financeProjectionTargets.category,
								financeProjectionTargets.year,
								financeProjectionTargets.month,
							],
							set: {
								targetNominal: monthlyNominal,
								periodType: "monthly",
								notes: `Alokasi Otomatis Bulan ke-${m} (T.A. ${academicYear})`,
								updatedBy: user.id,
								updatedAt: new Date(),
							},
						});
				}
			}

			await invalidateFinanceCache();

			return {
				success: true,
				message: `Pagu target proyeksi T.A. ${academicYear} berhasil diperbarui (termasuk pembagian otomatis 12 bulan & 2 semester)`,
			};
		},
		{
			body: t.Object({
				cohort: t.Number(),
				year: t.Number(),
				month: t.Optional(t.Number()),
				academicYear: t.Optional(t.String()),
				targets: t.Array(
					t.Object({
						category: t.String(),
						targetNominal: t.Number(),
						notes: t.Optional(t.String()),
					}),
				),
			}),
		},
	);
