import type { User } from "@/store";
import { hasRole } from "@/store";
import {
	calculateOverallStatus,
	calculateProgressStatus,
	normalizeStatus,
	type PanelStatusType,
} from "./status";

export * from "./cohort-group";
export * from "./keputusan";

// ==========================================
// 1. CRM PANEL LOGIC (Tasks 3.1 & 3.2)
// ==========================================

/** Cermin api/src/lib/crm-checklist.ts: total ODS dan ambang pra magang. */
export const ODS_TOTAL = 10;
export const ODS_MIN_PRAMAGANG = 5;

export function canTakePraMagang(odsDone: number): boolean {
	return odsDone >= ODS_MIN_PRAMAGANG;
}

/** Batas akhir pra magang: 1 bulan sejak tanggal mulai (YYYY-MM-DD). */
export function praMagangMaxEnd(start: string): string {
	// DB menyimpan "YYYY-MM-DD HH:mm:ss" (spasi), klien kirim "YYYY-MM-DD" atau ISO ("T")
	const d = new Date(`${start.split(/[T ]/)[0]}T00:00:00Z`);
	if (Number.isNaN(d.getTime())) return ""; // tanggal tidak valid = tanpa batas, jangan crash
	d.setUTCMonth(d.getUTCMonth() + 1);
	return d.toISOString().split("T")[0];
}

/** Cermin api/src/lib/crm-rules.ts — diatur superadmin di Pengaturan. */
export interface CrmRules {
	pembiasaanWajib: boolean;
}

export const DEFAULT_CRM_RULES: Readonly<CrmRules> = Object.freeze({
	pembiasaanWajib: false,
});

/**
 * Aturan yang sedang berlaku di peramban. Diisi oleh hook useCrmRules
 * (GET /settings/crm-rules) dan dipakai sebagai bawaan calculateCrmChecklist,
 * sehingga semua layar (panel, daftar, dashboard) menghitung dengan aturan sama.
 */
let currentCrmRules: CrmRules = { ...DEFAULT_CRM_RULES };
const crmRulesListeners = new Set<() => void>();

export function getCurrentCrmRules(): CrmRules {
	return currentCrmRules;
}

export function setCurrentCrmRules(rules: CrmRules): void {
	if (rules.pembiasaanWajib === currentCrmRules.pembiasaanWajib) return;
	currentCrmRules = { pembiasaanWajib: rules.pembiasaanWajib };
	for (const listener of crmRulesListeners) listener();
}

export function subscribeCrmRules(listener: () => void): () => void {
	crmRulesListeners.add(listener);
	return () => crmRulesListeners.delete(listener);
}

export function calculateCrmChecklist(
	crm: any,
	rules: CrmRules = currentCrmRules,
): {
	completedCount: number;
	totalChecks: number;
	isAllChecksDone: boolean;
	items: Array<{ name: string; done: boolean }>;
} {
	// odsDetails bisa datang sebagai string JSON dari beberapa endpoint
	let odsRaw = crm?.odsDetails;
	if (typeof odsRaw === "string") {
		try {
			odsRaw = JSON.parse(odsRaw);
		} catch {
			odsRaw = [];
		}
	}
	const odsList = Array.isArray(odsRaw) ? odsRaw : [];
	const triDharmaList = Array.isArray(crm?.triDharmaDetails)
		? crm.triDharmaDetails
		: [];
	const isTriDharmaDone = Boolean(
		crm?.isTriDharma ||
			triDharmaList.some((t: any) => t.isDone || t.status === "DISETUJUI"),
	);

	// 16 indikator (ODS 1–10) — satu-satunya sumber progres CRM (panel detail & dashboard).
	// "Kehadiran & Pembiasaan" ikut dihitung hanya bila diwajibkan di Pengaturan.
	const items = [
		{ name: "Monitoring Orang Tua", done: Boolean(crm?.isMonitoringParent) },
		{ name: "Monitoring Industri", done: Boolean(crm?.isMonitoringIndustry) },
		{ name: "Kendali Vocab/Bahasa", done: Boolean(crm?.isVocabComplete) },
		...(rules.pembiasaanWajib
			? [
					{
						name: "Kehadiran & Pembiasaan",
						done: Boolean(crm?.practiceAttendance),
					},
				]
			: []),
		...Array.from({ length: ODS_TOTAL }, (_, i) => ({
			name: `Laporan ODS ${i + 1}`,
			done: Boolean(crm?.[`isOds${i + 1}Report`] || odsList[i]?.isDone),
		})),
		{
			name: "Laporan Pra-Magang",
			done: Boolean(
				crm?.isPrammagangReport || crm?.pramagangVideoStatus === "DISETUJUI",
			),
		},
		{
			name: "Video Konten Bulanan",
			done: Boolean(
				crm?.isMonthlyVideo || crm?.monthlyVideoStatus === "DISETUJUI",
			),
		},
		{ name: "Kegiatan Tri Dharma", done: isTriDharmaDone },
	];

	const completedCount = items.filter((i) => i.done).length;
	const totalChecks = items.length;
	return {
		completedCount,
		totalChecks,
		isAllChecksDone: completedCount === totalChecks,
		items,
	};
}

