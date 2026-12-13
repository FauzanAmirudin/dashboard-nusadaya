import { getTableColumns } from "drizzle-orm";
import { internshipData } from "../db/schema";
import { hasRole } from "./permissions";

/**
 * Aturan Panel Magang yang dipakai route API: kolom yang boleh diubah,
 * syarat ACC (siap berangkat), dan data pribadi yang hanya untuk tim Magang.
 * Cermin syarat ACC di web: getInternshipAccRequirements (utils/panel-logic.ts).
 */

type InternshipRow = Partial<typeof internshipData.$inferSelect>;

/** Kolom yang diatur server: ACC dan status punya endpoint sendiri */
const SERVER_OWNED = new Set([
	"id",
	"studentId",
	"isAcc",
	"accAt",
	"accBy",
	"status",
	"updatedAt",
	// Verifikasi termin agensi hanya lewat endpoint Finance
	"agenDpVerifiedAt",
	"agenDpVerifiedBy",
	"agenPelunasanVerifiedAt",
	"agenPelunasanVerifiedBy",
	// Dana talangan lama: sumbernya Finance, kolom ini tidak diubah lagi
	"danaTahap1Amount",
	"danaTahap1Date",
	"danaTahap1Notes",
	"isDanaTahap1Disbursed",
	"danaTahap2Amount",
	"danaTahap2Date",
	"danaTahap2Notes",
	"isDanaTahap2Disbursed",
]);

const MAX_TEXT_LENGTH = 5000;

type ColumnKind = "boolean" | "date" | "integer" | "text";

/** Kolom isian dan tipenya, diturunkan dari skema agar tidak tertinggal */
const EDITABLE: Record<string, ColumnKind> = Object.fromEntries(
	Object.entries(getTableColumns(internshipData))
		.filter(([key]) => !SERVER_OWNED.has(key))
		.map(([key, column]) => {
			const kind: ColumnKind =
				column.dataType === "boolean"
					? "boolean"
					: column.dataType === "date"
						? "date"
						: column.dataType === "number"
							? "integer"
							: "text";
			return [key, kind];
		}),
);

function parseValue(
	key: string,
	kind: ColumnKind,
	value: unknown,
): { value: unknown } | { error: string } {
	if (kind === "boolean") {
		return typeof value === "boolean"
			? { value }
			: { error: `${key} harus ya/tidak.` };
	}
	if (value === null || (value === "" && kind !== "text")) {
		return { value: null };
	}
	if (kind === "integer") {
		return Number.isInteger(value) && (value as number) >= 0
			? { value }
			: { error: `${key} harus bilangan bulat 0 atau lebih.` };
	}
	if (kind === "date") {
		return typeof value === "string" && !Number.isNaN(Date.parse(value))
			? { value: new Date(value) }
			: { error: `Tanggal ${key} tidak valid.` };
	}
	return typeof value === "string" && value.length <= MAX_TEXT_LENGTH
		? { value }
		: { error: `Isian ${key} tidak valid.` };
}

/**
 * Periksa isi PATCH Magang. Mengembalikan kolom yang siap ditulis (tanggal
 * sudah menjadi Date, tanggal/angka kosong menjadi null) atau pesan kesalahan.
 */
export function parseInternshipPatch(
	body: unknown,
): { updates: Record<string, unknown> } | { error: string } {
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return { error: "Format data tidak valid." };
	}
	const entries = Object.entries(body as Record<string, unknown>);
	if (entries.length === 0) return { error: "Tidak ada data yang diubah." };

	const blocked = entries
		.map(([key]) => key)
		.filter((key) => !(key in EDITABLE));
	if (blocked.length > 0) {
		return {
			error: `Kolom berikut tidak dapat diubah lewat form Magang: ${blocked.join(", ")}.`,
		};
	}

	const updates: Record<string, unknown> = {};
	for (const [key, value] of entries) {
		const parsed = parseValue(key, EDITABLE[key], value);
		if ("error" in parsed) return { error: parsed.error };
		updates[key] = parsed.value;
	}
	return { updates };
}

