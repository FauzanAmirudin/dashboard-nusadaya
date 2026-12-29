import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "../../db";
import { notifications, students } from "../../db/schema";

export type NotifyMessage = { title: string; body?: string; link?: string };

/**
 * Kirim notifikasi ke akun mahasiswa. Tidak pernah melempar error: kegagalan
 * notifikasi tidak boleh membatalkan keputusan yang sudah tersimpan.
 */
export async function notifyStudents(
	studentIds: number[],
	msg: NotifyMessage,
): Promise<void> {
	try {
		const ids = [...new Set(studentIds.filter(Boolean))];
		if (ids.length === 0) return;
		const rows = await db.query.students.findMany({
			where: inArray(students.id, ids),
			columns: { studentUserId: true },
		});
		const values = rows
			.filter((r) => r.studentUserId)
			.map((r) => ({
				userId: r.studentUserId as number,
				title: msg.title,
				body: msg.body ?? null,
				link: msg.link ?? null,
				// Diisi dari JS: now() Postgres = jam WIB, Drizzle membacanya sebagai UTC.
				createdAt: new Date(),
			}));
		if (values.length) await db.insert(notifications).values(values);
	} catch (err) {
		console.error(
			"[notify] gagal mengirim notifikasi:",
			(err as Error).message,
		);
	}
}

export const notifyStudent = (studentId: number, msg: NotifyMessage) =>
	notifyStudents([studentId], msg);

/** Notifikasi belum dibaca (maks. 30 terbaru). Yang sudah dibaca dihapus. */
export async function listNotifications(userId: number) {
	await db
		.delete(notifications)
		.where(
			and(eq(notifications.userId, userId), isNotNull(notifications.readAt)),
		);
	const [items, unread] = await Promise.all([
		db.query.notifications.findMany({
			where: eq(notifications.userId, userId),
			orderBy: [desc(notifications.createdAt), desc(notifications.id)],
			limit: 30,
		}),
		db.query.notifications.findMany({
			where: and(
				eq(notifications.userId, userId),
				isNull(notifications.readAt),
			),
			columns: { id: true },
		}),
	]);
	return { items, unread: unread.length };
}

/** Notifikasi yang dibaca langsung dihapus: satu, atau semua bila `id` kosong. */
export async function markNotificationsRead(userId: number, id?: number) {
	await db
		.delete(notifications)
		.where(
			and(
				eq(notifications.userId, userId),
				isNull(notifications.readAt),
				id ? eq(notifications.id, id) : undefined,
			),
		);
}
