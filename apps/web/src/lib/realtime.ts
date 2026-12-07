/**
 * Satu koneksi pemberitahuan perubahan per tab (Server-Sent Events).
 * Memakai fetch, bukan EventSource, agar header Authorization bisa dikirim.
 * Pesan hanya berisi "data apa yang berubah"; layar mengambil ulang sendiri.
 */
import { API_URL, getToken } from "@/lib/eden";

export type Change = { studentId: number | null; topic: string };
type Listener = (change: Change) => void;

const listeners = new Set<Listener>();
let controller: AbortController | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let connected = false;
let hasConnected = false;
let attempt = 0;

/** Server mengirim ping tiap 10 detik; lebih lama dari ini dianggap putus */
const SILENCE_LIMIT_MS = 35_000;

export const isRealtimeConnected = () => connected;

function emit(change: Change) {
	for (const listener of listeners) listener(change);
}

function handleBlock(block: string) {
	let event = "message";
	let data = "";
	for (const line of block.split("\n")) {
		if (line.startsWith("event:")) event = line.slice(6).trim();
		else if (line.startsWith("data:")) data += line.slice(5).trim();
	}
	if (event === "ready") {
		connected = true;
		attempt = 0;
		// Perubahan selama terputus tidak dikirim ulang: minta semua layar memuat ulang
		if (hasConnected) emit({ studentId: null, topic: "reconnect" });
		hasConnected = true;
	} else if (event === "change") {
		try {
			emit(JSON.parse(data) as Change);
		} catch {
			// pesan rusak diabaikan
		}
	} else if (event === "session-ended") {
		// Request berikutnya akan menerima 401 dan mengarahkan ke halaman login
		emit({ studentId: null, topic: "session-ended" });
	}
}

async function connect() {
	if (controller || listeners.size === 0) return;
	const token = getToken();
	if (!token) return scheduleRetry();

	const current = new AbortController();
	controller = current;
	let watchdog: ReturnType<typeof setTimeout> | undefined;
	const alive = () => {
		clearTimeout(watchdog);
		watchdog = setTimeout(() => current.abort(), SILENCE_LIMIT_MS);
	};

	try {
		alive();
		const res = await fetch(`${API_URL}/realtime/events`, {
			headers: { Authorization: `Bearer ${token}` },
			cache: "no-store",
			signal: current.signal,
		});
		if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let buffer = "";
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			alive();
			buffer += decoder.decode(value, { stream: true }).replace(/\r/g, "");
			let end = buffer.indexOf("\n\n");
			while (end >= 0) {
				handleBlock(buffer.slice(0, end));
				buffer = buffer.slice(end + 2);
				end = buffer.indexOf("\n\n");
			}
		}
	} catch {
		// putus / ditolak: dicoba lagi di bawah
	} finally {
		clearTimeout(watchdog);
		if (controller === current) {
			controller = null;
			connected = false;
			scheduleRetry();
		}
	}
}

function scheduleRetry() {
	if (retryTimer || listeners.size === 0) return;
	const delay = Math.min(30_000, 1000 * 2 ** attempt);
	attempt++;
	retryTimer = setTimeout(() => {
		retryTimer = null;
		connect();
	}, delay);
}

export function subscribeChanges(listener: Listener): () => void {
	listeners.add(listener);
	connect();
	return () => {
		listeners.delete(listener);
		if (listeners.size > 0) return;
		if (retryTimer) clearTimeout(retryTimer);
		retryTimer = null;
		controller?.abort();
		controller = null;
		connected = false;
		hasConnected = false;
		attempt = 0;
	};
}
