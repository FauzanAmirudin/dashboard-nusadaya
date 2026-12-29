import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import { pasFotoExamples } from "../db/schema";
import { PAS_FOTO_TYPES } from "../lib/pas-foto";
import { requireRoleForWrites } from "../middleware/rbac";
import { fileService } from "../modules/file/service/file.service";

const typeOf = (key: string) => PAS_FOTO_TYPES.find((p) => p.key === key);

/**
 * Master gambar contoh pas foto. Semua pengguna login boleh membaca (portal mahasiswa
 * menampilkannya); mengganti/mengembalikan hanya PMB dan superadmin.
 */
export const pasFotoContohRoutes = new Elysia({ prefix: "/pas-foto-contoh" })
	.use(requireRoleForWrites(["superadmin", "pmb"]))
	.get("/", async () => {
		const rows = await db.select().from(pasFotoExamples);
		const byKey = new Map(rows.map((r) => [r.typeKey, r]));
		return {
			success: true,
			data: PAS_FOTO_TYPES.map((p) => {
				const row = byKey.get(p.key);
				return {
					key: p.key,
					label: p.label,
					customUrl: row ? `/files/${row.fileId}/download` : null,
					updatedAt: row?.updatedAt ?? null,
				};
			}),
		};
	})
	.put(
		"/:key",
		async (context: any) => {
			const { params, body, set, user } = context;
			if (!typeOf(params.key)) {
				set.status = 404;
				return { success: false, message: "Jenis pas foto tidak dikenal" };
			}
			let uploaded: { id: string };
			try {
				uploaded = await fileService.uploadFile({
					file: body.file,
					category: "other",
					panel: "akademik",
					documentKey: params.key,
					uploadedBy: user?.id,
					visibility: "public", // contoh umum, bukan data pribadi
				});
			} catch (err) {
				set.status = 400;
				return { success: false, message: (err as Error).message };
			}
			const [old] = await db
				.select()
				.from(pasFotoExamples)
				.where(eq(pasFotoExamples.typeKey, params.key));
			await db
				.insert(pasFotoExamples)
				.values({
					typeKey: params.key,
					fileId: uploaded.id,
					updatedBy: user?.id,
				})
				.onConflictDoUpdate({
					target: pasFotoExamples.typeKey,
					set: {
						fileId: uploaded.id,
						updatedBy: user?.id,
						updatedAt: new Date(),
					},
				});
			if (old) await fileService.deleteFile(old.fileId).catch(() => {});
			return { success: true };
		},
		{
			body: t.Object({
				file: t.File({
					type: ["image/jpeg", "image/png", "image/webp"],
					maxSize: "2m",
				}),
			}),
		},
	)
	.delete("/:key", async (context: any) => {
		const { params, set } = context;
		if (!typeOf(params.key)) {
			set.status = 404;
			return { success: false, message: "Jenis pas foto tidak dikenal" };
		}
		const [old] = await db
			.delete(pasFotoExamples)
			.where(eq(pasFotoExamples.typeKey, params.key))
			.returning();
		if (old) await fileService.deleteFile(old.fileId).catch(() => {});
		return { success: true };
	});
