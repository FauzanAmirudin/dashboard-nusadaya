import { eq } from "drizzle-orm";
import { db } from "../db";
import { appSettings } from "../db/schema";
import { type AuditActor, recordAuditEvent } from "./audit.service";
import { type Change, changeBus, notifyChange } from "./realtime";

/**
 * Aturan ACC CRM yang bisa diubah superadmin lewat Pengaturan.
 *
 * - pembiasaanWajib: butir "Kehadiran & Pembiasaan" (persetujuan CRM atas
 *   kehadiran Piket/ODS/Pra-Magang >= 80%) ikut menjadi syarat ACC CRM.
 *   Bawaan `false` (alur PR #4); `true` = aturan lama.
 *
 * Disimpan di `app_settings` dan di-cache di memori agar computeCrmChecklist
 * tetap sinkron. Perubahan disebar lewat realtime (topik "settings") sehingga
 * instance API lain ikut memuat ulang.
 */
export interface CrmRules {
	pembiasaanWajib: boolean;
}

export const DEFAULT_CRM_RULES: Readonly<CrmRules> = Object.freeze({
	pembiasaanWajib: false,
});

const SETTING_KEY = "crm_rules";
let cache: CrmRules = { ...DEFAULT_CRM_RULES };

export function getCrmRules(): CrmRules {
	return cache;
}

/** Ganti nilai cache tanpa menulis DB (dipakai saat memuat dan di tes). */
export function setCrmRulesCache(rules: CrmRules): void {
	cache = { ...rules };
}

function parseRules(value: unknown): CrmRules {
	const raw = (value ?? {}) as Record<string, unknown>;
	return { pembiasaanWajib: raw.pembiasaanWajib === true };
}

export async function loadCrmRules(): Promise<CrmRules> {
	try {
		const [row] = await db
			.select()
			.from(appSettings)
			.where(eq(appSettings.key, SETTING_KEY));
		cache = row ? parseRules(row.value) : { ...DEFAULT_CRM_RULES };
	} catch (err) {
		console.error(
			"[CRM] Gagal memuat aturan CRM, memakai nilai terakhir:",
			err,
		);
	}
	return cache;
}

export async function saveCrmRules(
	next: unknown,
	options: { user: AuditActor; request?: Request },
): Promise<CrmRules> {
	const before = cache;
	const value = parseRules(next);
	const updatedBy = options.user?.id ?? null;
	await db
		.insert(appSettings)
		.values({ key: SETTING_KEY, value, updatedAt: new Date(), updatedBy })
		.onConflictDoUpdate({
			target: appSettings.key,
			set: { value, updatedAt: new Date(), updatedBy },
		});
	cache = value;
	await recordAuditEvent({
		user: options.user,
		request: options.request,
		category: "other",
		panel: "crm",
		action: "CRM_RULES_UPDATED",
		entity: "app_settings",
		targetLabel: "Aturan ACC CRM",
		beforeData: { ...before },
		afterData: { ...value },
		summary: value.pembiasaanWajib
			? "Kehadiran & Pembiasaan dijadikan syarat ACC CRM"
			: "Kehadiran & Pembiasaan tidak lagi menjadi syarat ACC CRM",
	});
	notifyChange("settings");
	return cache;
}

let watching = false;

/** Muat ulang cache saat instance lain mengubah pengaturan. */
export function watchCrmRules(): void {
	if (watching) return;
	watching = true;
	changeBus.on("change", (change: Change) => {
		if (change.topic === "settings") void loadCrmRules();
	});
}
