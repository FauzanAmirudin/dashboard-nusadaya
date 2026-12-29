import { asc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import { financeBankAccounts } from "../db/schema";
import { hasRole } from "../lib/permissions";

/**
 * Master rekening tujuan tagihan DP (Panel Finance > Rekening Pembayaran).
 * Satu rekening bertanda utama; dipakai sebagai isian awal di dialog tagihan.
 * Dipisah dari finance.ts karena berkas itu sudah > 1000 baris.
 */
const accountBody = t.Object({
	bankName: t.String({ minLength: 1, maxLength: 100 }),
	accountNumber: t.String({ minLength: 1, maxLength: 64 }),
	accountHolder: t.String({ minLength: 1, maxLength: 150 }),
});

const canManage = (user: any) => hasRole(user, "finance", "superadmin");

export const financeMasterRouter = new Elysia({ prefix: "/finance/master" })
	.get("/bank-accounts", async (context) => {
		if (!canManage((context as any).user)) {
			context.set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const data = await db
			.select()
			.from(financeBankAccounts)
			.orderBy(asc(financeBankAccounts.id));
		return { success: true, data };
	})
	.post(
		"/bank-accounts",
		async (context) => {
			const { body, set } = context;
			if (!canManage((context as any).user)) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const [row] = await db.transaction(async (tx) => {
				const existing = await tx
					.select({ id: financeBankAccounts.id })
					.from(financeBankAccounts)
					.limit(1);
				// Rekening pertama otomatis menjadi utama
				return tx
					.insert(financeBankAccounts)
					.values({
						bankName: body.bankName.trim(),
						accountNumber: body.accountNumber.trim(),
						accountHolder: body.accountHolder.trim(),
						isDefault: existing.length === 0,
					})
					.returning();
			});
			return { success: true, data: row };
		},
		{ body: accountBody },
	)
	.patch(
		"/bank-accounts/:id",
		async (context) => {
			const { params, body, set } = context;
			if (!canManage((context as any).user)) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);
			const found = await db.query.financeBankAccounts.findFirst({
				where: eq(financeBankAccounts.id, id),
				columns: { id: true },
			});
			if (!found) {
				set.status = 404;
				return { success: false, message: "Rekening tidak ditemukan" };
			}
			await db.transaction(async (tx) => {
				// Urutan penting: lepas status utama lama dulu (indeks unik satu utama)
				if (body.isDefault) {
					await tx
						.update(financeBankAccounts)
						.set({ isDefault: false })
						.where(eq(financeBankAccounts.isDefault, true));
				}
				await tx
					.update(financeBankAccounts)
					.set({
						bankName: body.bankName?.trim(),
						accountNumber: body.accountNumber?.trim(),
						accountHolder: body.accountHolder?.trim(),
						isDefault: body.isDefault,
						updatedAt: new Date(),
					})
					.where(eq(financeBankAccounts.id, id));
			});
			return { success: true };
		},
		{
			body: t.Object({
				bankName: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
				accountNumber: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
				accountHolder: t.Optional(t.String({ minLength: 1, maxLength: 150 })),
				// Hanya boleh menjadikan utama; tidak ada "lepas utama" tanpa pengganti.
				isDefault: t.Optional(t.Literal(true)),
			}),
		},
	)
	.delete("/bank-accounts/:id", async (context) => {
		if (!canManage((context as any).user)) {
			context.set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		await db
			.delete(financeBankAccounts)
			.where(eq(financeBankAccounts.id, parseInt(context.params.id, 10)));
		return { success: true };
	});
