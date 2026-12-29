import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { financeData, pmbData, students } from "../../db/schema";
import { hasRole } from "../../lib/permissions";
import { invalidateFinanceCaches } from "./finance";
import { invalidatePmbCache } from "./pmb";

/**
 * Rumah Juang: pilihan ikut/tidak ada di form PMB. CRM hanya mengatur
 * penempatan (tahap, tempat, catatan pantau); Finance memutuskan lanjut atau
 * berhenti di akhir tiap periode 3 bulan.
 */
export const rumahJuangRoutes = new Elysia()
	.patch(
		"/:id/rumah-juang/penempatan",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "crm")) {
				set.status = 403;
				return {
					success: false,
					message: "Penempatan Rumah Juang hanya dapat diubah oleh tim CRM.",
				};
			}
			const id = Number(params.id);
			const student = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: { studentStatus: true },
			});
			if (!student) {
				set.status = 404;
				return { success: false, message: "Mahasiswa tidak ditemukan" };
			}
			if (student.studentStatus === "menunggu_pembayaran") {
				set.status = 400;
				return {
					success: false,
					message:
						"Penempatan tersedia setelah pembayaran awal diverifikasi Finance.",
				};
			}
			const pmb = await db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, id),
				columns: { rumahJuang: true },
			});
			if (!pmb?.rumahJuang) {
				set.status = 400;
				return {
					success: false,
					message: "Mahasiswa tidak memilih Rumah Juang di form PMB.",
				};
			}
			await db
				.update(pmbData)
				.set({
					rumahJuangTahap: body.tahap,
					rumahJuangTempat: body.tempat?.trim() || null,
					rumahJuangCatatan: body.catatan?.trim() || null,
					updatedAt: new Date(),
				})
				.where(eq(pmbData.studentId, id));
			await invalidatePmbCache(id);
			return { success: true, message: "Penempatan Rumah Juang disimpan" };
		},
		{
			body: t.Object({
				tahap: t.Union([
					t.Literal("didata"),
					t.Literal("dicari"),
					t.Literal("dimasukkan"),
					t.Literal("dipantau"),
				]),
				tempat: t.Optional(t.String({ maxLength: 255 })),
				catatan: t.Optional(t.String({ maxLength: 2000 })),
			}),
		},
	)
	.post(
		"/:id/rumah-juang/keputusan",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance", "superadmin")) {
				set.status = 403;
				return {
					success: false,
					message: "Keputusan Rumah Juang hanya dapat diubah oleh Finance.",
				};
			}
			const id = Number(params.id);
			const fin = await db.query.financeData.findFirst({
				where: eq(financeData.studentId, id),
			});
			if (!fin?.rumahJuangAktif) {
				set.status = 400;
				return {
					success: false,
					message: "Fasilitas Rumah Juang tidak aktif untuk mahasiswa ini.",
				};
			}
			// shortcut: tidak mengecek 3 bulan sudah lewat; Finance memutuskan di akhir periode, upgrade bila perlu penjadwalan otomatis
			if (!fin.rumahJuangStatus) {
				set.status = 400;
				return {
					success: false,
					message: "Periode ini belum lunas, belum bisa diputuskan.",
				};
			}
			if (body.keputusan === "lanjut") {
				// Periode baru: tagihan dibuka lagi (belum lunas)
				await db
					.update(financeData)
					.set({
						rumahJuangPeriode: fin.rumahJuangPeriode + 1,
						rumahJuangStatus: false,
						rumahJuangKeputusan: null,
						updatedAt: new Date(),
					})
					.where(eq(financeData.studentId, id));
			} else {
				await db
					.update(financeData)
					.set({
						rumahJuangAktif: false,
						rumahJuangKeputusan: "berhenti",
						updatedAt: new Date(),
					})
					.where(eq(financeData.studentId, id));
			}
			await invalidateFinanceCaches(id);
			return {
				success: true,
				message:
					body.keputusan === "lanjut"
						? `Lanjut ke periode ke-${fin.rumahJuangPeriode + 1}`
						: "Mahasiswa berhenti dari Rumah Juang",
			};
		},
		{
			body: t.Object({
				keputusan: t.Union([t.Literal("lanjut"), t.Literal("berhenti")]),
			}),
		},
	);
