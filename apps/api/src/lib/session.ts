import { db } from "../db";
import { auditLogs } from "../db/schema";
import { isRedisReady, redis } from "./redis";

/**
 * Server-side Session Management with Idle Timeout, Per-User Index & Revocation Protection
 * Policy:
 * - Idle Timeout: 30 minutes (1800 seconds) - customizable via env SESSION_IDLE_TIMEOUT_SECONDS
 * - Max Session Duration: 7 days (604800 seconds)
 * - Activity update throttle: 10 seconds to optimize Redis write performance
 */

export const SESSION_CONFIG = {
	IDLE_TIMEOUT_SECONDS: parseInt(
		process.env.SESSION_IDLE_TIMEOUT_SECONDS || "1800",
		10,
	), // 30 mins
	MAX_SESSION_TTL_SECONDS: 7 * 86400, // 7 days
	ACTIVITY_THROTTLE_MS: 10_000, // 10 seconds
};

export type SessionInvalidationReason =
	| "user_logout"
	| "idle_timeout"
	| "session_expired"
	| "revoked"
	| "admin_force_logout"
	| "password_changed"
	| "email_changed"
	| "admin_credential_updated"
	| "user_deleted";

const REVOKED_REASONS = new Set<string>([
	"revoked",
	"admin_force_logout",
	"password_changed",
	"email_changed",
	"admin_credential_updated",
	"user_deleted",
]);

export interface UserSessionData {
	sessionId: string;
	userId: number;
	username: string;
	role: string;
	roles: string[];
	lastActivity: number; // timestamp in ms
	createdAt: number; // timestamp in ms
	ip?: string;
	userAgent?: string;
}

export interface ActiveSessionInfo {
	sessionId: string;
	userId: number;
	username: string;
	role: string;
	roles: string[];
	ip: string;
	userAgent: string;
	deviceLabel: string;
	browser: string;
	os: string;
	createdAt: string;
	lastActivity: string;
	remainingIdleSeconds: number;
	expiresAt: string;
	isCurrent: boolean;
}

const memorySessions = new Map<string, UserSessionData>();
const memoryUserSessionIndex = new Map<number, Set<string>>();
// Menyimpan sesi yang sudah berakhir/dicabut agar tidak bisa dihidupkan ulang oleh rehydrateDevSession
const memoryBlockedSessions = new Map<
	string,
	{ status: "ended" | "revoked"; reason: string; expiresAt: number }
>();

function trackMemorySession(userId: number, sessionId: string): void {
	let set = memoryUserSessionIndex.get(userId);
	if (!set) {
		set = new Set<string>();
		memoryUserSessionIndex.set(userId, set);
	}
	set.add(sessionId);
}

function untrackMemorySession(userId: number, sessionId: string): void {
	const set = memoryUserSessionIndex.get(userId);
	if (set) {
		set.delete(sessionId);
		if (set.size === 0) {
			memoryUserSessionIndex.delete(userId);
		}
	}
}

// Periodic in-memory session & revocation cleanup
setInterval(() => {
	const now = Date.now();
	const idleTimeoutMs = SESSION_CONFIG.IDLE_TIMEOUT_SECONDS * 1000;
	for (const [sessionId, session] of memorySessions.entries()) {
		if (
			now - session.lastActivity > idleTimeoutMs ||
			now - session.createdAt > SESSION_CONFIG.MAX_SESSION_TTL_SECONDS * 1000
		) {
			memorySessions.delete(sessionId);
			untrackMemorySession(session.userId, sessionId);
		}
	}
	for (const [sessionId, entry] of memoryBlockedSessions.entries()) {
		if (entry.expiresAt <= now) {
			memoryBlockedSessions.delete(sessionId);
		}
	}
}, 60000);

/**
 * Parse User-Agent menjadi label browser & OS yang ramah-baca
 */
export function parseUserAgentDevice(userAgent?: string): {
	browser: string;
	os: string;
	deviceLabel: string;
} {
	const ua = (userAgent || "").trim();
	if (!ua) {
		return {
			browser: "Browser Tidak Diketahui",
			os: "Perangkat Tidak Diketahui",
			deviceLabel: "Perangkat Tidak Diketahui",
		};
	}

	let browser = "Browser Lainnya";
	if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
	else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
	else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua))
		browser = "Google Chrome";
	else if (/Firefox\//i.test(ua)) browser = "Mozilla Firefox";
	else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
	else if (/curl|Bun|node|Postman|Insomnia/i.test(ua)) browser = "API Client";

	let os = "OS Tidak Diketahui";
	if (/Windows NT 10\.0/i.test(ua)) os = "Windows 10/11";
	else if (/Windows/i.test(ua)) os = "Windows";
	else if (/Android/i.test(ua)) os = "Android";
	else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS / iPadOS";
	else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
	else if (/Linux/i.test(ua)) os = "Linux";

	return {
		browser,
		os,
		deviceLabel: `${browser} di ${os}`,
	};
}