export function updateCrmField<T extends { crm: any } | null>(
	state: T,
	field: string,
	value: any,
): T {
	if (!state) return state;
	return {
		...state,
		crm: {
			...state.crm,
			[field]: value,
		},
	};
}

// ==========================================
// 2. PMB PANEL LOGIC (Tasks 3.3 & 3.4)
// ==========================================

export const PMB_REQUIRED_DOC_KEYS = [
	"docKtp",
	"docKk",
	"docCv",
	"docIjazah",
	"docTranskrip",
	"docPassportDepan",
	"docSkbm",
	"docPreMcu",
	"docSla",
] as const;

export function calculatePmbChecklist(pmbData: any): {
	mainCompletedCount: number;
	requiredDocsCompletedCount: number;
	totalRequiredCompleted14: number;
	totalRequiredCompleted16: number;
	totalRequiredCompleted17: number;
	totalRequiredCompleted: number;
	isAllChecklistDone: boolean;
} {
	if (!pmbData) {
		return {
			mainCompletedCount: 0,
			requiredDocsCompletedCount: 0,
			totalRequiredCompleted14: 0,
			totalRequiredCompleted16: 0,
			totalRequiredCompleted17: 0,
			totalRequiredCompleted: 0,
			isAllChecklistDone: false,
		};
	}

	const mainChecklist = [
		Boolean(pmbData.formReceived),
		Boolean(pmbData.dataInputted),
		Boolean(pmbData.initialFollowUp),
		Boolean(pmbData.pasFoto),
	];

	const requiredDocsChecklist = PMB_REQUIRED_DOC_KEYS.map((key) =>
		Boolean(pmbData[key]),
	);

	const mainCompletedCount = mainChecklist.filter(Boolean).length;
	const requiredDocsCompletedCount =
		requiredDocsChecklist.filter(Boolean).length;
	const totalRequiredCompleted =
		mainCompletedCount + requiredDocsCompletedCount;

	return {
		mainCompletedCount,
		requiredDocsCompletedCount,
		totalRequiredCompleted14: totalRequiredCompleted,
		totalRequiredCompleted16: totalRequiredCompleted,
		totalRequiredCompleted17: totalRequiredCompleted,
		totalRequiredCompleted,
		// 4 berkas utama + 9 dokumen wajib = 13 (sama dengan syarat ACC di server)
		isAllChecklistDone:
			totalRequiredCompleted === 4 + PMB_REQUIRED_DOC_KEYS.length,
	};
}

export function canGivePmbAcc(pmbData: any): boolean {
	return calculatePmbChecklist(pmbData).isAllChecklistDone;
}

// ==========================================
// 3. FINANCE PANEL LOGIC (Tasks 3.5 & 3.6)
// ==========================================

/**
 * Satu-satunya aturan lunas per termin di web (cermin getFinancePaidFlags di API).
 * Registrasi selalu dibayar sendiri. Semester 1 dibayar sendiri kecuali dialihkan
 * ke talangan. Talangan 2 tahap menanggung kontrak & keberangkatan; talangan
 * 1 tahap hanya keberangkatan.
 */
export function getFinancePaymentStatus(finState: any): {
	isTalangan: boolean;
	kontrakDitalangi: boolean;
	isSemesterDone: boolean;
	isInterviewDone: boolean;
	isKeberangkatanDone: boolean;
} {
	const isTalangan = finState?.metodePembayaran === "dana_talangan";
	const kontrakDitalangi = isTalangan && finState?.talanganTipe !== "1_tahap";
	const isSemesterDone = Boolean(
		finState?.mandiriSemesterStatus ||
			(isTalangan && finState?.t1SemesterStatus),
	);
	const isInterviewDone = kontrakDitalangi
		? Boolean(finState?.t1InterviewStatus)
		: Boolean(
				finState?.kontrakMagangStatus ||
					finState?.suhanStatus ||
					finState?.mandiriInterviewStatus,
			);
	const isKeberangkatanDone = isTalangan
		? Boolean(finState?.t2KeberangkatanStatus)
		: Boolean(finState?.mandiriKeberangkatanStatus);

	return {
		isTalangan,
		kontrakDitalangi,
		isSemesterDone,
		isInterviewDone,
		isKeberangkatanDone,
	};
}

/** Alur dokumen & istilah khusus Taiwan (Suhan) hanya berlaku untuk Taiwan. */
export function isTaiwanDestination(
	destinationCountry?: string | null,
): boolean {
	return (destinationCountry || "").toLowerCase().includes("taiwan");
}

