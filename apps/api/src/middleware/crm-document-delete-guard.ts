import { Elysia } from "elysia";
import { hasRole } from "../lib/permissions";
import { deleteOwnCrmDocument } from "../modules/student-portal/crm-own-delete.service";
import { authSetup } from "./auth";

const PATH = /^\/students\/(\d+)\/crm\/documents\/(\d+)$/;

/**
 * Rute hapus dokumen CRM di routes/student/crm.ts (> 1000 baris) hanya untuk
 * staf. Penjaga ini melayani akun mahasiswa lebih dulu: laporan miliknya
 * boleh dihapus selama belum diverifikasi. Staf tetap memakai rute lama.
 */
export const crmDocumentDeleteGuard = new Elysia({
	name: "crm-document-delete-guard",
})
	.use(authSetup)
	.onBeforeHandle({ as: "scoped" }, async (context: any) => {
		if (context.request.method !== "DELETE") return;
		const path = new URL(context.request.url).pathname.replace(/\/+$/, "");
		const match = path.match(PATH);
		const { user, set } = context;
		if (!match || !user || !hasRole(user, "mahasiswa")) return;
		if (hasRole(user, "crm", "superadmin")) return;
		if (user.mustChangePassword) return; // biar requireRole yang menolak
		const result = await deleteOwnCrmDocument(
			user,
			Number(match[1]),
			Number(match[2]),
			context.request,
		);
		set.status = result.status;
		return { success: result.success, message: result.message };
	});
