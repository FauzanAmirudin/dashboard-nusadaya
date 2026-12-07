import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { auditLogs, users } from "../src/db/schema";
import { redis } from "../src/lib/redis";
import {
	createSession,
	getActiveSessionCounts,
	invalidateAllUserSessions,
	invalidateSession,
	isRedisReady,
	listUserSessions,
	parseUserAgentDevice,
	rehydrateDevSession,
	validateAndTouchSession,
} from "../src/lib/session";
import { JWT_SECRET } from "../src/middleware/auth";
import { issueSessionAndToken } from "../src/modules/auth/service/auth.service";

describe("Segmen 25 Poin 1 — Keamanan Sesi Login & Manajemen Sesi Aktif", () => {
	let superAdminUser: {
		id: number;
		username: string;
		role: string;
		roles: string[];
	};
	let staffUser: {
		id: number;
		username: string;
		role: string;
		roles: string[];
	};
	const createdSessionIds: string[] = [];

	beforeAll(async () => {
		const foundSuper = await db.query.users.findFirst({
			where: eq(users.role, "superadmin"),
		});
		if (!foundSuper) {
			throw new Error("Superadmin user tidak ditemukan untuk test");
		}
		superAdminUser = {
			id: foundSuper.id,
			username: foundSuper.username,
			role: foundSuper.role,
			roles:
				foundSuper.roles && foundSuper.roles.length > 0
					? foundSuper.roles
					: [foundSuper.role],
		};

		const foundStaff = await db.query.users.findFirst({
			where: eq(users.role, "akademik"),
		});
		if (!foundStaff) {
			throw new Error("Akademik staff user tidak ditemukan untuk test");
		}
		staffUser = {
			id: foundStaff.id,
			username: foundStaff.username,
			role: foundStaff.role,
			roles:
				foundStaff.roles && foundStaff.roles.length > 0
					? foundStaff.roles
					: [foundStaff.role],
		};
	});

	afterAll(async () => {
		for (const sid of createdSessionIds) {
			await invalidateSession(sid).catch(() => {});
			if (isRedisReady()) {
				await redis
					.del(
						`session:${sid}`,
						`session:revoked:${sid}`,
						`session:ended:${sid}`,
					)
					.catch(() => {});
			}
		}
		// Bersihkan audit logs uji dari test ini
		await db
			.delete(auditLogs)
			.where(
				and(
					inArray(auditLogs.userId, [superAdminUser.id, staffUser.id]),
					inArray(auditLogs.action, [
						"auth.session_revoked",
						"auth.sessions_revoked_others",
						"auth.force_logout_by_admin",
					]),
				),
			)
			.catch(() => {});
	});

	it("parseUserAgentDevice mengenali browser dan OS dengan jelas", () => {
		const chromeWin = parseUserAgentDevice(
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
		);
		expect(chromeWin.browser).toBe("Google Chrome");
		expect(chromeWin.os).toBe("Windows 10/11");
		expect(chromeWin.deviceLabel).toBe("Google Chrome di Windows 10/11");

		const edgeMac = parseUserAgentDevice(
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Edg/130.0",
		);
		expect(edgeMac.browser).toBe("Microsoft Edge");
		expect(edgeMac.os).toBe("macOS");
	});

	it("rehydrateDevSession ditolak jika sesi sudah logout atau di-revoke", async () => {
		const sidLogout = await createSession(
			{ id: 88001, username: "test_rehydrate_1", role: "pmb" },
			{ ip: "10.10.1.1", userAgent: "Chrome/120" },
		);
		createdSessionIds.push(sidLogout);
		await invalidateSession(sidLogout, 88001, "user_logout");
		const afterLogout = await validateAndTouchSession(sidLogout);
		expect(afterLogout.valid).toBe(false);
		expect(afterLogout.reason).toBe("not_found");

		const rehydratedAfterLogout = await rehydrateDevSession(sidLogout, {
			id: 88001,
			username: "test_rehydrate_1",
			role: "pmb",
		});
		expect(rehydratedAfterLogout).toBeNull();

		const sidRevoke = await createSession(
			{ id: 88002, username: "test_rehydrate_2", role: "crm" },
			{ ip: "10.10.1.2", userAgent: "Firefox/120" },
		);
		createdSessionIds.push(sidRevoke);
		await invalidateSession(sidRevoke, 88002, "admin_force_logout");
		const afterRevoke = await validateAndTouchSession(sidRevoke);
		expect(afterRevoke.valid).toBe(false);
		expect(afterRevoke.reason).toBe("revoked");

		const rehydratedAfterRevoke = await rehydrateDevSession(sidRevoke, {
			id: 88002,
			username: "test_rehydrate_2",
			role: "crm",
		});
		expect(rehydratedAfterRevoke).toBeNull();
	});

	it("invalidateAllUserSessions mendukung excludeSessionId dan melacak jumlah sesi aktif", async () => {
		const testUid = 88003;
		const s1 = await createSession(
			{ id: testUid, username: "multi_dev", role: "finance" },
			{ ip: "10.0.0.1", userAgent: "Chrome/130 Windows NT 10.0" },
		);
		const s2 = await createSession(
			{ id: testUid, username: "multi_dev", role: "finance" },
			{ ip: "10.0.0.2", userAgent: "Firefox/130 Linux" },
		);
		const s3 = await createSession(
			{ id: testUid, username: "multi_dev", role: "finance" },
			{ ip: "10.0.0.3", userAgent: "Safari/17 iPhone" },
		);
		createdSessionIds.push(s1, s2, s3);

		const countsBefore = await getActiveSessionCounts([testUid]);
		expect(countsBefore[testUid]).toBeGreaterThanOrEqual(3);

		const listBefore = await listUserSessions(testUid, s1);
		expect(listBefore.find((s) => s.sessionId === s1)?.isCurrent).toBe(true);

		const revokedCount = await invalidateAllUserSessions(
			testUid,
			"password_changed",
			s1,
		);
		expect(revokedCount).toBeGreaterThanOrEqual(2);

		expect((await validateAndTouchSession(s1)).valid).toBe(true);
		expect((await validateAndTouchSession(s2)).valid).toBe(false);
		expect((await validateAndTouchSession(s2)).reason).toBe("revoked");
		expect((await validateAndTouchSession(s3)).valid).toBe(false);
		expect((await validateAndTouchSession(s3)).reason).toBe("revoked");
	});

	it("JWT memiliki exp valid, fileToken hanya untuk route baca file, dan endpoint /debug serta /users terproteksi", async () => {
		const jwtPlugin = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET, exp: "7d" }))
			.get("/issue-staff", async ({ jwt }: any) => {
				const issued = await issueSessionAndToken({
					user: staffUser,
					ip: "127.0.0.1",
					userAgent: "Chrome/130 Windows NT 10.0",
					jwt,
					cookieAuth: { set: () => {} },
				});
				return issued;
			})
			.get("/issue-super", async ({ jwt }: any) => {
				const issued = await issueSessionAndToken({
					user: superAdminUser,
					ip: "127.0.0.1",
					userAgent: "Edge/130 Windows NT 10.0",
					jwt,
					cookieAuth: { set: () => {} },
				});
				return issued;
			})
			.post("/decode", async ({ jwt, body }: any) => {
				return jwt.verify(body.token);
			});

		const staffRes = await jwtPlugin.handle(
			new Request("http://localhost/issue-staff"),
		);
		const staffSession = (await staffRes.json()) as any;
		createdSessionIds.push(staffSession.user.sessionId);

		const superRes = await jwtPlugin.handle(
			new Request("http://localhost/issue-super"),
		);
		const superSession = (await superRes.json()) as any;
		createdSessionIds.push(superSession.user.sessionId);

		// 1. Cek klaim exp & scope pada session JWT dan fileToken
		const decSessionRes = await jwtPlugin.handle(
			new Request("http://localhost/decode", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ token: staffSession.token }),
			}),
		);
		const decSession = (await decSessionRes.json()) as any;
		expect(typeof decSession.exp).toBe("number");
		expect(decSession.scope).toBe("session");

		const decFileRes = await jwtPlugin.handle(
			new Request("http://localhost/decode", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ token: staffSession.fileToken }),
			}),
		);
		const decFile = (await decFileRes.json()) as any;
		expect(typeof decFile.exp).toBe("number");
		expect(decFile.scope).toBe("file_read");
		expect(decFile.sessionId).toBe(staffSession.user.sessionId);

		// 2. fileToken DITOLAK pada endpoint API non-file (misal /auth/profile dan /users)
		const profileWithFileToken = await app.handle(
			new Request("http://localhost:3001/auth/profile", {
				headers: { Authorization: `Bearer ${staffSession.fileToken}` },
			}),
		);
		expect(profileWithFileToken.status).toBe(401);

		// 3. Session token di query string ?token=... DITOLAK pada endpoint non-file (/auth/profile)
		const profileWithQueryToken = await app.handle(
			new Request(
				`http://localhost:3001/auth/profile?token=${encodeURIComponent(staffSession.token)}`,
			),
		);
		expect(profileWithQueryToken.status).toBe(401);

		// 4. fileToken DITERIMA untuk melewati auth pada route /files/:id/download (mendapat 404 metadata tidak ditemukan, BUKAN 401)
		const fileRouteRes = await app.handle(
			new Request(
				`http://localhost:3001/files/01NONEXISTENTFILEID/download?token=${encodeURIComponent(staffSession.fileToken)}`,
			),
		);
		expect(fileRouteRes.status).toBe(404);

		// 5. GET /debug ditolak unauth (401), ditolak non-superadmin (403), dan superadmin tidak menerima DATABASE_URL/REDIS_URL
		const debugUnauth = await app.handle(
			new Request("http://localhost:3001/debug"),
		);
		expect(debugUnauth.status).toBe(401);

		const debugStaff = await app.handle(
			new Request("http://localhost:3001/debug", {
				headers: { Authorization: `Bearer ${staffSession.token}` },
			}),
		);
		expect(debugStaff.status).toBe(403);

		const debugSuper = await app.handle(
			new Request("http://localhost:3001/debug", {
				headers: { Authorization: `Bearer ${superSession.token}` },
			}),
		);
		expect(debugSuper.status).toBe(200);
		const debugJson = (await debugSuper.json()) as any;
		expect(debugJson.db).toBeUndefined();
		expect(debugJson.redis).toBeUndefined();
		expect(debugJson.db_status).toBe("connected");

		// 6. GET /users ditolak tanpa auth (401), diizinkan dengan auth (200)
		const usersUnauth = await app.handle(
			new Request("http://localhost:3001/users"),
		);
		expect(usersUnauth.status).toBe(401);

		const usersAuth = await app.handle(
			new Request("http://localhost:3001/users", {
				headers: { Authorization: `Bearer ${staffSession.token}` },
			}),
		);
		expect(usersAuth.status).toBe(200);

		// 7. Manajemen sesi: list, refresh file-token, dan admin force logout
		const sessionsListRes = await app.handle(
			new Request("http://localhost:3001/auth/sessions", {
				headers: { Authorization: `Bearer ${staffSession.token}` },
			}),
		);
		expect(sessionsListRes.status).toBe(200);
		const sessionsListJson = (await sessionsListRes.json()) as any;
		expect(sessionsListJson.success).toBe(true);
		expect(
			sessionsListJson.data.some(
				(s: any) =>
					s.sessionId === staffSession.user.sessionId && s.isCurrent === true,
			),
		).toBe(true);

		// Superadmin force logout staff
		const forceLogoutRes = await app.handle(
			new Request(
				`http://localhost:3001/manage-users/${staffUser.id}/sessions`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${superSession.token}` },
				},
			),
		);
		expect(forceLogoutRes.status).toBe(200);
		const forceJson = (await forceLogoutRes.json()) as any;
		expect(forceJson.success).toBe(true);
		expect(forceJson.revokedCount).toBeGreaterThanOrEqual(1);

		// Token staff yang diputuskan langsung mengembalikan 401 SESSION_REVOKED
		const kickedRes = await app.handle(
			new Request("http://localhost:3001/auth/touch", {
				method: "POST",
				headers: { Authorization: `Bearer ${staffSession.token}` },
			}),
		);
		expect(kickedRes.status).toBe(401);
		const kickedJson = (await kickedRes.json()) as any;
		expect(kickedJson.code).toBe("SESSION_REVOKED");
	});
});
