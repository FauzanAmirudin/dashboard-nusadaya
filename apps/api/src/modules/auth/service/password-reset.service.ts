/**
 * Lupa kata sandi lewat email (8 Des 2026).
 *
 * - Token acak 32 byte dikirim ke email; yang disimpan hanya hash SHA-256-nya.
 * - Berlaku 30 menit, sekali pakai.
 * - Respons permintaan selalu sama, ada atau tidak akunnya (anti enumerasi).
 * - Akun mahasiswa tidak dilayani (9 Des 2026): reset lewat Bagian Akademik.
 *
 * shortcut: token disimpan di Redis (tanpa tabel DB); bila Redis mati, permintaan
 * reset ditolak dengan pesan "coba lagi nanti". Upgrade ke tabel bila butuh audit token.
 */
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../../../db";
import { auditLogs, users } from "../../../db/schema";
import {
	sendPasswordChangedAlert,
	sendPasswordResetEmail,
} from "../../../lib/email";
import { normalizeEmail } from "../../../lib/normalize";
import {
	hashPassword,
	validatePasswordStrength,
	verifyPassword,
} from "../../../lib/password.service";
import { isRedisReady, redis } from "../../../lib/redis";
import { invalidateAllUserSessions } from "../../../lib/session";

export const PASSWORD_RESET_CONFIG = {
	TOKEN_TTL_SECONDS: 30 * 60,
	IP_LIMIT: 5,
	ACCOUNT_LIMIT: 3,
	WINDOW_SECONDS: 15 * 60,
	MIN_PASSWORD_LENGTH: 8,
};

export const GENERIC_RESET_MESSAGE =
	"Jika akun terdaftar dan memiliki email, tautan untuk membuat kata sandi baru sudah dikirim. Periksa kotak masuk atau folder spam.";

const INVALID_LINK_MESSAGE =
	"Tautan tidak berlaku atau sudah kedaluwarsa. Minta tautan baru.";

export class PasswordResetError extends Error {
	constructor(
		message: string,
		public status: number,
	) {
		super(message);
	}
}

const tokenKey = (hash: string) => `pwreset:token:${hash}`;
const hashToken = (token: string) =>
	createHash("sha256").update(token).digest("hex");

/** Hitung percobaan dalam jendela waktu; true bila masih di bawah batas. */
async function withinLimit(key: string, limit: number): Promise<boolean> {
	const count = await redis.incr(key);
	if (count === 1) {
		await redis.expire(key, PASSWORD_RESET_CONFIG.WINDOW_SECONDS);
	}
	return count <= limit;
}

/** Mahasiswa tidak memakai lupa kata sandi; reset lewat Bagian Akademik. */
const isStudent = (u: { role: string; roles: string[] | null }) =>
	u.role === "mahasiswa" || (u.roles ?? []).includes("mahasiswa");

function ensureRedis() {
	if (!isRedisReady()) {
		throw new PasswordResetError(
			"Layanan sedang tidak tersedia. Silakan coba lagi nanti.",
			503,
		);
	}
}

