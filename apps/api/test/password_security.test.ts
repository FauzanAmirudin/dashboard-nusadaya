import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { jwt } from "@elysiajs/jwt";
import { and, eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db, ensureDatabaseSchema } from "../src/db";
import { auditLogs, users } from "../src/db/schema";
import { createOtpSession, verifyOtpSession } from "../src/lib/otp";
import {
	hashPassword,
	needsPasswordRehash,
	validatePasswordStrength,
	verifyPassword,
} from "../src/lib/password.service";
import { redis } from "../src/lib/redis";
import { createSession, invalidateSession } from "../src/lib/session";
import { JWT_SECRET } from "../src/middleware/auth";
import { issueSessionAndToken } from "../src/modules/auth/service/auth.service";
import { GENERIC_RESET_MESSAGE } from "../src/modules/auth/service/password-reset.service";

describe("Segmen 25 Poin 2 — Enkripsi Kata Sandi, Policy & Reset Password", () => {
	let superToken = "";
	let superSessionId = "";
	let createdUserId: number | null = null;
	const createdUsername = `pwd_sec_test_${Date.now()}`;
	const createdEmail = `${createdUsername}@nusadaya.test`;
	const createdSessions: string[] = [];

	beforeAll(async () => {
		await ensureDatabaseSchema();
		const superAdmin = await db.query.users.findFirst({
			where: eq(users.role, "superadmin"),
		});
		if (!superAdmin) throw new Error("Superadmin tidak ditemukan");

		const jwtApp = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET, exp: "7d" }))
			.get("/issue", async ({ jwt }: any) =>
				issueSessionAndToken({
					user: superAdmin,
					ip: "127.0.0.1",
					userAgent: "BunTest/1.0",
					jwt,
					cookieAuth: { set: () => {} },
				}),
			);
		const res = await jwtApp.handle(new Request("http://localhost/issue"));
		const issued = (await res.json()) as any;
		superToken = issued.token;
		superSessionId = issued.user.sessionId;
		createdSessions.push(superSessionId);
	});

	afterAll(async () => {
		for (const sid of createdSessions) {
			await invalidateSession(sid).catch(() => {});
			await redis
				.del(`session:${sid}`, `session:revoked:${sid}`, `session:ended:${sid}`)
				.catch(() => {});
		}
		if (createdUserId) {
			await db
				.delete(auditLogs)
				.where(eq(auditLogs.userId, createdUserId))
				.catch(() => {});
			await db
				.delete(auditLogs)
				.where(
					and(
						eq(auditLogs.entity, "users"),
						eq(auditLogs.entityId, createdUserId),
					),
				)
				.catch(() => {});
			await db
				.delete(users)
				.where(eq(users.id, createdUserId))
				.catch(() => {});
		}
	});

	it("Argon2id hashPassword, verifyPassword, dan needsPasswordRehash bekerja akurat", async () => {
		const raw = "KampusNusadaya2026";
		const hash = await hashPassword(raw);
		expect(hash.startsWith("$argon2id$v=19$m=65536,t=2,")).toBe(true);
		expect(await verifyPassword(raw, hash)).toBe(true);
		expect(await verifyPassword("SalahBanget1", hash)).toBe(false);
		expect(needsPasswordRehash(hash)).toBe(false);
		expect(needsPasswordRehash("$argon2id$v=19$m=16384,t=1,p=1$abc$def")).toBe(
			true,
		);
		expect(needsPasswordRehash("$2b$10$legacybcryptplaceholder")).toBe(true);
	});

	it("validatePasswordStrength menolak sandi lemah & data pribadi, menerima sandi kuat", () => {
		expect(validatePasswordStrength("abc123").valid).toBe(false);
		expect(validatePasswordStrength("abcdefgh").valid).toBe(false);
		expect(validatePasswordStrength("ABCDEFGH1").valid).toBe(false);
		expect(validatePasswordStrength("password").valid).toBe(false);
		expect(
			validatePasswordStrength("BudiRaharjo123", {
				username: "budiraharjo",
				email: "budi@nusadaya.ac.id",
			}).valid,
		).toBe(false);

		const ok = validatePasswordStrength("KuatAman2026!", {
			username: "budiraharjo",
			email: "budi@nusadaya.ac.id",
		});
		expect(ok.valid).toBe(true);
	});

	it("Purpose-scoped OTP mencegah token login dipakai untuk reset password (dan sebaliknya)", async () => {
		const loginOtp = await createOtpSession({
			userId: 99101,
			username: "scope_test",
			fullName: "Scope Test",
			email: "scope_test@nusadaya.ac.id",
			purpose: "login",
		});
		expect(loginOtp.success).toBe(true);

		// Coba verifikasi token login dengan expectedPurpose password_reset -> gagal
		const wrongPurpose = await verifyOtpSession(
			loginOtp.tempToken!,
			loginOtp.otpCode!,
			undefined,
			"password_reset",
		);
		expect(wrongPurpose.valid).toBe(false);
		expect(wrongPurpose.reason).toBe("NOT_FOUND");
	});

	it("Enforce password policy di /manage-users, /auth/change-password, /auth/forgot-password, /auth/reset-password & admin reset", async () => {
		// 1. Create user dengan password lemah ditolak 400 WEAK_PASSWORD
		const weakRes = await app.handle(
			new Request("http://localhost:3001/manage-users", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${superToken}`,
				},
				body: JSON.stringify({
					username: createdUsername,
					password: "password",
					fullName: "Staf Uji Password",
					role: "pmb",
					email: createdEmail,
				}),
			}),
		);
		expect(weakRes.status).toBe(400);
		const weakJson = (await weakRes.json()) as any;
		expect(weakJson.code).toBe("WEAK_PASSWORD");

		// 2. Create user dengan password kuat berhasil + mustChangePassword: true
		const initialStrong = "NusadayaAwal2026";
		const createRes = await app.handle(
			new Request("http://localhost:3001/manage-users", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${superToken}`,
				},
				body: JSON.stringify({
					username: createdUsername,
					password: initialStrong,
					fullName: "Staf Uji Password",
					role: "pmb",
					email: createdEmail,
					mustChangePassword: true,
				}),
			}),
		);
		expect(createRes.status).toBe(200);
		const createJson = (await createRes.json()) as any;
		createdUserId = createJson.data.id;

		// Terbitkan 2 sesi untuk user uji (device 1 aktif, device 2 lain)
		const jwtIssuer = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET, exp: "7d" }))
			.get("/issue-target", async ({ jwt }: any) =>
				issueSessionAndToken({
					user: {
						id: createdUserId!,
						username: createdUsername,
						role: "pmb",
						roles: ["pmb"],
						mustChangePassword: true,
					},
					ip: "127.0.0.1",
					jwt,
					cookieAuth: { set: () => {} },
				}),
			);
		const s1 = (await (
			await jwtIssuer.handle(new Request("http://localhost/issue-target"))
		).json()) as any;
		const s2 = (await (
			await jwtIssuer.handle(new Request("http://localhost/issue-target"))
		).json()) as any;
		createdSessions.push(s1.user.sessionId, s2.user.sessionId);

		// 3. Change password menolak password sama atau konfirmasi tidak cocok
		const reuseRes = await app.handle(
			new Request("http://localhost:3001/auth/change-password", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${s1.token}`,
				},
				body: JSON.stringify({
					currentPassword: initialStrong,
					newPassword: initialStrong,
					confirmNewPassword: initialStrong,
				}),
			}),
		);
		expect(reuseRes.status).toBe(400);
		expect(((await reuseRes.json()) as any).code).toBe(
			"PASSWORD_REUSE_FORBIDDEN",
		);

		// 4. Change password sukses dengan sandi kuat baru -> s1 tetap aktif, s2 ter-revoke, mustChangePassword menjadi false
		const secondStrong = "NusadayaBaru2026!";
		const changeOkRes = await app.handle(
			new Request("http://localhost:3001/auth/change-password", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${s1.token}`,
				},
				body: JSON.stringify({
					currentPassword: initialStrong,
					newPassword: secondStrong,
					confirmNewPassword: secondStrong,
				}),
			}),
		);
		expect(changeOkRes.status).toBe(200);
		const changeOkJson = (await changeOkRes.json()) as any;
		expect(changeOkJson.revokedOthersCount).toBeGreaterThanOrEqual(1);

		const s1Touch = await app.handle(
			new Request("http://localhost:3001/auth/touch", {
				method: "POST",
				headers: { Authorization: `Bearer ${s1.token}` },
			}),
		);
		expect(s1Touch.status).toBe(200);

		const s2Touch = await app.handle(
			new Request("http://localhost:3001/auth/touch", {
				method: "POST",
				headers: { Authorization: `Bearer ${s2.token}` },
			}),
		);
		expect(s2Touch.status).toBe(401);
		expect(((await s2Touch.json()) as any).code).toBe("SESSION_REVOKED");

		const meRes = await app.handle(
			new Request("http://localhost:3001/auth/me", {
				headers: { Authorization: `Bearer ${s1.token}` },
			}),
		);
		const meJson = (await meRes.json()) as any;
		expect(meJson.user.mustChangePassword).toBe(false);
		expect(meJson.user.passwordChangedAt).toBeTruthy();

		// 5. Lupa sandi lewat tautan email (M5): respons selalu sama, token tidak dikirim di respons
		const unknownForgot = await app.handle(
			new Request("http://localhost:3001/auth/forgot-password", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					identifier: "tidakada_sama_sekali@nusadaya.test",
				}),
			}),
		);
		expect(unknownForgot.status).toBe(200);
		const unknownJson = (await unknownForgot.json()) as any;
		expect(unknownJson.message).toBe(GENERIC_RESET_MESSAGE);

		const validForgot = await app.handle(
			new Request("http://localhost:3001/auth/forgot-password", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ identifier: createdEmail }),
			}),
		);
		expect(validForgot.status).toBe(200);
		const forgotJson = (await validForgot.json()) as any;
		expect(forgotJson.message).toBe(GENERIC_RESET_MESSAGE);
		expect(forgotJson.token).toBeUndefined();

		// Token tautan ditanam langsung (email tidak dikirim di lingkungan test)
		const resetToken = "c".repeat(64);
		const resetKey = `pwreset:token:${createHash("sha256").update(resetToken).digest("hex")}`;
		await redis.set(resetKey, String(createdUserId), "EX", 120);
		const postReset = (newPassword: string) =>
			app.handle(
				new Request("http://localhost:3001/auth/reset-password", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ token: resetToken, newPassword }),
				}),
			);

		// Kebijakan sandi berlaku di alur tautan; sandi yang ditolak tidak membakar token
		const weakReset = await postReset("password123");
		expect(weakReset.status).toBe(400);
		expect(await redis.exists(resetKey)).toBe(1);

		const thirdStrong = "NusadayaReset99!";
		const resetRes = await postReset(thirdStrong);
		expect(resetRes.status).toBe(200);
		expect(await redis.exists(resetKey)).toBe(0);

		// Setelah reset-password, s1 juga langsung tercabut
		const s1AfterReset = await app.handle(
			new Request("http://localhost:3001/auth/touch", {
				method: "POST",
				headers: { Authorization: `Bearer ${s1.token}` },
			}),
		);
		expect(s1AfterReset.status).toBe(401);

		// 6. Superadmin reset-password via /manage-users/:id/reset-password
		const fourthStrong = "AdminReset2026!";
		const adminResetRes = await app.handle(
			new Request(
				`http://localhost:3001/manage-users/${createdUserId}/reset-password`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${superToken}`,
					},
					body: JSON.stringify({
						newPassword: fourthStrong,
						mustChangePassword: true,
					}),
				},
			),
		);
		expect(adminResetRes.status).toBe(200);
		const updatedRow = await db.query.users.findFirst({
			where: eq(users.id, createdUserId!),
		});
		expect(updatedRow?.mustChangePassword).toBe(true);
		expect(await verifyPassword(fourthStrong, updatedRow!.passwordHash)).toBe(
			true,
		);
	});
});
