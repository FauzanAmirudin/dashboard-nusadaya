import { cookie } from "@elysiajs/cookie";
import { jwt } from "@elysiajs/jwt";
import { Elysia } from "elysia";
import {
	getSessionBlockStatus,
	isRedisReady,
	rehydrateDevSession,
	validateAndTouchSession,
} from "../lib/session";

const isProduction = process.env.NODE_ENV === "production";
const INSECURE_DEFAULT_SECRETS = new Set([
	"super_secret_jwt_key_nusadaya_2026",
	"secretkey",
	"secret",
	"ganti_dengan_jwt_secret_acak_minimal_32_karakter",
	"your_secure_jwt_secret_key_minimum_32_characters",
]);

let resolvedJwtSecret = process.env.JWT_SECRET;

if (isProduction) {
	if (
		!resolvedJwtSecret ||
		INSECURE_DEFAULT_SECRETS.has(resolvedJwtSecret) ||
		resolvedJwtSecret.length < 32
	) {
		throw new Error(
			"[SECURITY CRITICAL] Server refusing to start in production: JWT_SECRET environment variable must be set to a secure random string (at least 32 characters) and cannot use default/demo keys.",
		);
	}
} else if (!resolvedJwtSecret) {
	resolvedJwtSecret = "dev_secret_key_nusadaya_local_only_not_for_prod_2026";
}

const JWT_SECRET: string = resolvedJwtSecret;

export { JWT_SECRET };

export type AuthUserPayload = {
	id: number;
	username: string;
	role: string;
	roles?: string[];
	sessionId?: string;
	scope?: "session" | "file_read";
	exp?: number;
};

/**
 * Mengecek apakah URL termasuk endpoint read-only berkas / pratinjau / download
 * yang sah menerima query ?token= atau fileToken (scope: "file_read").
 */
export function isFileReadRoute(rawUrl: string): boolean {
	try {
		const path = new URL(rawUrl, "http://localhost").pathname.toLowerCase();
		return (
			path.startsWith("/files/") ||
			path.includes("/file-view") ||
			path.includes("/download") ||
			path.includes("/preview") ||
			path.includes("/invoice") ||
			path.includes("/khs/") ||
			path.includes("/transkrip/")
		);
	} catch {
		return false;
	}
}

/**
 * Request otomatis (aliran realtime, pemuatan ulang tanpa interaksi pengguna)
 * tetap divalidasi, tetapi tidak dihitung sebagai aktivitas pengguna.
 * Header ini hanya bisa mengurangi perpanjangan sesi, tidak menambah akses.
 */
export function isBackgroundRequest(request: Request): boolean {
	if (request.headers.get("x-background") === "1") return true;
	return new URL(request.url, "http://localhost").pathname.startsWith(
		"/realtime/",
	);
}

export function buildUnauthorizedResponse(
	sessionStatus?: string,
	fallbackMessage = "Unauthorized",
) {
	switch (sessionStatus) {
		case "idle_timeout":
			return {
				success: false,
				code: "IDLE_TIMEOUT",
				message: "Sesi Anda telah berakhir karena tidak ada aktivitas.",
			};
		case "revoked":
			return {
				success: false,
				code: "SESSION_REVOKED",
				message:
					"Sesi Anda telah dihentikan oleh Administrator atau dari perangkat lain.",
			};
		case "expired":
			return {
				success: false,
				code: "SESSION_EXPIRED",
				message: "Masa berlaku sesi telah habis. Silakan login kembali.",
			};
		case "insufficient_token_scope":
			return {
				success: false,
				code: "INSUFFICIENT_TOKEN_SCOPE",
				message: "Token akses berkas tidak dapat digunakan untuk endpoint ini.",
			};
		default:
			return {
				success: false,
				code: "UNAUTHORIZED",
				message: fallbackMessage,
			};
	}
}

/**
 * Helper terpusat untuk menyelesaikan konteks autentikasi & validasi sesi di setiap request.
 * Digunakan bersama oleh root app (index.ts) dan authSetup (middleware/auth.ts).
 */
