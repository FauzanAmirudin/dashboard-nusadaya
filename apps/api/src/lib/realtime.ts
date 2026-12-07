/**
 * Pemberitahuan perubahan data untuk layar yang sedang terbuka.
 * Hanya membawa "data apa yang berubah" (tanpa data pribadi); layar mengambil
 * ulang datanya lewat route biasa sehingga aturan akses tetap berlaku.
 * Redis pub/sub meneruskan pesan antar instance API; tanpa Redis, pesan tetap
 * sampai ke pengguna pada instance yang sama.
 */
import { EventEmitter } from "node:events";
import { isRedisReady, redis } from "./redis";

export type Change = { studentId: number | null; topic: string };

export const changeBus = new EventEmitter();
changeBus.setMaxListeners(0);

const CHANNEL = "rt:changes";
let subscriber: typeof redis | null = null;

/** Koneksi subscriber wajib terpisah dari koneksi perintah Redis. */
export function ensureRealtimeSubscriber() {
	if (subscriber) return;
	subscriber = redis.duplicate({
		enableOfflineQueue: true,
		maxRetriesPerRequest: null,
	});
	subscriber.on("error", () => {});
	subscriber.on("message", (_channel: string, raw: string) => {
		try {
			changeBus.emit("change", JSON.parse(raw) as Change);
		} catch {
			// pesan rusak diabaikan
		}
	});
	subscriber.subscribe(CHANNEL).catch(() => {});
}

export function notifyChange(topic: string, studentId: number | null = null) {
	const change: Change = {
		studentId: Number.isFinite(studentId) ? studentId : null,
		topic,
	};
	const subscriberDown = subscriber !== null && subscriber.status !== "ready";
	if (!isRedisReady() || subscriberDown) {
		changeBus.emit("change", change);
		return;
	}
	redis
		.publish(CHANNEL, JSON.stringify(change))
		.catch(() => changeBus.emit("change", change));
}

/**
 * Hook onAfterResponse untuk router di luar /students: kabari layar setelah
 * mutasi berhasil. Id mahasiswa diambil dari path bila ada, selain itu
 * perubahan dianggap tingkat kelas (studentId null).
 */
export function notifyAfterMutation(topic: string) {
	return ({
		request,
		set,
	}: {
		request: Request;
		set: { status?: unknown };
	}) => {
		if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return;
		const status = typeof set.status === "number" ? set.status : 200;
		if (status >= 400) return;
		const match = new URL(request.url, "http://localhost").pathname.match(
			/\/(?:mahasiswa|student|students)\/(\d+)(?:\/|$)/,
		);
		notifyChange(topic, match ? Number(match[1]) : null);
	};
}

/** Turunkan topik dari URL mutasi, mis. /students/12/pmb/payment-plan */
export function notifyFromStudentUrl(url: string) {
	const match = new URL(url, "http://localhost").pathname.match(
		/\/students(?:\/(\d+))?(?:\/([a-z-]+))?/,
	);
	if (!match) return;
	notifyChange(match[2] ?? "student", match[1] ? Number(match[1]) : null);
}