export function getPenempatanLabel(destinationCountry?: string | null): string {
	const dest = (destinationCountry || "").toLowerCase();
	if (dest.includes("malaysia")) {
		return "Penempatan Magang D3 Malaysia / Keberangkatan";
	}
	if (dest.includes("taiwan")) {
		return "Penempatan Magang Taiwan / Keberangkatan";
	}
	if (dest.includes("indonesia")) {
		return "Penempatan Magang Indonesia / Keberangkatan";
	}
	if (
		dest.includes("timur tengah") ||
		dest.includes("middle east") ||
		dest.includes("arab")
	) {
		return "Penempatan Magang Timur Tengah / Keberangkatan";
	}
	// Tanpa negara tujuan yang dikenali: pakai istilah netral, bukan Taiwan
	return "Penempatan Magang / Keberangkatan";
}

export const FINANCE_CHECK_KEYS = [
	"registrasi",
	"semester",
	"interview",
	"keberangkatan",
	"toeic",
	"paspor",
] as const;

export type FinanceCheckKey = (typeof FINANCE_CHECK_KEYS)[number];

/**
 * Pos tagihan yang ditandai tidak berlaku bagi mahasiswa ini.
 * Cermin parseTidakBerlaku di apps/api/src/lib/finance-acc-requirements.ts.
 */
export function parseFinanceTidakBerlaku(
	finState: any,
): Map<string, string | undefined> {
	const map = new Map<string, string | undefined>();
	const raw = finState?.tidakBerlakuItems;
	if (!Array.isArray(raw)) return map;
	for (const entry of raw) {
		if (typeof entry === "string") map.set(entry, undefined);
		else if (
			entry &&
			typeof entry === "object" &&
			typeof entry.key === "string"
		)
			map.set(
				entry.key,
				typeof entry.note === "string" ? entry.note : undefined,
			);
	}
	return map;
}

export function calculateFinanceChecklist(
	finState: any,
	destinationCountry?: string | null,
): {
	completedCount: number;
	totalChecks: number;
	isFinanceReady: boolean;
	items: Array<{
		key?: string;
		name: string;
		done: boolean;
		notApplicable?: boolean;
		note?: string;
	}>;
} {
	if (!finState) {
		return {
			completedCount: 0,
			totalChecks: 6,
			isFinanceReady: false,
			items: [],
		};
	}

	const { isTalangan, isSemesterDone, isInterviewDone, isKeberangkatanDone } =
		getFinancePaymentStatus(finState);

	const penempatanName = getPenempatanLabel(
		destinationCountry || finState.destinationCountry,
	);

	const ditalangi = isTalangan && Boolean(finState.t1SemesterStatus);

	// Pos yang ditandai "Tidak berlaku" oleh Finance tidak dihitung sebagai syarat ACC
	const naMap = parseFinanceTidakBerlaku(finState);

	const items = [
		{
			key: "registrasi",
			name: "Registrasi / Pendaftaran",
			done: Boolean(finState.registrasiStatus || finState.registrationPaid),
		},
		{
			key: "semester",
			name: ditalangi
				? "Cicilan Biaya Pendidikan Semester 1 (Talangan)"
				: "Cicilan Biaya Pendidikan Semester 1",
			done: isSemesterDone,
		},
		{
			key: "interview",
			name: "Kontrak Magang / Suhan",
			done: isInterviewDone,
		},
		{
			key: "keberangkatan",
			name: penempatanName,
			done: isKeberangkatanDone,
		},
		{
			key: "toeic",
			name: "Sertifikasi Bahasa (TOEIC)",
			done: Boolean(finState.toeicStatus),
		},
		{
			key: "paspor",
			name: "Paspor & Dokumen",
			done: Boolean(finState.pasporStatus),
		},
	].map((i) => ({
		...i,
		notApplicable: naMap.has(i.key),
		note: naMap.get(i.key),
	}));

	const applicable = items.filter((i) => !i.notApplicable);
	const completedCount = applicable.filter((i) => i.done).length;
	const totalChecks = applicable.length;

	return {
		completedCount,
		totalChecks,
		isFinanceReady: completedCount === totalChecks,
		items,
	};
}

export const PEMBIASAAN_MIN_RATE = 80;

/**
 * Syarat persetujuan Kehadiran & Pembiasaan oleh CRM:
 * setiap jenis pembiasaan harus punya sesi tercatat dan kehadiran >= 80%.
 * Dulu persetujuan bisa diberikan walau semua 0/0 sesi.
 * Cermin di server: checkPembiasaanEligible (apps/api/src/lib/crm-pembiasaan.ts).
 */
