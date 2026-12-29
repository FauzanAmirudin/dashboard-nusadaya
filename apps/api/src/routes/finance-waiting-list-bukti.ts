import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import { students } from "../db/schema";
import { getValidUserId, hasRole } from "../lib/permissions";
import { fileService } from "../modules/file/service/file.service";

/**
 * Waiting list: unggah bukti pembayaran DP (opsional) sebelum "Setujui Lunas".
 * Hanya mengembalikan URL berkas; URL disimpan lewat PATCH /finance/student/:id/registrasi.
 * Dipisah dari finance.ts karena berkas itu sudah > 1000 baris.
 */
export const financeWaitingListBuktiRouter = new Elysia({
	prefix: "/finance",
}).post(
	"/waiting-list/:studentId/bukti",
	async (context) => {
		const { params, body, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "finance")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const sId = parseInt(params.studentId, 10);
		const student = await db.query.students.findFirst({
			where: eq(students.id, sId),
			columns: { studentStatus: true },
		});
		if (!student) {
			set.status = 404;
			return { success: false, message: "Mahasiswa tidak ditemukan" };
		}
		if (student.studentStatus !== "menunggu_pembayaran") {
			set.status = 400;
			return {
				success: false,
				message: "Bukti DP hanya dapat diunggah untuk mahasiswa waiting list.",
			};
		}
		// Bukti transfer boleh PDF atau gambar; jenis & magic bytes dicek fileService.
		const ext = body.file.name.toLowerCase().split(".").pop() ?? "";
		if (!["pdf", "jpg", "jpeg", "png"].includes(ext)) {
			set.status = 400;
			return {
				success: false,
				message: "Bukti pembayaran harus berformat PDF, JPG, atau PNG.",
			};
		}
		try {
			const uploaded = await fileService.uploadFile({
				file: body.file,
				category: "finance",
				panel: "finance",
				documentKey: `bukti_dp_${sId}`,
				uploadedBy: (await getValidUserId(user)) ?? undefined,
			});
			return { success: true, data: { url: `/files/${uploaded.id}/download` } };
		} catch (err) {
			set.status = 400;
			return { success: false, message: (err as Error).message };
		}
	},
	{ body: t.Object({ file: t.File() }) },
);
