/**
 * Helper bersama skenario E2E (scripts/e2e/*.ts): koneksi ke API dan database
 * sementara, login per peran, browser per akun, dan pencatatan hasil.
 */
import { execFileSync } from "node:child_process";
import { type Browser, chromium } from "playwright-core";

export const env = (name: string) => {
	const value = process.env[name];
	if (!value)
		throw new Error(`${name} kosong. Jalankan lewat scripts/e2e/run.sh`);
	return value;
};
export const API = env("E2E_API");
export const WEB = env("E2E_WEB");
export const OUT = env("E2E_OUT");
const PASSWORD = "password";

export const sql = (query: string) =>
	execFileSync(
		"docker",
		// biome-ignore format: argumen perintah lebih mudah dibaca sebaris
		["exec", "-i", env("E2E_PG_CONTAINER"), "psql", "-U", "postgres", "-d", env("E2E_DB"), "-v", "ON_ERROR_STOP=1", "-qtA"],
		{ input: query },
	)
		.toString()
		.trim();

let failed = 0;
let total = 0;
export const check = (name: string, ok: boolean, detail: unknown = "") => {
	total++;
	if (!ok) failed++;
	console.log(
		`${ok ? "  OK   " : "  GAGAL"} ${name}${ok || detail === "" ? "" : ` (${JSON.stringify(detail)})`}`,
	);
};

export async function login(email: string) {
	const res = await fetch(`${API}/auth/login`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email, password: PASSWORD }),
	});
	const json = (await res.json()) as any;
	if (!json.token) throw new Error(`Login ${email}: ${JSON.stringify(json)}`);
	const request = async (method: string, path: string, body?: unknown) => {
		const r = await fetch(`${API}${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${json.token}`,
				...(body ? { "Content-Type": "application/json" } : {}),
			},
			body: body ? JSON.stringify(body) : undefined,
		});
		return { status: r.status, json: (await r.json()) as any };
	};
	return { ...json, request };
}

/** Buka browser sebagai satu akun; kesalahan server/JS dikumpulkan */
export async function openAs(browser: Browser, auth: any) {
	const context = await browser.newContext({
		viewport: { width: 1366, height: 900 },
	});
	await context.addInitScript((a) => {
		if (localStorage.getItem("auth-storage")) return;
		localStorage.setItem(
			"auth-storage",
			JSON.stringify({
				state: {
					user: a.user,
					token: a.token,
					fileToken: a.fileToken ?? null,
					isAuthenticated: true,
				},
				version: 0,
			}),
		);
	}, auth);
	const page = await context.newPage();
	page.setDefaultTimeout(20_000);
	const errors: string[] = [];
	page.on("response", (r) => {
		if (r.url().startsWith(API) && r.status() >= 400) {
			errors.push(
				`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`,
			);
		}
	});
	page.on("pageerror", (e) => errors.push(`JS ${e.message.split("\n")[0]}`));
	return { page, errors, close: () => context.close() };
}

/** Chrome, atau Edge bila Chrome tidak terpasang */
export const launchBrowser = () =>
	chromium
		.launch({ channel: "chrome" })
		.catch(() => chromium.launch({ channel: "msedge" }));

/** Cetak ringkasan dan keluar dengan kode gagal bila ada pemeriksaan gagal */
export function finish(): never {
	console.log(`\n${total - failed}/${total} lulus`);
	process.exit(failed ? 1 : 0);
}