/**
 * Cek apakah sessionId sudah pernah dicabut (revoked) atau diakhiri (logout/expired)
 */
export async function getSessionBlockStatus(sessionId: string): Promise<{
	blocked: boolean;
	status?: "ended" | "revoked";
	reason?: string;
}> {
	if (!sessionId) return { blocked: false };

	if (isRedisReady()) {
		try {
			const revokedReason = await redis.get(`session:revoked:${sessionId}`);
			if (revokedReason) {
				return { blocked: true, status: "revoked", reason: revokedReason };
			}
			const endedReason = await redis.get(`session:ended:${sessionId}`);
			if (endedReason) {
				return { blocked: true, status: "ended", reason: endedReason };
			}
		} catch (err) {
			console.warn("[Session] Redis error checking block status:", err);
		}
	}

	const memEntry = memoryBlockedSessions.get(sessionId);
	if (memEntry && memEntry.expiresAt > Date.now()) {
		return {
			blocked: true,
			status: memEntry.status,
			reason: memEntry.reason,
		};
	}

	return { blocked: false };
}

async function markSessionBlocked(
	sessionId: string,
	reason: string,
): Promise<void> {
	const isRevoked = REVOKED_REASONS.has(reason);
	const status: "ended" | "revoked" = isRevoked ? "revoked" : "ended";
	const ttl = SESSION_CONFIG.MAX_SESSION_TTL_SECONDS;

	memoryBlockedSessions.set(sessionId, {
		status,
		reason,
		expiresAt: Date.now() + ttl * 1000,
	});

	if (isRedisReady()) {
		const prefix = isRevoked ? "session:revoked:" : "session:ended:";
		try {
			await redis.set(`${prefix}${sessionId}`, reason, "EX", ttl);
		} catch (err) {
			console.warn("[Session] Redis error marking session blocked:", err);
		}
	}
}

/**
 * Create a new server-side session in Redis and index under user_sessions:{userId}
 */
export async function createSession(
	user: {
		id: number;
		username: string;
		role: string;
		roles?: string[];
	},
	metadata?: { ip?: string; userAgent?: string },
): Promise<string> {
	const sessionId = crypto.randomUUID();
	const now = Date.now();
	const userRoles =
		user.roles && Array.isArray(user.roles) && user.roles.length > 0
			? user.roles
			: [user.role];

	const sessionData: UserSessionData = {
		sessionId,
		userId: user.id,
		username: user.username,
		role: user.role,
		roles: userRoles,
		lastActivity: now,
		createdAt: now,
		ip: metadata?.ip,
		userAgent: metadata?.userAgent,
	};

	const key = `session:${sessionId}`;
	const userIndexKey = `user_sessions:${user.id}`;

	// 1. Redis
	if (isRedisReady()) {
		try {
			await redis.set(
				key,
				JSON.stringify(sessionData),
				"EX",
				SESSION_CONFIG.MAX_SESSION_TTL_SECONDS,
			);
			await redis.sadd(userIndexKey, sessionId);
			await redis.expire(userIndexKey, SESSION_CONFIG.MAX_SESSION_TTL_SECONDS);
			return sessionId;
		} catch (err) {
			console.warn("[Session] Redis error in createSession:", err);
		}
	}

	// 2. In-Memory fallback
	memorySessions.set(sessionId, sessionData);
	trackMemorySession(user.id, sessionId);
	return sessionId;
}

/**
 * Re-hydrate session in development mode ONLY if Redis is offline and session was NOT revoked/logged out
 */
export async function rehydrateDevSession(
	sessionId: string,
	user: { id: number; username: string; role: string; roles?: string[] },
	metadata?: { ip?: string; userAgent?: string },
): Promise<UserSessionData | null> {
	const blockStatus = await getSessionBlockStatus(sessionId);
	if (blockStatus.blocked) {
		return null;
	}

	const now = Date.now();
	const sessionData: UserSessionData = {
		sessionId,
		userId: user.id,
		username: user.username,
		role: user.role,
		roles: user.roles && user.roles.length > 0 ? user.roles : [user.role],
		lastActivity: now,
		createdAt: now,
		ip: metadata?.ip,
		userAgent: metadata?.userAgent,
	};
	memorySessions.set(sessionId, sessionData);
	trackMemorySession(user.id, sessionId);
	return sessionData;
}

