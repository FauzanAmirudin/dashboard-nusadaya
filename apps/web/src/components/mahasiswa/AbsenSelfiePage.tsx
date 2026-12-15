"use client";

import { ArrowLeft, MapPin } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { SelfieCheckinModal } from "@/components/mahasiswa/SelfieCheckinModal";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store";

type CheckinResult = { message?: string; data?: { locationName?: string } };

/**
 * Halaman presensi selfie (ODS / Piket): satu tindakan utama, petunjuk
 * disembunyikan dalam akordeon. Alur kamera ada di SelfieCheckinModal.
 */
export function AbsenSelfiePage({
	type,
	title,
	description,
	info,
	steps,
	cta,
	permissionNote,
	successTitle,
	successFallback,
	modalTitle,
	modalSubtitle,
}: {
	type: "ods" | "piket";
	title: string;
	description: string;
	info: string;
	steps: string[];
	cta: string;
	permissionNote: string;
	successTitle: string;
	successFallback: string;
	modalTitle: string;
	modalSubtitle: string;
}) {
	const { user } = useAuthStore();
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [result, setResult] = useState<CheckinResult | null>(null);

	return (
		<div className="mx-auto max-w-xl space-y-8 pb-12 pt-2">
			<Link
				href="/mahasiswa/jadwal"
				className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
			>
				<ArrowLeft aria-hidden="true" className="size-4" />
				Kembali ke Jadwal
			</Link>

			<header className="space-y-2">
				<h1 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
					{title}
				</h1>
				<p className="text-sm leading-relaxed text-slate-600">{description}</p>
				<p className="text-sm font-medium text-slate-800">{info}</p>
			</header>

			{result ? (
				<section
					aria-live="polite"
					className="border-l-2 border-st-selesai-solid pl-4"
				>
					<p className="text-base font-semibold text-slate-900">
						{successTitle}
					</p>
					<p className="mt-1 text-sm text-slate-600 [overflow-wrap:anywhere]">
						{result.message || successFallback}
					</p>
					{result.data?.locationName && (
						<p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
							<MapPin aria-hidden="true" className="size-3.5 shrink-0" />
							<span className="[overflow-wrap:anywhere]">
								{result.data.locationName}
							</span>
						</p>
					)}
				</section>
			) : (
				<section className="space-y-3">
					<Button
						type="button"
						onClick={() => setIsModalOpen(true)}
						className="h-12 w-full rounded-xl bg-[#0517B0] text-base font-semibold text-white hover:bg-[#0517B0]/90"
					>
						{cta}
					</Button>
					<p className="text-center text-sm text-slate-500">{permissionNote}</p>
				</section>
			)}

			<details className="group border-t border-slate-200">
				<summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 [&::-webkit-details-marker]:hidden">
					Petunjuk presensi
					<span
						aria-hidden="true"
						className="text-slate-400 transition-transform group-open:rotate-180 motion-reduce:transition-none"
					>
						▾
					</span>
				</summary>
				<ul className="list-disc space-y-1.5 pb-3 pl-5 text-sm text-slate-600">
					{steps.map((s) => (
						<li key={s}>{s}</li>
					))}
				</ul>
			</details>

			<SelfieCheckinModal
				isOpen={isModalOpen}
				onClose={() => setIsModalOpen(false)}
				attendanceType={type}
				title={modalTitle}
				subtitle={modalSubtitle}
				studentName={user?.fullName || "Mahasiswa"}
				studentNim={user?.username || "-"}
				onSuccess={(data) => setResult(data as CheckinResult)}
			/>
		</div>
	);
}