export function checkPembiasaanEligible(
	groups: Array<{ label: string; total: number; rate: number }>,
): { ok: boolean; blockers: string[] } {
	const blockers: string[] = [];
	for (const g of groups) {
		if (!g.total || g.total <= 0) {
			blockers.push(`${g.label}: belum ada sesi tercatat`);
		} else if (g.rate < PEMBIASAAN_MIN_RATE) {
			blockers.push(`${g.label}: ${g.rate}% (min. ${PEMBIASAAN_MIN_RATE}%)`);
		}
	}
	return { ok: blockers.length === 0, blockers };
}

// ==========================================
// 4. AKADEMIK PANEL LOGIC (Tasks 3.7, 3.8, & 3.9)
// ==========================================

export const AKADEMIK_BASE_CHECKLIST = [
	{
		id: "pddiktiInput",
		label: "Validasi Input PDDIKTI",
		desc: "Data akademik terdaftar di sistem PDDIKTI",
		documentKey: "pddikti_input",
	},
	{
		id: "utsPassed",
		label: "Nilai UTS Lulus",
		desc: "Semua mata kuliah UTS memenuhi standar minimal",
		documentKey: "uts_passed",
	},
	{
		id: "uasPassed",
		label: "Nilai UAS Lulus",
		desc: "Semua mata kuliah UAS memenuhi standar minimal",
		documentKey: "uas_passed",
	},
	{
		id: "attitudeIndicator",
		label: "Indikator Sikap",
		desc: "Sikap dan etika dinilai baik oleh Dosen & PA",
		documentKey: "attitude_indicator",
	},
	{
		id: "assignmentsCompleted",
		label: "Penyelesaian Tugas",
		desc: "Tugas perkuliahan utama telah diselesaikan",
		documentKey: "assignments_completed",
	},
	{
		id: "academicCommunication",
		label: "Komunikasi Akademik",
		desc: "Komunikasi mahasiswa dengan dosen/PA aktif",
		documentKey: "academic_communication",
	},
	{
		id: "assessmentCompleted",
		label: "Asesmen Pra-keberangkatan",
		desc: "Hasil asesmen kesiapan keberangkatan",
		documentKey: "pre_departure_assessment",
	},
	{
		id: "paCompleted",
		label: "Pendampingan Akademik (PA)",
		desc: "Otomatis saat Konseling, Mental Stabil & Disiplin Baik tuntas di Panel PA",
		documentKey: "pa_completed",
	},
];

export const TAIWAN_DOCS_CONFIG = [
	{ id: "taiwanPasFotoChecked", label: "Pas Foto", key: "taiwan_pas_foto" },
	{ id: "taiwanCvChecked", label: "CV Akademik", key: "taiwan_cv" },
	{ id: "taiwanKtmChecked", label: "KTM", key: "taiwan_ktm" },
	{ id: "taiwanKhsChecked", label: "KHS", key: "taiwan_khs" },
	{
		id: "taiwanSl21Checked",
		label: "Statement Letter SL21",
		key: "taiwan_sl21",
	},
	{
		id: "taiwanAktifChecked",
		label: "Surat Mahasiswa Aktif",
		key: "taiwan_aktif",
	},
	{
		id: "taiwanGapYearChecked",
		label: "Surat Gap Year",
		key: "taiwan_gap_year",
	},
	{ id: "taiwanPddiktiChecked", label: "NIM PD Dikti", key: "taiwan_pddikti" },
	{
		id: "taiwanPribadiChecked",
		label: "Dokumen Pribadi (KTP/KK)",
		key: "taiwan_pribadi",
	},
	{
		id: "taiwanLoaChecked",
		label: "Letter of Acceptance (LOA)",
		key: "taiwan_loa",
	},
	{
		id: "taiwanSuhhanChecked",
		label: "Suhan (Izin Magang Taiwan)",
		key: "taiwan_suhan",
	},
];

export function buildAkademikChecklist(acadState: any): Array<{
	id: string;
	label: string;
	desc: string;
	checked: boolean;
	documentKey: string;
	forceDisabled?: boolean;
}> {
	const checklist: Array<{
		id: string;
		label: string;
		desc: string;
		checked: boolean;
		documentKey: string;
		forceDisabled?: boolean;
	}> = AKADEMIK_BASE_CHECKLIST.map((item) => ({
		...item,
		checked: Boolean(acadState?.[item.id]),
	}));

	if (acadState?.taiwanCohort) {
		TAIWAN_DOCS_CONFIG.forEach((doc) => {
			let forceDisabled = false;
			if (doc.id === "taiwanSuhhanChecked") {
				forceDisabled = !acadState?.taiwanLoaChecked;
			}

			checklist.push({
				id: doc.id,
				label: `[Taiwan] ${doc.label}`,
				desc:
					"Syarat wajib dokumen kohort Taiwan" +
					(forceDisabled
						? ` (Terkunci: centang ${doc.id === "taiwanLoaChecked" ? "Letter of Offer (LoL)" : "Letter of Acceptance (LoA)"} dulu)`
						: ""),
				checked: Boolean(acadState?.[doc.id]),
				documentKey: doc.key,
				forceDisabled,
			});
		});
	}

	return checklist;
}