export { isRedisReady } from "./redis";

/**
 * Validate session status, check revocation/idle timeout/expiry, and update lastActivity (throttled)
 */
export async function validateAndTouchSession(
	sessionId: string,
	// touch=false: request latar belakang (realtime/polling) tidak memperpanjang sesi
	{ touch = true }: { touch?: boolean } = {},
): Promise<{
	valid: boolean;
	reason?: "not_found" | "idle_timeout" | "expired" | "revoked";
	session?: UserSessionData;
	remainingSeconds?: number;
}> {
	if (!sessionId) {
		return { valid: false, reason: "not_found" };
	}

	// 0. Cek revocation marker terlebih dahulu
	const blockStatus = await getSessionBlockStatus(sessionId);
	if (blockStatus.blocked && blockStatus.status === "revoked") {
		return { valid: false, reason: "revoked" };
	}

	const key = `session:${sessionId}`;
	const now = Date.now();
	const idleTimeoutMs = SESSION_CONFIG.IDLE_TIMEOUT_SECONDS * 1000;
	let session: UserSessionData | null = null;
	let redisChecked = false;

	// 1. Redis
	if (isRedisReady()) {
		try {
			const raw = await redis.get(key);
			redisChecked = true;
			if (raw) {
				session = JSON.parse(raw) as UserSessionData;
			}
		} catch (err) {
			console.warn("[Session] Redis error in validateAndTouchSession:", err);
		}
	}

	// 2. In-Memory fallback only if Redis is offline / errored
	if (!session && !redisChecked) {
		session = memorySessions.get(sessionId) || null;
	}

	if (!session) {
		if (blockStatus.blocked && blockStatus.reason === "idle_timeout") {
			return { valid: false, reason: "idle_timeout" };
		}
		if (blockStatus.blocked && blockStatus.reason === "session_expired") {
			return { valid: false, reason: "expired" };
		}
		return { valid: false, reason: "not_found" };
	}

	// Check absolute expiration (7 days)
	if (now - session.createdAt > SESSION_CONFIG.MAX_SESSION_TTL_SECONDS * 1000) {
		await invalidateSession(sessionId, session.userId, "session_expired");
		return { valid: false, reason: "expired" };
	}

	// Check idle timeout (30 minutes of no activity)
	const idleDurationMs = now - session.lastActivity;
	if (idleDurationMs > idleTimeoutMs) {
		await invalidateSession(sessionId, session.userId, "idle_timeout");

		// Record idle timeout in audit logs asynchronously (skip in test environment)
		if (process.env.NODE_ENV !== "test") {
			try {
				await db.insert(auditLogs).values({
					userId: session.userId,
					action: "auth.idle_timeout",
					entity: "auth",
					entityId: session.userId,
					details: {
						sessionId,
						username: session.username,
						idleMinutes: Math.round(idleDurationMs / 60000),
						lastActivity: new Date(session.lastActivity).toISOString(),
						expiredAt: new Date(now).toISOString(),
					},
				});
			} catch (dbErr) {
				console.error(
					"[Session] Error recording idle timeout audit log:",
					dbErr,
				);
			}
		}

		return { valid: false, reason: "idle_timeout" };
	}

	// Session is valid. Update lastActivity if throttled interval elapsed (>10s)
	if (touch && idleDurationMs > SESSION_CONFIG.ACTIVITY_THROTTLE_MS) {
		session.lastActivity = now;

		if (isRedisReady()) {
			try {
				const currentTtl = await redis.ttl(key);
				const ttlToUse =
					currentTtl > 0 ? currentTtl : SESSION_CONFIG.MAX_SESSION_TTL_SECONDS;
				await redis.set(key, JSON.stringify(session), "EX", ttlToUse);
			} catch (err) {
				console.warn("[Session] Redis error updating lastActivity:", err);
			}
		}
		memorySessions.set(sessionId, session);
	}

	const remainingSeconds = Math.max(
		0,
		Math.ceil((idleTimeoutMs - (now - session.lastActivity)) / 1000),
	);

	return {
		valid: true,
		session,
		remainingSeconds,
	};
}

/**
 * Invalidate a single session on manual logout, idle timeout, or revocation
 */
