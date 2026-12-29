import { Elysia, t } from "elysia";
import { requireRole } from "../middleware/rbac";
import {
	listNotifications,
	markNotificationsRead,
} from "../modules/notifications/notify.service";
import { deleteOwnPramagangVideo } from "../modules/student-portal/crm-own-delete.service";
import {
	getOwnAttendanceSummary,
	getStudentHome,
} from "../modules/student-portal/home.service";
import { findOwnStudent } from "../modules/student-portal/own-schedule";
import {
	getProfileParent,
	PARENT_RELATIONS,
	ParentInputError,
	saveProfileParent,
} from "../modules/student-portal/parent-sync";
import { listOwnRequests } from "../modules/student-portal/profile-requests.service";
import { getOwnWeekSchedule } from "../modules/student-portal/schedule.service";

/**
 * Jalur Panel Mahasiswa (Rombak Panel Mahasiswa): Beranda, Jadwal, Kehadiran.
 * Hanya peran `mahasiswa`; identitas diambil dari token, jadi tidak bisa
 * membuka data mahasiswa lain. Jalur lama tetap di routes/mahasiswa.ts.
 */
export const mahasiswaPortalRouter = new Elysia({ prefix: "/mahasiswa" })
	.use(requireRole(["mahasiswa"]))
	.resolve(async ({ user, set }: any) => {
		const student = user ? await findOwnStudent(user.id) : null;
		if (!student) set.status = 404;
		return { student };
	})
	.get("/beranda", async ({ student }) => {
		if (!student) {
			return { success: false, message: "Data mahasiswa tidak ditemukan" };
		}
		return { success: true, data: await getStudentHome(student) };
	})
	.get("/jadwal", async ({ student }) => {
		if (!student) {
			return { success: false, message: "Data mahasiswa tidak ditemukan" };
		}
		return { success: true, data: await getOwnWeekSchedule(student) };
	})
	.get("/kehadiran", async ({ student }) => {
		if (!student) {
			return { success: false, message: "Data mahasiswa tidak ditemukan" };
		}
		return { success: true, data: await getOwnAttendanceSummary(student.id) };
	})
	.get("/profil/pengajuan", async ({ student }) => {
		if (!student) {
			return { success: false, message: "Data mahasiswa tidak ditemukan" };
		}
		return { success: true, data: await listOwnRequests(student.id) };
	})
	// Orang tua di Profil = orang tua utama di data PMB (satu sumber)
	.get("/profil/orang-tua", async ({ student }) => {
		if (!student) {
			return { success: false, message: "Data mahasiswa tidak ditemukan" };
		}
		return { success: true, data: await getProfileParent(student.id) };
	})
	.post(
		"/profil/orang-tua",
		async ({ student, body, set }) => {
			if (!student) {
				return { success: false, message: "Data mahasiswa tidak ditemukan" };
			}
			try {
				return {
					success: true,
					data: await saveProfileParent(student.id, body),
				};
			} catch (err) {
				if (err instanceof ParentInputError) {
					set.status = 400;
					return { success: false, message: err.message };
				}
				throw err;
			}
		},
		{
			body: t.Object({
				relation: t.Optional(
					t.Union(PARENT_RELATIONS.map((r) => t.Literal(r))),
				),
				parentName: t.Optional(t.String({ maxLength: 150 })),
				parentJob: t.Optional(t.String({ maxLength: 100 })),
				parentIncome: t.Optional(t.String({ maxLength: 50 })),
				parentPhone: t.Optional(t.String({ maxLength: 20 })),
			}),
		},
	)
	// P3: notifikasi di aplikasi milik akun yang login
	.get("/notifikasi", async ({ user }: any) => ({
		success: true,
		data: await listNotifications(user.id),
	}))
	.post(
		"/notifikasi/baca",
		async ({ user, body }: any) => {
			await markNotificationsRead(user.id, body.id);
			return { success: true };
		},
		{ body: t.Object({ id: t.Optional(t.Number()) }) },
	)
	// Tarik video pra-magang selama belum disetujui CRM
	.delete(
		"/panel/crm/pramagang-video",
		async ({ user, student, set, request }: any) => {
			if (!student) {
				return { success: false, message: "Data mahasiswa tidak ditemukan" };
			}
			const result = await deleteOwnPramagangVideo(user, student.id, request);
			set.status = result.status;
			return { success: result.success, message: result.message };
		},
	);