export function getGpaGrade(
	gpaScaled: number,
): "A" | "B+" | "B" | "C+" | "C" | "D" {
	const gpa = gpaScaled / 100;
	if (gpa >= 3.7) return "A";
	if (gpa >= 3.3) return "B+";
	if (gpa >= 3.0) return "B";
	if (gpa >= 2.7) return "C+";
	if (gpa >= 2.0) return "C";
	return "D";
}

/** AKD-173: IPK di bawah batas ini memicu peringatan akademik (skala x100). Bukan pemicu DO. */
export const GPA_WARNING_BELOW = 200;

export function hasLowGpa(gpaScaled: number | null | undefined): boolean {
	return (
		typeof gpaScaled === "number" &&
		gpaScaled > 0 &&
		gpaScaled < GPA_WARNING_BELOW
	);
}

export function getAkademikStatus(
	completedCount: number,
	totalCount: number,
): "AMAN" | "PERLU PERHATIAN" | "TIDAK AMAN" {
	if (totalCount <= 0) return "AMAN";
	if (completedCount === totalCount) return "AMAN";
	if (completedCount >= Math.floor(totalCount / 2)) return "PERLU PERHATIAN";
	return "TIDAK AMAN";
}

// ==========================================
// 5. PA PANEL LOGIC (Tasks 3.10 & 3.11)
// ==========================================

export function calculatePaChecklist(paData: any): {
	completedCount: number;
	totalChecks: number;
	isAllChecksDone: boolean;
} {
	const isCounselingDone = Boolean(paData?.counselingDone);
	const isMentalStable = Boolean(paData?.mentalStable);
	const isDisciplineGood = Boolean(paData?.disciplineGood);

	const completedCount = [
		isCounselingDone,
		isMentalStable,
		isDisciplineGood,
	].filter(Boolean).length;

	const totalChecks = 3;
	return {
		completedCount,
		totalChecks,
		isAllChecksDone: completedCount === totalChecks,
	};
}

export function canEditPa(user: User): boolean {
	return hasRole(user, "pa", "akademik", "superadmin");
}

// ==========================================
// 6. INTERNSHIP / MAGANG PANEL LOGIC (Tasks 3.12 & 3.13)
// ==========================================

export const PRA_PASPOR_ALL_16_KEYS = [
	"praPasporPasFoto",
	"praPasporKtm",
	"praPasporKtp",
	"praPasporKk",
	"praPasporAktaKelahiran",
	"praPasporSuratIzinOrtu",
	"praPasporSl21",
	"praPasporSkma",
	"praPasporRekomendasiDisdik",
	"praPasporKhs",
	"praPasporKrs",
	"praPasporTranskrip",
	"praPasporIjazah",
	"praPasporGapYear",
	"praPasporBukuRekening",
	"praPasporSertifikatBahasa",
] as const;

export function calculatePraPasporChecklist(
	data: Record<string, unknown> | null | undefined,
	keys: readonly string[] = PRA_PASPOR_ALL_16_KEYS,
): {
	completedCount: number;
	totalCount: number;
} {
	if (!data) {
		return { completedCount: 0, totalCount: keys.length };
	}

	const completedCount = keys.filter((k) => {
		if (k === "praPasporSkma") {
			return Boolean(data.praPasporSkma ?? data.praPasporLos);
		}
		return Boolean(data[k]);
	}).length;
	return {
		completedCount,
		totalCount: keys.length,
	};
}

export const INTERNSHIP_MAIN_KEYS = [
	"passportReady",
	"interviewReady",
	"mouReady",
	"loaConfirmed",
	"contractReady",
	"suhanReady",
	"mcuReady",
	"visaReady",
	"ticketReady",
	"asesmenReady",
	"dokumentasiReady",
	"agenReady",
	"asuransiBtnBpjsReady",
	"asuransiPenempatanReady",
	"ahliWarisReady",
] as const;

export function calculateInternshipDokumenChecklist(
	data: Record<string, unknown> | null | undefined,
	destinationCountry?: string | null,
): {
	completedCount: number;
	totalCount: number;
	isInternshipReady: boolean;
} {
	if (!data) {
		return {
			completedCount: 0,
			totalCount: isTaiwanDestination(destinationCountry)
				? INTERNSHIP_MAIN_KEYS.length
				: INTERNSHIP_MAIN_KEYS.length - 1,
			isInternshipReady: false,
		};
	}

	// Suhan = izin Biro Pariwisata Taiwan, hanya wajib untuk tujuan Taiwan
	const keys = isTaiwanDestination(destinationCountry)
		? INTERNSHIP_MAIN_KEYS
		: INTERNSHIP_MAIN_KEYS.filter((k) => k !== "suhanReady");

	const completedCount = keys.filter((k) => {
		if (k === "mouReady") return Boolean(data.mouReady ?? data.moaReady);
		if (k === "asesmenReady")
			return Boolean(data.asesmenReady ?? data.pdtReady);
		return Boolean(data[k]);
	}).length;
	const totalCount = keys.length;

	return {
		completedCount,
		totalCount,
		isInternshipReady: completedCount === totalCount,
	};
}

