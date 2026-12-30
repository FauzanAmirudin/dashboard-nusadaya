"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useRealtime } from "@/hooks/useRealtime";
import { authFetch } from "@/lib/eden";
import {
	type CrmRules,
	DEFAULT_CRM_RULES,
	getCurrentCrmRules,
	setCurrentCrmRules,
	subscribeCrmRules,
} from "@/utils/panel-logic";

let pending: Promise<void> | null = null;

/** Muat aturan ACC CRM dari server sekali untuk semua komponen yang memanggil. */
export function reloadCrmRules(): Promise<void> {
	if (pending) return pending;
	pending = authFetch("/settings/crm-rules")
		.then((res) => (res.ok ? res.json() : null))
		.then((json) => {
			if (json?.success && json.data) {
				setCurrentCrmRules({
					pembiasaanWajib: json.data.pembiasaanWajib === true,
				});
			}
		})
		// Gagal memuat: tetap memakai aturan terakhir (bawaan: tidak wajib)
		.catch(() => {})
		.finally(() => {
			pending = null;
		});
	return pending;
}

/**
 * Aturan ACC CRM yang berlaku (diatur superadmin di Pengaturan). Komponen yang
 * memanggil hook ini ikut dirender ulang saat aturannya berubah.
 */
export function useCrmRules(): CrmRules {
	const rules = useSyncExternalStore(
		subscribeCrmRules,
		getCurrentCrmRules,
		() => DEFAULT_CRM_RULES,
	);
	const refresh = useCallback(() => {
		void reloadCrmRules();
	}, []);
	useEffect(refresh, [refresh]);
	useRealtime(refresh, { topics: ["settings"] });
	return rules;
}