export async function requestPasswordReset({
	identifier,
	ip,
	userAgent,
}: {
	identifier: string;
	ip: string;
	userAgent?: string;
}): Promise<{ message: string }> {
	ensureRedis();
	const clean = identifier.trim().toLowerCase();
	if (!clean) {
		throw new PasswordResetError("Username atau email wajib diisi.", 400);
	}

	if (
		!(await withinLimit(`rl:pwreset:ip:${ip}`, PASSWORD_RESET_CONFIG.IP_LIMIT))
	) {
		throw new PasswordResetError(
			"Terlalu banyak permintaan. Coba lagi dalam 15 menit.",
			429,
		);
	}
	// Batas per akun: dihitung juga untuk akun yang tidak ada (respons tetap sama).
	if (
		!(await withinLimit(
			`rl:pwreset:acct:${clean}`,
			PASSWORD_RESET_CONFIG.ACCOUNT_LIMIT,
		))
	) {
		return { message: GENERIC_RESET_MESSAGE };
	}

	const asEmail = normalizeEmail(clean);
	const target =
		(await db.query.users.findFirst({ where: eq(users.username, clean) })) ??
		(asEmail
			? await db.query.users.findFirst({ where: eq(users.email, asEmail) })
			: undefined);

	if (!target?.email || isStudent(target)) {
		return { message: GENERIC_RESET_MESSAGE };
	}

	const token = randomBytes(32).toString("hex");
	await redis.set(
		tokenKey(hashToken(token)),
		String(target.id),
		"EX",
		PASSWORD_RESET_CONFIG.TOKEN_TTL_SECONDS,
	);

	const frontendUrl = (
		process.env.FRONTEND_URL || "http://localhost:3000"
	).replace(/\/$/, "");
	const resetUrl = `${frontendUrl}/reset-sandi?token=${token}`;

	await sendPasswordResetEmail({
		to: target.email,
		name: target.fullName,
		resetUrl,
		expiresInMinutes: PASSWORD_RESET_CONFIG.TOKEN_TTL_SECONDS / 60,
		requestIp: ip,
		userAgent,
	});

	try {
		await db.insert(auditLogs).values({
			userId: target.id,
			action: "auth.password_reset_requested",
			entity: "users",
			entityId: target.id,
			details: { ip, timestamp: new Date().toISOString() },
		});
	} catch (err) {
		console.error("[PasswordReset] Audit error:", err);
	}

	return { message: GENERIC_RESET_MESSAGE };
}

export async function resetPasswordWithToken({
	token,
	newPassword,
	ip,
}: {
	token: string;
	newPassword: string;
	ip: string;
}): Promise<{ message: string }> {
	ensureRedis();
	if (newPassword.length < PASSWORD_RESET_CONFIG.MIN_PASSWORD_LENGTH) {
		throw new PasswordResetError(
			`Kata sandi baru minimal ${PASSWORD_RESET_CONFIG.MIN_PASSWORD_LENGTH} karakter.`,
			400,
		);
	}

	const key = tokenKey(hashToken(token));
	const userId = Number(await redis.get(key));
	if (!userId) {
		throw new PasswordResetError(INVALID_LINK_MESSAGE, 400);
	}

	const target = await db.query.users.findFirst({
		where: eq(users.id, userId),
	});
	if (!target || isStudent(target)) {
		throw new PasswordResetError(INVALID_LINK_MESSAGE, 400);
	}

	// Kebijakan password yang sama dengan ganti sandi biasa. Dicek sebelum token
	// dihanguskan, supaya sandi yang ditolak tidak membuat tautan ikut hangus.
	const strength = validatePasswordStrength(newPassword, {
		username: target.username,
		email: target.email,
	});
	if (!strength.valid) {
		throw new PasswordResetError(
			strength.message || "Kata sandi belum memenuhi standar keamanan.",
			400,
		);
	}
	if (await verifyPassword(newPassword, target.passwordHash)) {
		throw new PasswordResetError(
			"Kata sandi baru tidak boleh sama dengan kata sandi sebelumnya.",
			400,
		);
	}

	// GETDEL: token hangus saat dipakai (sekali pakai, aman dari pemakaian ganda).
	if (Number(await redis.getdel(key)) !== userId) {
		throw new PasswordResetError(INVALID_LINK_MESSAGE, 400);
	}

	const now = new Date();
	await db
		.update(users)
		.set({
			passwordHash: await hashPassword(newPassword),
			mustChangePassword: false,
			passwordChangedAt: now,
			updatedAt: now,
		})
		.where(eq(users.id, userId));

	await invalidateAllUserSessions(userId, "password_changed");

	if (target.email) {
		sendPasswordChangedAlert({
			to: target.email,
			name: target.fullName,
			method: "forgot_password_reset",
			requestIp: ip,
		}).catch((err) => {
			console.error("[PasswordReset] Gagal kirim pemberitahuan:", err);
		});
	}

	try {
		await db.insert(auditLogs).values({
			userId,
			action: "auth.password_reset_completed",
			entity: "users",
			entityId: userId,
			details: { ip, timestamp: new Date().toISOString() },
		});
	} catch (err) {
		console.error("[PasswordReset] Audit error:", err);
	}

	return {
		message:
			"Kata sandi berhasil diganti. Silakan masuk dengan kata sandi baru.",
	};
}