export const PRA_PASPOR_ACC_KEYS = [
	"praPasporPasFoto",
	"praPasporKtm",
	"praPasporKtp",
	"praPasporKk",
	"praPasporAktaKelahiran",
	"praPasporSuratIzinOrtu",
	"praPasporSl21",
	"praPasporSkma",
	"praPasporRekomendasiDisdik",
	"praPasporKhs",
	"praPasporKrs",
	"praPasporTranskrip",
	"praPasporIjazah",
] as const;

export const SYARAT_AKHIR_KEYS = [
	"logbookReady",
	"laporanAkhirReady",
	"videoDokumentasiReady",
] as const;

type AccGroup = { done: number; total: number; ok: boolean };

/**
 * Syarat ACC Panel Magang per grup — cermin `getInternshipChecks` di
 * apps/api/src/lib/internship-rules.ts (SKMA atau LOS; Gap Year bila perlu).
 * ACC Magang = siap berangkat: pra-paspor + dokumen keberangkatan. Berkas
 * kepulangan (`syaratAkhir`) dilaporkan terpisah sebagai penanda magang
 * selesai dan tidak dihitung dalam `completed`/`total`/`ok`.
 */
export function getInternshipAccRequirements(
	data: Record<string, unknown> | null | undefined,
	isGapYear = false,
	destinationCountry?: string | null,
): {
	praPaspor: AccGroup;
	dokumen: AccGroup;
	syaratAkhir: AccGroup;
	completed: number;
	total: number;
	ok: boolean;
} {
	const d = data ?? {};
	const group = (checks: boolean[]): AccGroup => {
		const done = checks.filter(Boolean).length;
		return { done, total: checks.length, ok: done === checks.length };
	};

	const praPaspor = group([
		...PRA_PASPOR_ACC_KEYS.map((k) =>
			k === "praPasporSkma"
				? Boolean(d.praPasporSkma || d.praPasporLos)
				: Boolean(d[k]),
		),
		...(isGapYear ? [Boolean(d.praPasporGapYear)] : []),
	]);
	const { completedCount, totalCount } = calculateInternshipDokumenChecklist(
		d,
		destinationCountry,
	);
	const dokumen: AccGroup = {
		done: completedCount,
		total: totalCount,
		ok: completedCount === totalCount,
	};
	const syaratAkhir = group(SYARAT_AKHIR_KEYS.map((k) => Boolean(d[k])));

	// ACC keberangkatan hanya mensyaratkan Pra-Paspor + Dokumen Keberangkatan.
	// Syarat Akhir (berkas kepulangan) tetap dilacak, tetapi tidak mengunci ACC.
	const completed = praPaspor.done + dokumen.done;
	const total = praPaspor.total + dokumen.total;
	return {
		praPaspor,
		dokumen,
		syaratAkhir,
		completed,
		total,
		ok: praPaspor.ok && dokumen.ok,
	};
}

/** Nama butir syarat ACC Magang — sama dengan getInternshipItems di server */
const INTERNSHIP_ITEM_NAMES: Record<string, string> = {
	praPasporPasFoto: "Pas Foto",
	praPasporKtm: "KTM",
	praPasporKtp: "KTP",
	praPasporKk: "Kartu Keluarga",
	praPasporAktaKelahiran: "Akta Kelahiran",
	praPasporSuratIzinOrtu: "Surat Izin Orang Tua",
	praPasporSl21: "Surat Pernyataan Usia",
	praPasporSkma: "SKMA / LOS",
	praPasporRekomendasiDisdik: "Surat Rekomendasi",
	praPasporKhs: "KHS",
	praPasporKrs: "KRS",
	praPasporTranskrip: "Transkrip Nilai",
	praPasporIjazah: "Ijazah",
	praPasporGapYear: "Surat Gap Year",
	passportReady: "Paspor",
	interviewReady: "Interview User",
	mouReady: "MOU Kampus & Hotel",
	loaConfirmed: "Letter of Acceptance (LoA)",
	contractReady: "Kontrak Magang",
	suhanReady: "Suhan (Taiwan)",
	mcuReady: "Medical Check Up (MCU) Full",
	visaReady: "Visa",
	ticketReady: "Keberangkatan (Tiket)",
	asesmenReady: "Asesmen & Pengarahan",
	dokumentasiReady: "Dokumentasi Keberangkatan",
	agenReady: "Mitra Penempatan",
};

