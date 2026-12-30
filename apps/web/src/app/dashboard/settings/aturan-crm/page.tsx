"use client";

import { Loader2, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { reloadCrmRules, useCrmRules } from "@/hooks/useCrmRules";
import { authFetch } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";

/**
 * Aturan ACC CRM yang bisa diubah superadmin. Saat ini: apakah Kehadiran &
 * Pembiasaan ikut menjadi syarat ACC CRM. ACC yang sudah diberikan tidak
 * dicabut massal ketika aturan berubah.
 */
export default function CrmRulesSettingsPage() {
	const { user, hasHydrated } = useAuthStore();
	const isSuperadmin = hasRole(user, "superadmin");
	const rules = useCrmRules();
	const [isSaving, setIsSaving] = useState(false);

	const handleToggle = async (pembiasaanWajib: boolean) => {
		setIsSaving(true);
		try {
			const res = await authFetch("/settings/crm-rules", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ pembiasaanWajib }),
			});
			const json = await res.json().catch(() => null);
			if (!res.ok || !json?.success) {
				toast.error(json?.message || "Gagal menyimpan aturan ACC CRM");
				return;
			}
			await reloadCrmRules();
			toast.success(
				pembiasaanWajib
					? "Kehadiran & Pembiasaan kini wajib untuk ACC CRM"
					: "Kehadiran & Pembiasaan tidak lagi wajib untuk ACC CRM",
			);
		} catch {
			toast.error("Gagal terhubung ke server");
		} finally {
			setIsSaving(false);
		}
	};

	if (!hasHydrated) {
		return (
			<div className="flex h-48 items-center justify-center text-slate-400">
				<Loader2 className="size-8 animate-spin" />
			</div>
		);
	}

	if (!isSuperadmin) {
		return (
			<div className="mx-auto mt-10 flex max-w-md flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white p-8 text-center">
				<ShieldAlert className="size-8 text-rose-500" />
				<p className="text-sm text-slate-700">
					Halaman ini hanya untuk superadmin.
				</p>
			</div>
		);
	}

	return (
		<div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
			<div>
				<h1 className="text-xl font-bold text-slate-900">Aturan ACC CRM</h1>
				<p className="mt-1 text-sm text-slate-500">
					Menentukan indikator yang wajib terpenuhi sebelum tim CRM memberi ACC.
				</p>
			</div>

			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
				<label
					htmlFor="pembiasaan-wajib"
					className="flex cursor-pointer items-start gap-3"
				>
					<Checkbox
						id="pembiasaan-wajib"
						checked={rules.pembiasaanWajib}
						disabled={isSaving}
						onCheckedChange={(checked) => handleToggle(checked === true)}
						className="mt-0.5 size-5 data-[state=checked]:border-[#0517B0] data-[state=checked]:bg-[#0517B0]"
					/>
					<span className="min-w-0">
						<span className="block text-base font-semibold text-slate-900">
							Kehadiran & Pembiasaan wajib untuk ACC CRM
						</span>
						<span className="mt-1 block text-sm text-slate-600">
							Bila aktif, indikator "Kehadiran & Pembiasaan" ditambahkan ke
							checklist CRM dan harus terpenuhi sebelum ACC. ACC yang sudah
							diberikan tidak dicabut otomatis saat aturan ini diubah.
						</span>
					</span>
					{isSaving && (
						<Loader2 className="ml-auto size-4 shrink-0 animate-spin text-slate-400" />
					)}
				</label>
			</section>
		</div>
	);
}
