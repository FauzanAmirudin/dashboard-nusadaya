"use client";

import { useEffect, useRef } from "react";
import {
	type Change,
	isRealtimeConnected,
	subscribeChanges,
} from "@/lib/realtime";

interface Options {
	/** Hanya perubahan mahasiswa ini (dan perubahan umum) */
	studentId?: number | string | null;
	/** Hanya topik tertentu, mis. ["form"] */
	topics?: string[];
	enabled?: boolean;
}

const FALLBACK_INTERVAL_MS = 30_000;

/**
 * Perubahan tingkat kelas (nilai, presensi, KRS) tanpa id mahasiswa hanya
 * diteruskan ke layar yang berlangganan topiknya secara eksplisit, agar panel
 * lain tidak memuat ulang setiap kali dosen mengisi nilai.
 */
const CLASS_WIDE_TOPICS = ["courses", "attendance", "academic"];
const DEBOUNCE_MS = 300;
const TYPING_RETRY_MS = 2_000;

/** Isian yang sedang diketik tidak boleh tertimpa data dari server */
function isTyping() {
	const el = document.activeElement;
	if (el instanceof HTMLTextAreaElement) return !el.readOnly;
	if (!(el instanceof HTMLInputElement) || el.readOnly) return false;
	return !["checkbox", "radio", "button", "submit", "file", "search"].includes(
		el.type,
	);
}

/**
 * Panggil `refresh` saat data berubah di server. Cadangan bila koneksi putus:
 * saat tab kembali difokuskan dan tiap 30 detik.
 */
export function useRealtime(refresh: () => void, options: Options = {}) {
	const { studentId, topics, enabled = true } = options;
	const callback = useRef(refresh);
	callback.current = refresh;
	const topicKey = topics?.join(",") ?? "";

	useEffect(() => {
		if (!enabled) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const fire = () => {
			if (isTyping()) timer = setTimeout(fire, TYPING_RETRY_MS);
			else callback.current();
		};
		const run = () => {
			clearTimeout(timer);
			timer = setTimeout(fire, DEBOUNCE_MS);
		};
		const onChange = (change: Change) => {
			if (change.topic !== "reconnect" && change.topic !== "session-ended") {
				if (topicKey && !topicKey.split(",").includes(change.topic)) return;
				if (
					!topicKey &&
					change.studentId === null &&
					CLASS_WIDE_TOPICS.includes(change.topic)
				) {
					return;
				}
				if (
					studentId != null &&
					change.studentId !== null &&
					change.studentId !== Number(studentId)
				) {
					return;
				}
			}
			run();
		};
		const onVisible = () => {
			if (document.visibilityState === "visible") run();
		};

		const unsubscribe = subscribeChanges(onChange);
		window.addEventListener("focus", onVisible);
		const interval = setInterval(() => {
			if (!isRealtimeConnected()) onVisible();
		}, FALLBACK_INTERVAL_MS);

		return () => {
			unsubscribe();
			window.removeEventListener("focus", onVisible);
			clearInterval(interval);
			clearTimeout(timer);
		};
	}, [studentId, topicKey, enabled]);
}
