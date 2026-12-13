import { edenTreaty } from "@elysiajs/eden";
import type { App } from "../../../api/src/index";

export const API_URL =
	process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:3001";

function readAuthStorage(): { token: string | null; fileToken: string | null } {
	try {
		if (typeof window === "undefined") {
			return { token: null, fileToken: null };
		}
		const raw = localStorage.getItem("auth-storage");
		if (!raw) return { token: null, fileToken: null };
		const parsed = JSON.parse(raw);
		return {
			token: parsed?.state?.token ?? null,
			fileToken: parsed?.state?.fileToken ?? null,
		};
	} catch {
		return { token: null, fileToken: null };
	}
}

// Helper to get the current auth token from Zustand persisted storage
export function getToken(): string | null {
	return readAuthStorage().token;
}

// Helper to get scoped read-only file token (falls back to session token for old persisted sessions)
export function getFileToken(): string | null {
	const { fileToken, token } = readAuthStorage();
	if (fileToken && !isJwtExpiringSoon(fileToken, 60)) {
		return fileToken;
	}
	return fileToken || token;
}

export function isJwtExpiringSoon(
	jwtToken: string | null,
	bufferSeconds = 300,
): boolean {
	if (!jwtToken) return true;
	try {
		const parts = jwtToken.split(".");
		if (parts.length < 2) return false;
		const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
		const payload = JSON.parse(atob(normalized));
		if (typeof payload?.exp !== "number") return false;
		return payload.exp <= Math.floor(Date.now() / 1000) + bufferSeconds;
	} catch {
		return false;
	}
}

let pendingFileTokenRefresh: Promise<string | null> | null = null;

/**
 * Perbarui fileToken jangka pendek dari backend ketika mendekati kedaluwarsa.
 */
export async function refreshFileTokenIfNeeded(): Promise<string | null> {
	const { token, fileToken } = readAuthStorage();
	if (!token) return null;
	if (fileToken && !isJwtExpiringSoon(fileToken, 300)) {
		return fileToken;
	}
	if (pendingFileTokenRefresh) {
		return pendingFileTokenRefresh;
	}
	pendingFileTokenRefresh = (async () => {
		try {
			const res = await fetch(`${API_URL}/auth/file-token`, {
				headers: { Authorization: `Bearer ${token}` },
				credentials: "include",
			});
			if (!res.ok) return fileToken;
			const data = (await res.json()) as any;
			if (data?.success && data?.fileToken) {
				try {
					const raw = localStorage.getItem("auth-storage");
					if (raw) {
						const parsed = JSON.parse(raw);
						if (parsed?.state) {
							parsed.state.fileToken = data.fileToken;
							localStorage.setItem("auth-storage", JSON.stringify(parsed));
						}
					}
				} catch {
					// ignore storage update errors
				}
				return data.fileToken as string;
			}
		} catch {
			// ignore network errors
		} finally {
			pendingFileTokenRefresh = null;
		}
		return fileToken;
	})();
	return pendingFileTokenRefresh;
}

/**
 * Helper to resolve uploaded file path into fully qualified URL with scoped fileToken query param.
 * Works for relative paths (e.g. /files/:id/download) and absolute URLs.
 */
export function getFileUrl(url: string | null | undefined): string {
	if (!url) return "";
	const token = getFileToken();
	let fullUrl = url;
	if (!url.startsWith("http://") && !url.startsWith("https://")) {
		const cleanPath = url.startsWith("/") ? url : `/${url}`;
		fullUrl = `${API_URL}${cleanPath}`;
	}
	// Token hanya untuk berkas di server sendiri, tidak untuk tautan luar
	const isOwnFile = fullUrl.startsWith(`${API_URL}/`);
	if (token && isOwnFile && !fullUrl.includes("token=")) {
		const separator = fullUrl.includes("?") ? "&" : "?";
		fullUrl += `${separator}token=${encodeURIComponent(token)}`;
	}
	return fullUrl;
}

const IDLE_BEFORE_BACKGROUND_MS = 60_000;

/**
 * Pembacaan otomatis saat pengguna diam tidak boleh memperpanjang sesi,
 * kalau tidak layar yang diperbarui terus membuat idle timeout tidak pernah jalan.
 */
function markBackgroundRead(headers: Headers, method?: string) {
	if (typeof window === "undefined") return;
	if (method && method.toUpperCase() !== "GET") return;
	try {
		const last = Number(localStorage.getItem("nusadaya_last_activity"));
		if (last && Date.now() - last > IDLE_BEFORE_BACKGROUND_MS) {
			headers.set("X-Background", "1");
		}
	} catch {
		// penyimpanan tidak tersedia: anggap aktif
	}
}