export async function resolveAuthContext({
	jwt,
	cookieAuth,
	request,
	query,
}: {
	jwt: any;
	cookieAuth: any;
	request: Request;
	query?: Record<string, unknown>;
}) {
	let token: string | null = null;
	let fromQueryString = false;

	// 1. Authorization: Bearer <token> header
	const authHeader = request.headers.get("authorization");
	if (
		authHeader?.startsWith("Bearer ") &&
		authHeader.slice(7) !== "null" &&
		authHeader.slice(7) !== "undefined" &&
		authHeader.slice(7).trim() !== ""
	) {
		token = authHeader.slice(7).trim();
	} else if (cookieAuth?.value) {
		// 2. Fallback: httpOnly cookie
		token = cookieAuth.value as string;
	} else if (request.method === "GET" && isFileReadRoute(request.url)) {
		// 3. Fallback: Query string ?token= HANYA diizinkan untuk route baca/pratinjau berkas
		let queryToken: string | null = null;
		if (query && typeof query.token === "string" && query.token.trim() !== "") {
			queryToken = query.token.trim();
		} else {
			try {
				const url = new URL(request.url);
				const qt = url.searchParams.get("token");
				if (qt && qt.trim() !== "") queryToken = qt.trim();
			} catch {
				// Abaikan URL parse error
			}
		}
		if (queryToken) {
			token = queryToken;
			fromQueryString = true;
		}
	}

	if (!token) {
		return {
			user: null as AuthUserPayload | null,
			sessionStatus: "unauthenticated" as const,
			sessionId: null as string | null,
		};
	}

	const profile = await jwt.verify(token);
	if (!profile) {
		return {
			user: null as AuthUserPayload | null,
			sessionStatus: "invalid_token" as const,
			sessionId: null as string | null,
		};
	}

	const payload = profile as AuthUserPayload;

	// Batasi token ber-scope "file_read" atau token dari query string agar tidak bisa dipakai mengakses API lain
	if (
		(payload.scope === "file_read" || fromQueryString) &&
		!(request.method === "GET" && isFileReadRoute(request.url))
	) {
		return {
			user: null as AuthUserPayload | null,
			sessionStatus: "insufficient_token_scope" as const,
			sessionId: payload.sessionId || null,
		};
	}

	// Validasi sessionId di Redis / session store
	if (payload.sessionId) {
		const sessionValidation = await validateAndTouchSession(payload.sessionId, {
			touch: !isBackgroundRequest(request),
		});
		if (!sessionValidation.valid) {
			// Rehydrate hanya di mode non-production jika Redis benar-benar offline dan sesi tidak pernah di-revoke/logout
			if (
				process.env.NODE_ENV !== "production" &&
				!isRedisReady() &&
				sessionValidation.reason === "not_found"
			) {
				const blockStatus = await getSessionBlockStatus(payload.sessionId);
				if (!blockStatus.blocked) {
					const restored = await rehydrateDevSession(
						payload.sessionId,
						{
							id: payload.id,
							username: payload.username,
							role: payload.role,
							roles: payload.roles,
						},
						{
							ip: request.headers.get("x-forwarded-for") || undefined,
							userAgent: request.headers.get("user-agent") || undefined,
						},
					);
					if (restored) {
						return {
							user: payload,
							sessionStatus: "valid" as const,
							sessionId: payload.sessionId,
						};
					}
				}
			}

			return {
				user: null as AuthUserPayload | null,
				sessionStatus: sessionValidation.reason || ("invalid_session" as const),
				sessionId: payload.sessionId,
			};
		}
	}

	return {
		user: payload,
		sessionStatus: "valid" as const,
		sessionId: payload.sessionId || null,
	};
}

// authSetup is used by middleware plugins like requireRole
export const authSetup = new Elysia({ name: "auth-base" })
	.use(
		jwt({
			name: "jwt",
			secret: JWT_SECRET,
			exp: "7d",
		}),
	)
	.use(cookie())
	.derive(async ({ jwt, cookie: { auth }, request, query }) =>
		resolveAuthContext({ jwt, cookieAuth: auth, request, query }),
	);