/**
 * Progres Magang untuk daftar dan dashboard: butir yang sama dengan syarat
 * ACC (siap berangkat), sehingga 100% berarti siap di-ACC.
 */
export function getInternshipProgress(
	internship: Record<string, unknown> | null | undefined,
	isGapYear = false,
	destinationCountry?: string | null,
): {
	items: Array<{ name: string; done: boolean }>;
	completed: number;
	total: number;
	isDone: boolean;
} {
	const d = internship ?? {};
	const done = (key: string) => {
		if (key === "praPasporSkma")
			return Boolean(d.praPasporSkma || d.praPasporLos);
		if (key === "mouReady") return Boolean(d.mouReady ?? d.moaReady);
		if (key === "asesmenReady") return Boolean(d.asesmenReady ?? d.pdtReady);
		return Boolean(d[key]);
	};
	const keys = [
		...PRA_PASPOR_ACC_KEYS,
		...(isGapYear ? ["praPasporGapYear"] : []),
		...(isTaiwanDestination(destinationCountry)
			? INTERNSHIP_MAIN_KEYS
			: INTERNSHIP_MAIN_KEYS.filter((k) => k !== "suhanReady")),
	];
	const items = keys.map((key) => ({
		name: INTERNSHIP_ITEM_NAMES[key] ?? key,
		done: done(key),
	}));
	const completed = items.filter((i) => i.done).length;
	return {
		items,
		completed,
		total: items.length,
		isDone: completed === items.length,
	};
}

/**
 * Prasyarat mahasiswa diproses Panel Magang — cermin
 * apps/api/src/lib/magang-prerequisites.ts (server memakai ini untuk menolak ACC Magang).
 * ACC PMB + CRM + Akademik, ditambah Registrasi & cicilan biaya pendidikan semester 1 lunas.
 */
export function getMagangPrerequisites(s: {
	pmb?: { isAcc?: boolean | null } | null;
	crm?: { isAcc?: boolean | null } | null;
	academic?: { isAcc?: boolean | null } | null;
	finance?: Record<string, unknown> | null;
}): {
	items: { key: string; label: string; ok: boolean }[];
	ok: boolean;
	missing: string[];
} {
	const f = s.finance ?? {};
	const spp1 = getFinancePaymentStatus(f).isSemesterDone;
	const items = [
		{ key: "pmb", label: "ACC PMB", ok: Boolean(s.pmb?.isAcc) },
		{ key: "crm", label: "ACC CRM", ok: Boolean(s.crm?.isAcc) },
		{ key: "akademik", label: "ACC Akademik", ok: Boolean(s.academic?.isAcc) },
		{
			key: "registrasi",
			label: "Registrasi lunas",
			ok: Boolean(f.registrasiStatus),
		},
		{
			key: "spp1",
			label: "Cicilan Biaya Pendidikan Semester 1 lunas",
			ok: spp1,
		},
	];
	const missing = items.filter((i) => !i.ok).map((i) => i.label);
	return { items, ok: missing.length === 0, missing };
}

/**
 * Pengingat termin pembayaran kampus ke agensi mitra:
 * - DP saat Suhan terbit (sebelum MCU Full)
 * - Pelunasan saat visa terbit (sebelum tiket diterbitkan)
 * Hanya pengingat: tidak memblokir checklist maupun ACC.
 */
export function getAgencyPaymentReminders(
	internship: Record<string, unknown> | null | undefined,
	destinationCountry?: string | null,
): { key: "dp" | "pelunasan"; text: string }[] {
	const i = internship ?? {};
	const reminders: { key: "dp" | "pelunasan"; text: string }[] = [];
	const isTaiwan = isTaiwanDestination(destinationCountry);
	// Taiwan: DP saat Suhan terbit. Non-Taiwan tidak memakai Suhan, jadi
	// acuannya kontrak magang yang sudah selesai.
	const dpTrigger = isTaiwan ? Boolean(i.suhanReady) : Boolean(i.contractReady);
	if (dpTrigger && !i.agenDpPaid)
		reminders.push({
			key: "dp",
			text: isTaiwan
				? "Suhan sudah terbit: bayar DP ke agensi sebelum MCU Full."
				: "Kontrak magang sudah selesai: bayar DP ke agensi sebelum MCU Full.",
		});
	if (i.visaReady && !i.agenPelunasanPaid)
		reminders.push({
			key: "pelunasan",
			text: "Visa sudah terbit: lunasi biaya agensi sebelum tiket diterbitkan.",
		});
	return reminders;
}

export interface AgencyPaymentInternshipLike {
	suhanReady?: boolean | null;
	contractReady?: boolean | null;
	visaReady?: boolean | null;
	agenDpPaid?: boolean | null;
	agenDpDate?: string | Date | null;
	agenDpNominal?: number | null;
	agenPelunasanPaid?: boolean | null;
	agenPelunasanDate?: string | Date | null;
	agenPelunasanNominal?: number | null;
	agenDpVerifiedAt?: string | Date | null;
	agenPelunasanVerifiedAt?: string | Date | null;
}

