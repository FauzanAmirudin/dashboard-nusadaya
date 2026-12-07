import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";

/**
 * N7: pembacaan berkala harus lewat `authFetch` atau klien `api` agar diberi
 * tanda X-Background saat pengguna diam. `fetch` mentah ke API di file yang
 * memakai setInterval/refetchInterval membuat sesi di server tidak pernah habis.
 */
const SRC = path.resolve(process.cwd(), "apps/web/src");

/** setInterval di file ini hanya untuk jam tampilan, bukan memuat data */
const REVIEWED = new Set([
	"components/mahasiswa/BarisPagiCheckinWidget.tsx",
	"components/mahasiswa/SelfieCheckinModal.tsx",
]);

function sourceFiles(dir: string): string[] {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			return ["test", "__tests__", "node_modules"].includes(entry.name)
				? []
				: sourceFiles(full);
		}
		return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
	});
}

describe("Polling tidak memperpanjang sesi (N7)", () => {
	it("file yang memuat data berkala tidak memakai fetch GET mentah ke API", () => {
		const offenders: string[] = [];
		for (const file of sourceFiles(SRC)) {
			const rel = path.relative(SRC, file).replace(/\\/g, "/");
			if (REVIEWED.has(rel)) continue;
			const text = fs.readFileSync(file, "utf-8");
			if (!/setInterval\(|refetchInterval/.test(text)) continue;
			for (const match of text.matchAll(/(?<![\w.])fetch\(/g)) {
				const call = text.slice(match.index, match.index + 500);
				if (!/API_URL|NEXT_PUBLIC_API_URL/.test(call.slice(0, 150))) continue;
				const end = call.indexOf(");");
				const options = call.slice(0, end > 0 ? end : 500);
				// Mutasi (POST/PATCH/...) dipicu pengguna, bukan polling
				if (/method:/.test(options)) continue;
				const line = text.slice(0, match.index).split("\n").length;
				offenders.push(`${rel}:${line}`);
			}
		}
		expect(offenders).toEqual([]);
	});
});
