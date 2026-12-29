/**
 * Lupa kata sandi lewat email (8 Des 2026). Uji integrasi DB + Redis lokal.
 * Hash kata sandi akun uji disimpan dulu dan dipulihkan di akhir.
 */
import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../src/db";
import { users } from "../src/db/schema";
import { isRedisReady, redis } from "../src/lib/redis";
import {
	GENERIC_RESET_MESSAGE,
	PasswordResetError,
	requestPasswordReset,
	resetPasswordWithToken,
} from "../src/modules/auth/service/password-reset.service";

const IP = "203.0.113.77"; // alamat uji (TEST-NET-3)
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

describe("Lupa kata sandi", () => {
	it("respons sama, token sekali pakai, kata sandi pendek ditolak", async () => {
		// Tunggu koneksi Redis siap (offline queue dimatikan di lib/redis)
		for (let i = 0; i < 50 && !isRedisReady(); i++) await Bun.sleep(100);
		expect(isRedisReady()).toBe(true);
		const target = (await db.query.users.findFirst({
			where: eq(users.role, "pa"),
		}))!;
		expect(target?.email).toBeTruthy();
		const orig = {
			passwordHash: target.passwordHash,
			mustChangePassword: target.mustChangePassword,
			updatedAt: target.updatedAt,
		};
		const rlKeys = [
			`rl:pwreset:ip:${IP}`,
			`rl:pwreset:acct:${target.username}`,
			"rl:pwreset:acct:akun_tidak_ada_xyz",
		];
		const token = "a".repeat(64);

		try {
			// Akun ada & tidak ada → pesan sama persis
			const ada = await requestPasswordReset({
				identifier: target.username,
				ip: IP,
			});
			const tidak = await requestPasswordReset({
				identifier: "akun_tidak_ada_xyz",
				ip: IP,
			});
			expect(ada.message).toBe(GENERIC_RESET_MESSAGE);
			expect(tidak.message).toBe(GENERIC_RESET_MESSAGE);

			// Token tertanam (hash) → kata sandi pendek ditolak tanpa membakar token
			await redis.set(
				`pwreset:token:${sha(token)}`,
				String(target.id),
				"EX",
				60,
			);
			await expect(
				resetPasswordWithToken({ token, newPassword: "pendek", ip: IP }),
			).rejects.toBeInstanceOf(PasswordResetError);

			const ok = await resetPasswordWithToken({
				token,
				newPassword: "SandiBaru123",
				ip: IP,
			});
			expect(ok.message).toContain("berhasil");
			const after = await db.query.users.findFirst({
				where: eq(users.id, target.id),
			});
			expect(
				await Bun.password.verify("SandiBaru123", after!.passwordHash),
			).toBe(true);

			// Dipakai kedua kali → ditolak
			await expect(
				resetPasswordWithToken({ token, newPassword: "SandiBaru123", ip: IP }),
			).rejects.toBeInstanceOf(PasswordResetError);
		} finally {
			await db.update(users).set(orig).where(eq(users.id, target.id));
			await redis.del(...rlKeys, `pwreset:token:${sha(token)}`);
		}
	});

	it("akun mahasiswa tidak dilayani: tanpa token, tautan lama ditolak", async () => {
		for (let i = 0; i < 50 && !isRedisReady(); i++) await Bun.sleep(100);
		const student = (await db.query.users.findFirst({
			where: eq(users.role, "mahasiswa"),
		}))!;
		const orig = { email: student.email, passwordHash: student.passwordHash };
		const ip = "203.0.113.78";
		const token = "b".repeat(64);
		const tokenCount = async () => (await redis.keys("pwreset:token:*")).length;
		try {
			// Pastikan punya email agar yang diuji memang aturan mahasiswa
			await db
				.update(users)
				.set({ email: orig.email ?? "uji.mhs.reset@example.com" })
				.where(eq(users.id, student.id));
			const before = await tokenCount();
			const res = await requestPasswordReset({
				identifier: student.username,
				ip,
			});
			expect(res.message).toBe(GENERIC_RESET_MESSAGE);
			expect(await tokenCount()).toBe(before);

			// Tautan yang terlanjur ada ditolak, sandi tidak berubah
			await redis.set(
				`pwreset:token:${sha(token)}`,
				String(student.id),
				"EX",
				60,
			);
			await expect(
				resetPasswordWithToken({ token, newPassword: "SandiBaru123", ip }),
			).rejects.toBeInstanceOf(PasswordResetError);
			const after = await db.query.users.findFirst({
				where: eq(users.id, student.id),
			});
			expect(after!.passwordHash).toBe(orig.passwordHash);
		} finally {
			await db
				.update(users)
				.set({ email: orig.email })
				.where(eq(users.id, student.id));
			await redis.del(
				`rl:pwreset:ip:${ip}`,
				`rl:pwreset:acct:${student.username}`,
				`pwreset:token:${sha(token)}`,
			);
		}
	});
});