export async function invalidateSession(
	sessionId: string,
	userId?: number,
	reason: SessionInvalidationReason = "user_logout",
): Promise<void> {
	if (!sessionId) return;

	const key = `session:${sessionId}`;
	let resolvedUserId = userId;

	if (isRedisReady()) {
		try {
			if (!resolvedUserId) {
				const raw = await redis.get(key);
				if (raw) {
					const parsed = JSON.parse(raw) as UserSessionData;
					resolvedUserId = parsed.userId;
				}
			}
			await redis.del(key);
			if (resolvedUserId) {
				await redis.srem(`user_sessions:${resolvedUserId}`, sessionId);
			}
		} catch (err) {
			console.warn("[Session] Redis error in invalidateSession:", err);
		}
	}

	const memSession = memorySessions.get(sessionId);
	if (memSession) {
		resolvedUserId = resolvedUserId ?? memSession.userId;
		memorySessions.delete(sessionId);
	}
	if (resolvedUserId) {
		untrackMemorySession(resolvedUserId, sessionId);
	}

	await markSessionBlocked(sessionId, reason);

	if (
		resolvedUserId &&
		reason === "user_logout" &&
		process.env.NODE_ENV !== "test"
	) {
		try {
			await db.insert(auditLogs).values({
				userId: resolvedUserId,
				action: "auth.logout",
				entity: "auth",
				entityId: resolvedUserId,
				details: {
					sessionId,
					reason,
					timestamp: new Date().toISOString(),
				},
			});
		} catch (dbErr) {
			console.error("[Session] Error recording logout audit log:", dbErr);
		}
	}
}

async function scanAllSessionKeys(): Promise<string[]> {
	if (!isRedisReady()) return [];
	return new Promise((resolve) => {
		const found: string[] = [];
		const stream = redis.scanStream({
			match: "session:*",
			count: 100,
		});
		stream.on("data", (keys: string[]) => {
			for (const k of keys) {
				if (
					!k.startsWith("session:revoked:") &&
					!k.startsWith("session:ended:")
				) {
					found.push(k);
				}
			}
		});
		stream.on("end", () => resolve(found));
		stream.on("error", () => resolve(found));
	});
}

/**
 * List all active sessions belonging to a specific user
 */
export async function listUserSessions(
	userId: number,
	currentSessionId?: string | null,
): Promise<ActiveSessionInfo[]> {
	if (!userId) return [];

	const now = Date.now();
	const idleTimeoutMs = SESSION_CONFIG.IDLE_TIMEOUT_SECONDS * 1000;
	const maxTtlMs = SESSION_CONFIG.MAX_SESSION_TTL_SECONDS * 1000;
	const collected = new Map<string, UserSessionData>();

	if (isRedisReady()) {
		try {
			const userIndexKey = `user_sessions:${userId}`;
			const indexedIds = await redis.smembers(userIndexKey);
			const staleIds: string[] = [];

			for (const sid of indexedIds) {
				const raw = await redis.get(`session:${sid}`);
				if (!raw) {
					staleIds.push(sid);
					continue;
				}
				try {
					const parsed = JSON.parse(raw) as UserSessionData;
					if (parsed.userId === userId) {
						collected.set(sid, parsed);
					} else {
						staleIds.push(sid);
					}
				} catch {
					staleIds.push(sid);
				}
			}

			if (staleIds.length > 0) {
				await redis.srem(userIndexKey, ...staleIds);
			}

			// Fallback scan untuk sesi lama yang tercipta sebelum indeks user_sessions
			if (collected.size === 0) {
				const allKeys = await scanAllSessionKeys();
				for (const k of allKeys) {
					const raw = await redis.get(k);
					if (!raw) continue;
					try {
						const parsed = JSON.parse(raw) as UserSessionData;
						if (parsed.userId === userId) {
							collected.set(parsed.sessionId, parsed);
							await redis.sadd(userIndexKey, parsed.sessionId);
							await redis.expire(
								userIndexKey,
								SESSION_CONFIG.MAX_SESSION_TTL_SECONDS,
							);
						}
					} catch {}
				}
			}
		} catch (err) {
			console.warn("[Session] Redis error in listUserSessions:", err);
		}
	} else {
		for (const sData of memorySessions.values()) {
			if (sData.userId === userId) {
				collected.set(sData.sessionId, sData);
			}
		}
	}

	const results: ActiveSessionInfo[] = [];
	for (const s of collected.values()) {
		const idleElapsed = now - s.lastActivity;
		const totalElapsed = now - s.createdAt;
		if (idleElapsed > idleTimeoutMs || totalElapsed > maxTtlMs) {
			await invalidateSession(
				s.sessionId,
				userId,
				totalElapsed > maxTtlMs ? "session_expired" : "idle_timeout",
			);
			continue;
		}
		const blockStatus = await getSessionBlockStatus(s.sessionId);
		if (blockStatus.blocked) continue;

		const parsedDevice = parseUserAgentDevice(s.userAgent);
		results.push({
			sessionId: s.sessionId,
			userId: s.userId,
			username: s.username,
			role: s.role,
			roles: s.roles || [s.role],
			ip: s.ip || "127.0.0.1",
			userAgent: s.userAgent || "",
			deviceLabel: parsedDevice.deviceLabel,
			browser: parsedDevice.browser,
			os: parsedDevice.os,
			createdAt: new Date(s.createdAt).toISOString(),
			lastActivity: new Date(s.lastActivity).toISOString(),
			remainingIdleSeconds: Math.max(
				0,
				Math.ceil((idleTimeoutMs - idleElapsed) / 1000),
			),
			expiresAt: new Date(s.createdAt + maxTtlMs).toISOString(),
			isCurrent: Boolean(currentSessionId && s.sessionId === currentSessionId),
		});
	}

	// Urutkan sesi saat ini paling atas, lalu aktivitas terbaru
	results.sort((a, b) => {
		if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
		return (
			new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime()
		);
	});

	return results;
}

