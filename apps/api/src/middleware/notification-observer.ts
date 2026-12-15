import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db";
import {
	attendanceRecords,
	morningAssemblyRecords,
	odsAttendanceRecords,
	students,
} from "../db/schema";
import {
	type NotifyMessage,
	notifyStudent,
	notifyStudents,
} from "../modules/notifications/notify.service";

/**
 * Notifikasi P3 untuk keputusan yang ditangani berkas route > 1000 baris
 * (routes/student/crm.ts, selfie-attendance.ts, scheduling.ts). Dibaca setelah
 * respons sukses, sehingga berkas itu tidak perlu diubah. Keputusan di modul
 * kecil (KRS, status, profil) memanggil notify.service langsung.
 */

const CRM_LINK = "/mahasiswa/panel/crm";
const CRM_REVIEW =
	/^\/students\/(\d+)\/crm\/review-(pramagang-video|monthly-video|tri-dharma)$/;
const SELFIE_VERIFY = /^\/attendance\/selfie\/\d+\/verify$/;

const CRM_TASK: Record<string, string> = {
	"pramagang-video": "Video pra-magang",
	"monthly-video": "Video konten bulanan",
	"tri-dharma": "Kegiatan Tri Dharma",
};

function crmMessage(task: string, body: any): NotifyMessage {
	const approved = body.status === "DISETUJUI" || body.action === "APPROVE";
	const label = CRM_TASK[task];
	return {
		title: approved ? `${label} disetujui CRM` : `${label} perlu revisi`,
		body: body.notes?.trim() || undefined,
		link: CRM_LINK,
	};
}

/** Pemilik catatan absen selfie (untuk kabar penolakan). */
async function selfieOwner(type: string, recordId: number) {
	const table = type === "ods" ? odsAttendanceRecords : attendanceRecords;
	const [row] = await db
		.select({ studentId: table.studentId })
		.from(table)
		.where(eq(table.id, recordId))
		.limit(1);
	return row?.studentId ?? null;
}

async function announcementAudience(targetCohort: number | null) {
	const rows = await db.query.students.findMany({
		where: and(
			eq(students.studentStatus, "aktif"),
			targetCohort ? eq(students.cohort, targetCohort) : undefined,
		),
		columns: { id: true },
	});
	return rows.map((r) => r.id);
}

export const notificationObserver = new Elysia({
	name: "notification-observer",
}).onAfterHandle({ as: "scoped" }, async (context: any) => {
	const { request, body, set } = context;
	if (request.method === "GET") return;
	const status = typeof set.status === "number" ? set.status : 200;
	const result = context.responseValue ?? context.response;
	if (status >= 400 || !result || result.success !== true) return;
	const path = new URL(request.url).pathname.replace(/\/+$/, "");

	try {
		const crm = path.match(CRM_REVIEW);
		if (crm && request.method === "POST") {
			await notifyStudent(Number(crm[1]), crmMessage(crm[2], body ?? {}));
			return;
		}

		if (SELFIE_VERIFY.test(path) && body?.action === "reject") {
			const recordId = Number(path.split("/")[3]);
			const studentId = await selfieOwner(body.attendanceType, recordId);
			if (studentId) {
				await notifyStudent(studentId, {
					title: "Absen selfie ditolak",
					body: body.rejectionReason?.trim() || undefined,
					link: "/mahasiswa/jadwal",
				});
			}
			return;
		}

		if (path === "/scheduling/announcements" && request.method === "POST") {
			const row = result.data ?? {};
			await notifyStudents(
				await announcementAudience(row.targetCohort ?? null),
				{
					title: `Pengumuman: ${row.title ?? body?.title ?? ""}`.trim(),
					link: "/mahasiswa/dashboard",
				},
			);
		}
	} catch (err) {
		console.error("[notify] pengamat gagal:", (err as Error).message);
	}
});
