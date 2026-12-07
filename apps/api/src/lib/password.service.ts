/**
 * Centralized Password Encryption, Rehashing & Complexity Policy Service (Segmen 25 Poin 2)
 */

export const PASSWORD_HASH_OPTIONS = {
	algorithm: "argon2id" as const,
	memoryCost: 65536, // 64 MiB
	timeCost: 2,
};

export const PASSWORD_POLICY = {
	MIN_LENGTH: 8,
	MAX_LENGTH: 128,
};

const COMMON_WEAK_PASSWORDS = new Set([
	"password",
	"password123",
	"password1",
	"12345678",
	"123456789",
	"1234567890",
	"11111111",
	"qwerty123",
	"admin123",
	"superadmin",
	"nusadaya",
	"nusadaya123",
	"letmein1",
	"welcome1",
	"abc12345",
]);

export interface PasswordValidationContext {
	username?: string | null;
	email?: string | null;
}

export interface PasswordValidationResult {
	valid: boolean;
	errors: string[];
	message?: string;
}

/**
 * Validasi kebijakan kekuatan kata sandi:
 * - Minimal 8 karakter, maksimal 128 karakter
 * - Mengandung huruf besar (A-Z), huruf kecil (a-z), dan angka (0-9)
 * - Tidak termasuk daftar kata sandi umum/lemah
 * - Tidak mengandung username atau bagian lokal email pengguna
 */
export function validatePasswordStrength(
	password: string,
	context?: PasswordValidationContext,
): PasswordValidationResult {
	const errors: string[] = [];

	if (!password || typeof password !== "string") {
		return {
			valid: false,
			errors: ["Kata sandi wajib diisi."],
			message: "Kata sandi wajib diisi.",
		};
	}

	if (password.length < PASSWORD_POLICY.MIN_LENGTH) {
		errors.push(`Minimal ${PASSWORD_POLICY.MIN_LENGTH} karakter`);
	}
	if (password.length > PASSWORD_POLICY.MAX_LENGTH) {
		errors.push(`Maksimal ${PASSWORD_POLICY.MAX_LENGTH} karakter`);
	}
	if (!/[a-z]/.test(password)) {
		errors.push("Harus mengandung minimal 1 huruf kecil (a-z)");
	}
	if (!/[A-Z]/.test(password)) {
		errors.push("Harus mengandung minimal 1 huruf besar (A-Z)");
	}
	if (!/[0-9]/.test(password)) {
		errors.push("Harus mengandung minimal 1 angka (0-9)");
	}

	const lower = password.toLowerCase().trim();
	if (COMMON_WEAK_PASSWORDS.has(lower)) {
		errors.push("Terlalu umum dan mudah ditebak");
	}

	if (context?.username && context.username.trim().length >= 3) {
		const uname = context.username.trim().toLowerCase();
		if (lower.includes(uname)) {
			errors.push("Tidak boleh mengandung username akun");
		}
	}

	if (context?.email?.includes("@")) {
		const localPart = context.email.split("@")[0]?.trim().toLowerCase();
		if (localPart && localPart.length >= 3 && lower.includes(localPart)) {
			errors.push("Tidak boleh mengandung alamat email akun");
		}
	}

	if (errors.length > 0) {
		return {
			valid: false,
			errors,
			message: `Kata sandi tidak memenuhi standar keamanan: ${errors.join("; ")}.`,
		};
	}

	return { valid: true, errors: [] };
}

/**
 * Enkripsi kata sandi dengan Argon2id parameter eksplisit
 */
export async function hashPassword(plainText: string): Promise<string> {
	return Bun.password.hash(plainText, PASSWORD_HASH_OPTIONS);
}

/**
 * Verifikasi kata sandi terhadap hash tersimpan (mendukung hash lama & Argon2id)
 */
export async function verifyPassword(
	plainText: string,
	storedHash: string,
): Promise<boolean> {
	if (!plainText || !storedHash) return false;
	try {
		return await Bun.password.verify(plainText, storedHash);
	} catch {
		return false;
	}
}

/**
 * Deteksi apakah hash lama perlu di-upgrade ke parameter Argon2id standar terbaru
 */
export function needsPasswordRehash(storedHash: string): boolean {
	if (!storedHash) return true;
	const expectedPrefix = `$argon2id$v=19$m=${PASSWORD_HASH_OPTIONS.memoryCost},t=${PASSWORD_HASH_OPTIONS.timeCost},`;
	return !storedHash.startsWith(expectedPrefix);
}