/**
 * Hitung jumlah sesi aktif per userId secara efisien (untuk tabel manajemen user)
 */
export async function getActiveSessionCounts(
	userIds: number[],
): Promise<Record<number, number>> {
	const counts: Record<number, number> = {};
	for (const uid of userIds) counts[uid] = 0;
	if (userIds.length === 0) return counts;

	if (isRedisReady()) {
		try {
			await Promise.all(
				userIds.map(async (uid) => {
					const userIndexKey = `user_sessions:${uid}`;
					const sids = await redis.smembers(userIndexKey);
					if (sids.length === 0) return;

					let active = 0;
					const stale: string[] = [];
					const now = Date.now();
					const idleTimeoutMs = SESSION_CONFIG.IDLE_TIMEOUT_SECONDS * 1000;

					for (const sid of sids) {
						const raw = await redis.get(`session:${sid}`);
						if (!raw) {
							stale.push(sid);
							continue;
						}
						try {
							const parsed = JSON.parse(raw) as UserSessionData;
							if (now - parsed.lastActivity <= idleTimeoutMs) {
								active++;
							} else {
								stale.push(sid);
							}
						} catch {
							stale.push(sid);
						}
					}

					if (stale.length > 0) {
						await redis.srem(userIndexKey, ...stale);
					}
					counts[uid] = active;
				}),
			);
			return counts;
		} catch (err) {
			console.warn("[Session] Redis error in getActiveSessionCounts:", err);
		}
	}

	const now = Date.now();
	const idleTimeoutMs = SESSION_CONFIG.IDLE_TIMEOUT_SECONDS * 1000;
	const targetSet = new Set(userIds);
	for (const s of memorySessions.values()) {
		if (targetSet.has(s.userId) && now - s.lastActivity <= idleTimeoutMs) {
			counts[s.userId] = (counts[s.userId] || 0) + 1;
		}
	}
	return counts;
}

/**
 * Invalidate all sessions of a specific user deterministically (with optional excludeSessionId)
 */
export async function invalidateAllUserSessions(
	userId: number,
	reason: SessionInvalidationReason = "revoked",
	excludeSessionId?: string | null,
): Promise<number> {
	if (!userId) return 0;

	let revokedCount = 0;
	const targetIds = new Set<string>();

	for (const [sId, sData] of memorySessions.entries()) {
		if (sData.userId === userId && sId !== excludeSessionId) {
			targetIds.add(sId);
		}
	}

	if (isRedisReady()) {
		try {
			const userIndexKey = `user_sessions:${userId}`;
			const indexedIds = await redis.smembers(userIndexKey);
			for (const sid of indexedIds) {
				if (sid !== excludeSessionId) {
					targetIds.add(sid);
				}
			}

			// Pastikan sesi lama yang tidak terindeks juga ikut tercabut
			const allKeys = await scanAllSessionKeys();
			for (const k of allKeys) {
				const raw = await redis.get(k);
				if (!raw) continue;
				try {
					const parsed = JSON.parse(raw) as UserSessionData;
					if (
						parsed.userId === userId &&
						parsed.sessionId !== excludeSessionId
					) {
						targetIds.add(parsed.sessionId);
					}
				} catch {}
			}
		} catch (err) {
			console.warn("[Session] Error collecting user sessions in Redis:", err);
		}
	}

	for (const sid of targetIds) {
		await invalidateSession(sid, userId, reason);
		revokedCount++;
	}

	return revokedCount;
}