/** Alur dokumen & istilah Suhan hanya berlaku untuk penempatan Taiwan. */
export function isTaiwanDestination(destinationCountry?: string | null) {
	return (destinationCountry || "").toLowerCase().includes("taiwan");
}

export interface InternshipCheckItem {
	key: string;
	name: string;
	group: "praPaspor" | "dokumen";
	done: boolean;
}

/**
 * Butir syarat ACC Magang = siap berangkat: berkas pra-paspor dan dokumen
 * keberangkatan. Berkas kepulangan (logbook, laporan akhir, video) dicatat
 * terpisah sebagai "Magang Selesai" dan tidak menghalangi keberangkatan.
 * Satu-satunya definisi di server: dipakai ACC, status akhir, dan portal.
 */
export function getInternshipItems(
	internship: InternshipRow | null | undefined,
	isGapYear = false,
	destinationCountry?: string | null,
): InternshipCheckItem[] {
	const i = internship ?? {};
	const pra = (key: string, name: string, done: unknown) => ({
		key,
		name,
		group: "praPaspor" as const,
		done: Boolean(done),
	});
	const dok = (key: string, name: string, done: unknown) => ({
		key,
		name,
		group: "dokumen" as const,
		done: Boolean(done),
	});
	return [
		pra("praPasporPasFoto", "Pas Foto", i.praPasporPasFoto),
		pra("praPasporKtm", "KTM", i.praPasporKtm),
		pra("praPasporKtp", "KTP", i.praPasporKtp),
		pra("praPasporKk", "Kartu Keluarga", i.praPasporKk),
		pra("praPasporAktaKelahiran", "Akta Kelahiran", i.praPasporAktaKelahiran),
		pra(
			"praPasporSuratIzinOrtu",
			"Surat Izin Orang Tua",
			i.praPasporSuratIzinOrtu,
		),
		pra("praPasporSl21", "Surat Pernyataan Usia", i.praPasporSl21),
		pra("praPasporSkma", "SKMA / LOS", i.praPasporSkma || i.praPasporLos),
		pra(
			"praPasporRekomendasiDisdik",
			"Surat Rekomendasi",
			i.praPasporRekomendasiDisdik,
		),
		pra("praPasporKhs", "KHS", i.praPasporKhs),
		pra("praPasporKrs", "KRS", i.praPasporKrs),
		pra("praPasporTranskrip", "Transkrip Nilai", i.praPasporTranskrip),
		pra("praPasporIjazah", "Ijazah", i.praPasporIjazah),
		...(isGapYear
			? [pra("praPasporGapYear", "Surat Gap Year", i.praPasporGapYear)]
			: []),
		dok("passportReady", "Paspor", i.passportReady),
		dok("interviewReady", "Interview User", i.interviewReady),
		dok("mouReady", "MOU Kampus & Hotel", i.mouReady ?? i.moaReady),
		dok("loaConfirmed", "Letter of Acceptance (LoA)", i.loaConfirmed),
		dok("contractReady", "Kontrak Magang", i.contractReady),
		// Suhan = izin Biro Pariwisata Taiwan, hanya wajib untuk tujuan Taiwan
		...(isTaiwanDestination(destinationCountry)
			? [dok("suhanReady", "Suhan (Taiwan)", i.suhanReady)]
			: []),
		dok("mcuReady", "Medical Check Up (MCU) Full", i.mcuReady),
		dok("visaReady", "Visa", i.visaReady),
		dok("ticketReady", "Keberangkatan (Tiket)", i.ticketReady),
		dok("asesmenReady", "Asesmen & Pengarahan", i.asesmenReady ?? i.pdtReady),
		dok("dokumentasiReady", "Dokumentasi Keberangkatan", i.dokumentasiReady),
		dok("agenReady", "Mitra Penempatan", i.agenReady),
	];
}

const countDone = (items: InternshipCheckItem[]) => ({
	completed: items.filter((item) => item.done).length,
	total: items.length,
});