function cleanUrl(rawUrl: string | URL): string {
	try {
		const urlObj =
			typeof rawUrl === "string" ? new URL(rawUrl) : new URL(rawUrl.toString());
		const params = new URLSearchParams(urlObj.search);
		const keysToDelete: string[] = [];

		params.forEach((val, key) => {
			if (val === "undefined" || val === "null" || val === "") {
				keysToDelete.push(key);
			}
		});

		keysToDelete.forEach((key) => params.delete(key));
		urlObj.search = params.toString();
		return urlObj.toString();
	} catch {
		return rawUrl.toString();
	}
}

function isPublicAuthRequest(url: string): boolean {
	return (
		url.includes("/auth/login") ||
		url.includes("/auth/verify-otp") ||
		url.includes("/auth/resend-otp")
	);
}

let isRedirectingUnauthorized = false;

async function handleUnauthorizedResponse(res: Response, requestUrl: string) {
	if (typeof window === "undefined" || isPublicAuthRequest(requestUrl)) {
		return;
	}
	// Jika browser sedang di halaman login atau belum punya sesi, jangan loop redirect
	const hasStoredSession = Boolean(getToken());
	if (!hasStoredSession && window.location.pathname.includes("/login")) {
		return;
	}

	let reasonQuery = "";
	let broadcastType: "IDLE_TIMEOUT" | "SESSION_REVOKED" | "LOGOUT" = "LOGOUT";

	try {
		const cloned = res.clone();
		const body = await cloned.json();
		if (body?.code === "IDLE_TIMEOUT") {
			reasonQuery = "?reason=idle";
			broadcastType = "IDLE_TIMEOUT";
		} else if (body?.code === "SESSION_REVOKED") {
			reasonQuery = "?reason=revoked";
			broadcastType = "SESSION_REVOKED";
		} else if (body?.code === "SESSION_EXPIRED") {
			reasonQuery = "?reason=expired";
			broadcastType = "LOGOUT";
		}
	} catch {
		// Ignore json parsing error
	}

	localStorage.removeItem("auth-storage");
	try {
		const channel = new BroadcastChannel("nusadaya_session_channel");
		channel.postMessage({ type: broadcastType });
		channel.close();
	} catch {
		// ignore broadcast errors
	}

	if (
		!window.location.pathname.includes("/login") &&
		!isRedirectingUnauthorized
	) {
		isRedirectingUnauthorized = true;
		window.location.href = `/login${reasonQuery}`;
	}
}

// Create the Eden treaty client with resilient error handling
export const api = edenTreaty<App>(API_URL, {
	fetcher: (async (url: any, options: any) => {
		const token = getToken();
		const headers = new Headers(options?.headers || {});
		if (token) {
			headers.set("Authorization", `Bearer ${token}`);
		}
		markBackgroundRead(headers, options?.method);
		const finalUrl = cleanUrl(url);
		try {
			const res = await fetch(finalUrl, {
				...options,
				headers,
				credentials: "include",
			});

			if (res.status === 401) {
				await handleUnauthorizedResponse(res, finalUrl);
			}

			return res;
		} catch (err: any) {
			console.warn(
				"[API Network] Failed to reach server:",
				err?.message || err,
			);
			return new Response(
				JSON.stringify({
					success: false,
					message: "Tidak dapat terhubung ke server backend.",
				}),
				{
					status: 503,
					headers: { "Content-Type": "application/json" },
				},
			);
		}
	}) as unknown as typeof fetch,
});

// Export universal authenticated fetch helper
export async function authFetch(
	urlOrPath: string,
	options: RequestInit = {},
): Promise<Response> {
	const rawUrl = urlOrPath.startsWith("http")
		? urlOrPath
		: `${API_URL}${urlOrPath.startsWith("/") ? "" : "/"}${urlOrPath}`;
	const finalUrl = cleanUrl(rawUrl);

	const token = getToken();
	const headers = new Headers(options.headers || {});
	if (token && !headers.has("Authorization")) {
		headers.set("Authorization", `Bearer ${token}`);
	}
	markBackgroundRead(headers, options.method);

	try {
		const res = await fetch(finalUrl, {
			...options,
			headers,
			credentials: options.credentials || "include",
		});

		if (res.status === 401) {
			await handleUnauthorizedResponse(res, finalUrl);
		}

		return res;
	} catch (err: any) {
		console.warn("[authFetch] Failed to reach server:", err?.message || err);
		throw err;
	}
}
