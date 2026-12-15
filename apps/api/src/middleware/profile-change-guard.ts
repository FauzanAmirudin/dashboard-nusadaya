import { Elysia } from "elysia";
import { findOwnStudent } from "../modules/student-portal/own-schedule";
import { primaryParent } from "../modules/student-portal/parent-sync";
import { captureProfileChanges } from "../modules/student-portal/profile-requests.service";
import { authSetup } from "./auth";

/**
 * Keputusan P4: tanggal lahir & nama orang tua yang diubah mahasiswa lewat
 * PATCH /mahasiswa/profil tidak langsung tersimpan, tetapi dicatat sebagai
 * pengajuan untuk ACC Akademik. Dipasang sebelum mahasiswaRouter agar
 * routes/mahasiswa.ts (> 1000 baris) tidak perlu diubah.
 *
 * Data orang tua hanya disimpan di data orang tua PMB (POST
 * /mahasiswa/profil/orang-tua), jadi kolom lama students.parent_* tidak
 * ditulis lagi lewat jalur ini.
 */
export const profileChangeGuard = new Elysia({ name: "profile-change-guard" })
	.use(authSetup)
	.onBeforeHandle({ as: "scoped" }, async (context: any) => {
		if (context.request.method !== "PATCH") return;
		const path = new URL(context.request.url).pathname.replace(/\/+$/, "");
		const { user, body } = context;
		if (path !== "/mahasiswa/profil" || !user || user.mustChangePassword) {
			return;
		}
		if (!body || typeof body !== "object") return;
		delete body.parentJob;
		delete body.parentIncome;
		delete body.parentPhone;
		const student = await findOwnStudent(user.id);
		if (!student) return;
		const parent = await primaryParent(student.id);
		await captureProfileChanges(
			{ ...student, parentName: parent?.name ?? null },
			body,
		);
	});