/** Ringkasan syarat ACC Magang (siap berangkat), juga per kelompok */
export function getInternshipChecks(
	internship: InternshipRow | null | undefined,
	isGapYear = false,
	destinationCountry?: string | null,
) {
	const items = getInternshipItems(internship, isGapYear, destinationCountry);
	const { completed, total } = countDone(items);
	return {
		items,
		completed,
		total,
		isAllCompleted: completed === total,
		praPaspor: countDone(items.filter((item) => item.group === "praPaspor")),
		dokumen: countDone(items.filter((item) => item.group === "dokumen")),
	};
}

/** Termin pembayaran kampus ke agensi: diisi Magang, diverifikasi Finance */
export const AGENCY_TERMS = {
	dp: {
		label: "DP ke agensi",
		paid: "agenDpPaid",
		date: "agenDpDate",
		nominal: "agenDpNominal",
		verifiedAt: "agenDpVerifiedAt",
		verifiedBy: "agenDpVerifiedBy",
	},
	pelunasan: {
		label: "Pelunasan ke agensi",
		paid: "agenPelunasanPaid",
		date: "agenPelunasanDate",
		nominal: "agenPelunasanNominal",
		verifiedAt: "agenPelunasanVerifiedAt",
		verifiedBy: "agenPelunasanVerifiedBy",
	},
} as const;
export type AgencyTerm = keyof typeof AGENCY_TERMS;

/**
 * Isian termin yang berubah membatalkan verifikasi Finance pada termin itu.
 * Mengembalikan kolom yang perlu dikosongkan.
 */
export function agencyVerificationResets(
	before: InternshipRow,
	updates: Record<string, unknown>,
): Record<string, null> {
	const resets: Record<string, null> = {};
	const norm = (v: unknown) =>
		v instanceof Date ? v.toISOString().slice(0, 10) : (v ?? null);
	for (const term of Object.values(AGENCY_TERMS)) {
		const row = before as Record<string, unknown>;
		if (!row[term.verifiedAt]) continue;
		const changed = [term.paid, term.date, term.nominal].some(
			(key) => key in updates && norm(updates[key]) !== norm(row[key]),
		);
		if (changed) {
			resets[term.verifiedAt] = null;
			resets[term.verifiedBy] = null;
		}
	}
	return resets;
}

export type InternshipStatus = "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN";

export function internshipStatusFor(
	isAcc: boolean,
	completed: number,
	total: number,
): InternshipStatus {
	if (isAcc) return "ACC";
	if (completed === total) return "AMAN";
	return total > 0 && (completed / total) * 100 > 30
		? "PROSES"
		: "BUTUH_PERHATIAN";
}

/** Data pribadi yang hanya dibutuhkan tim Magang */
export const SENSITIVE_INTERNSHIP_FIELDS = [
	"passportNo",
	"visaNo",
	"asuransiPolisNo",
	"ahliWarisNama",
	"ahliWarisHubungan",
	"ahliWarisNik",
	"ahliWarisPhone",
	"ahliWarisAlamat",
	"ahliWarisBank",
	"ahliWarisRekening",
	"ahliWarisAtasNama",
] as const;

export function canManageInternship(user: unknown): boolean {
	return hasRole(user as never, "magang", "internship", "superadmin");
}

/** Sembunyikan data pribadi dari peran selain tim Magang */
export function redactInternshipFor<T extends Record<string, unknown>>(
	row: T,
	user: unknown,
): T {
	if (canManageInternship(user)) return row;
	const copy: Record<string, unknown> = { ...row };
	for (const key of SENSITIVE_INTERNSHIP_FIELDS) {
		if (key in copy) copy[key] = null;
	}
	return copy as T;
}

/** Nilai data pribadi di audit: cukup 4 karakter terakhir */
export function maskForAudit(
	data: Record<string, unknown>,
): Record<string, unknown> {
	const sensitive = new Set<string>(SENSITIVE_INTERNSHIP_FIELDS);
	return Object.fromEntries(
		Object.entries(data).map(([key, value]) => [
			key,
			sensitive.has(key) && typeof value === "string" && value
				? `***${value.slice(-4)}`
				: value,
		]),
	);
}
