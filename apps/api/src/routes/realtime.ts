import { eq } from "drizzle-orm";
import { Elysia, sse } from "elysia";
import { db } from "../db";
import { students } from "../db/schema";
import { getUserRoles } from "../lib/permissions";
import {
	type Change,
	changeBus,
	ensureRealtimeSubscriber,
} from "../lib/realtime";
import { validateAndTouchSession } from "../lib/session";
import { buildUnauthorizedResponse } from "../middleware/auth";

const PING_INTERVAL_MS = Number(process.env.REALTIME_PING_MS) || 10_000;

async function* eventStream(options: {
	signal: AbortSignal;
	sessionId: string | null;
	/** null = staf (semua perubahan), angka = hanya data mahasiswa tersebut */
	onlyStudentId: number | null;
}) {
	const queue: (Change | "ping" | "close")[] = [];
	let wake: (() => void) | null = null;
	const push = (item: Change | "ping" | "close") => {
		queue.push(item);
		wake?.();
	};
	const onChange = (change: Change) => {
		if (
			options.onlyStudentId !== null &&
			change.studentId !== options.onlyStudentId
		) {
			return;
		}
		push(change);
	};
	const onAbort = () => push("close");

	changeBus.on("change", onChange);
	options.signal.addEventListener("abort", onAbort);
	const timer = setInterval(() => push("ping"), PING_INTERVAL_MS);

	try {
		yield sse({ event: "ready", data: "1" });
		while (!options.signal.aborted) {
			if (queue.length === 0) {
				await new Promise<void>((resolve) => {
					wake = resolve;
				});
				wake = null;
			}
			const item = queue.shift();
			if (item === undefined) continue;
			if (item === "close") return;
			if (item === "ping") {
				// Cek sesi tanpa memperpanjangnya; tutup bila dicabut / habis
				if (options.sessionId) {
					const check = await validateAndTouchSession(options.sessionId, {
						touch: false,
					});
					if (!check.valid) {
						yield sse({ event: "session-ended", data: check.reason ?? "" });
						return;
					}
				}
				yield sse({ event: "ping", data: "1" });
				continue;
			}
			yield sse({ event: "change", data: JSON.stringify(item) });
		}
	} finally {
		clearInterval(timer);
		changeBus.off("change", onChange);
		options.signal.removeEventListener("abort", onAbort);
	}
}

export const realtimeRoutes = new Elysia({ prefix: "/realtime" }).get(
	"/events",
	async (context: any) => {
		const { user, sessionId, sessionStatus, set, request } = context;
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}

		let onlyStudentId: number | null = null;
		if (!getUserRoles(user).some((role) => role !== "mahasiswa")) {
			const own = await db.query.students.findFirst({
				where: eq(students.studentUserId, user.id),
				columns: { id: true },
			});
			onlyStudentId = own?.id ?? -1;
		}

		ensureRealtimeSubscriber();
		set.headers["cache-control"] = "no-cache, no-transform";
		// Minta nginx tidak menahan (buffer) aliran data
		set.headers["x-accel-buffering"] = "no";

		return eventStream({
			signal: request.signal,
			sessionId: sessionId ?? null,
			onlyStudentId,
		});
	},
);