export interface AgencyPaymentTermSummary {
	key: "dp" | "pelunasan";
	label: string;
	triggerLabel: string;
	triggerReady: boolean;
	paid: boolean;
	isOverdue: boolean;
	reminderText: string | null;
	nominal: number | null;
	paidDate: string | Date | null;
	/** Sudah diverifikasi Finance (diisi Magang, diverifikasi Finance) */
	verified: boolean;
	verifiedAt: string | Date | null;
}

/**
 * Ringkasan dua termin pembayaran kampus ke agensi mitra (DP & Pelunasan)
 * untuk tampilan input Finance, ringkasan baca-saja Magang, dan antrean pengingat dashboard.
 */
export function getAgencyPaymentTermsSummary(
	internship: AgencyPaymentInternshipLike | null | undefined,
	destinationCountry?: string | null,
): AgencyPaymentTermSummary[] {
	const i = internship ?? {};
	const isTaiwan = isTaiwanDestination(destinationCountry);
	const reminders = getAgencyPaymentReminders(
		i as Record<string, unknown>,
		destinationCountry,
	);
	const dpReminder = reminders.find((r) => r.key === "dp") ?? null;
	const pelunasanReminder =
		reminders.find((r) => r.key === "pelunasan") ?? null;

	return [
		{
			key: "dp",
			label: "Uang Muka (DP) ke Agensi",
			triggerLabel: isTaiwan ? "Suhan terbit" : "Kontrak magang selesai",
			triggerReady: isTaiwan ? Boolean(i.suhanReady) : Boolean(i.contractReady),
			paid: Boolean(i.agenDpPaid),
			isOverdue: Boolean(dpReminder),
			reminderText: dpReminder?.text ?? null,
			nominal:
				typeof i.agenDpNominal === "number" && i.agenDpNominal > 0
					? i.agenDpNominal
					: null,
			paidDate: i.agenDpDate ?? null,
			verified: Boolean(i.agenDpVerifiedAt),
			verifiedAt: i.agenDpVerifiedAt ?? null,
		},
		{
			key: "pelunasan",
			label: "Pelunasan Biaya Agensi",
			triggerLabel: "Visa terbit",
			triggerReady: Boolean(i.visaReady),
			paid: Boolean(i.agenPelunasanPaid),
			isOverdue: Boolean(pelunasanReminder),
			reminderText: pelunasanReminder?.text ?? null,
			nominal:
				typeof i.agenPelunasanNominal === "number" && i.agenPelunasanNominal > 0
					? i.agenPelunasanNominal
					: null,
			paidDate: i.agenPelunasanDate ?? null,
			verified: Boolean(i.agenPelunasanVerifiedAt),
			verifiedAt: i.agenPelunasanVerifiedAt ?? null,
		},
	];
}

/** Ringkasan 6 tahap keberangkatan untuk tabel Dashboard Magang. */
export function getMagangDashboardChecklist(
	internship: Record<string, unknown> | null | undefined,
	destinationCountry?: string | null,
): {
	items: Array<{ name: string; done: boolean }>;
	completed: number;
	total: number;
} {
	const i = internship ?? {};
	const isTaiwan = isTaiwanDestination(destinationCountry);
	const items = [
		{ name: "Paspor Siap", done: Boolean(i.passportReady) },
		{
			name: "MOU & LOA",
			done: Boolean((i.mouReady ?? i.moaReady) || i.loaConfirmed),
		},
		{
			name: isTaiwan ? "Kontrak & Suhan" : "Kontrak Magang",
			done: isTaiwan
				? Boolean(i.contractReady || i.suhanReady)
				: Boolean(i.contractReady),
		},
		{ name: "MCU Full", done: Boolean(i.mcuReady) },
		{ name: "Visa Disetujui", done: Boolean(i.visaReady) },
		{
			name: "Tiket & Asesmen",
			done: Boolean(i.ticketReady || i.asesmenReady || i.pdtReady),
		},
	];
	return {
		items,
		completed: items.filter((it) => it.done).length,
		total: items.length,
	};
}

/**
 * Satu sumber status Dashboard Magang (KPI, filter, pill, export). Dihitung
 * dari syarat ACC (siap berangkat), bukan dari ringkasan 6 tahap, sehingga
 * AMAN berarti mahasiswa siap di-ACC.
 */
export function getMagangDashboardStatus(
	internship: Record<string, unknown> | null | undefined,
	destinationCountry?: string | null,
	isGapYear = false,
): PanelStatusType {
	const { completed, total } = getInternshipProgress(
		internship,
		isGapYear,
		destinationCountry,
	);
	return calculateProgressStatus(completed, total, Boolean(internship?.isAcc));
}
