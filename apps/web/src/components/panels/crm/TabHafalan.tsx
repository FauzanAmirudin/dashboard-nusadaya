"use client";

import { Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/eden";
import {
	getLanguageFlag,
	getLanguageLabel,
	HafalanSessionDetail,
	type HafalanSessionItem,
} from "./HafalanSessionDetail";

export type { HafalanSessionItem };

interface TabHafalanProps {
	studentId: number;
	paData: any;
	hafalanSessions?: HafalanSessionItem[];
	vocabLogs?: any[];
	crmState: any;
	canEdit: boolean;
	fetchCrmData: () => void | Promise<void>;
	fetchPaData?: () => void | Promise<void>;
	onUpdate: () => void;
	onUpdateField?: (field: string, value: any) => void;
}

export function TabHafalan({
	studentId,
	paData,
	hafalanSessions = [],
	vocabLogs = [],
	crmState,
	canEdit,
	fetchCrmData,
	fetchPaData,
	onUpdate,
	onUpdateField,
}: TabHafalanProps) {
	const crm = crmState?.crm;
	const [isVocabComplete, setIsVocabComplete] = useState(false);
	const [isLoading, setIsLoading] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const [selectedLanguageFilter, setSelectedLanguageFilter] = useState("all");
	const [detailSession, setDetailSession] = useState<HafalanSessionItem | null>(
		null,
	);

	useEffect(() => {
		if (crm) {
			setIsVocabComplete(!!crm.isVocabComplete);
		}
	}, [crm]);

	// Keputusan CRM yang berbeda dari hitungan PA (dispensasi); tidak ditimpa
	// sinkron hafalan PA sampai CRM mengubahnya lagi
	const isVocabManual = Boolean((crm as any)?.vocabOverrideBy);
	const targetVocab = paData?.vocabTarget || crmState?.pa?.vocabTarget || 500;

	// Calculate totals dynamically from modern hafalanSessions with legacy vocabLogs fallback
	const sessionWords = useMemo(() => {
		return hafalanSessions.reduce(
			(acc, s) => acc + (Number(s.vocabCount) || 0),
			0,
		);
	}, [hafalanSessions]);

	const legacyWords = useMemo(() => {
		return vocabLogs.reduce(
			(acc, log) => acc + (Number(log.addedWords) || 0),
			0,
		);
	}, [vocabLogs]);

	const totalVocab = sessionWords > 0 ? sessionWords : legacyWords;

	const vocabProgress = Math.min(
		Math.round((totalVocab / targetVocab) * 100),
		100,
	);
	const isVocabDone = totalVocab >= targetVocab;

	// Language Breakdown calculation
	const languageStats = useMemo(() => {
		const map = new Map<
			string,
			{ label: string; flag: string; count: number }
		>();
		for (const s of hafalanSessions) {
			const label = getLanguageLabel(s);
			const flag = getLanguageFlag(s.language);
			const existing = map.get(label) || { label, flag, count: 0 };
			existing.count += Number(s.vocabCount) || 0;
			map.set(label, existing);
		}
		return Array.from(map.values()).sort((a, b) => b.count - a.count);
	}, [hafalanSessions]);

	// Filtered & sorted sessions (Strictly sorted descending: newest first)
	const filteredSessions = useMemo(() => {
		return [...hafalanSessions]
			.filter((s) => {
				const label = getLanguageLabel(s).toLowerCase();
				const notes = (s.notes || "").toLowerCase();
				const examiner = (
					s.createdByUser?.fullName ||
					s.createdByUser?.username ||
					""
				).toLowerCase();
				const query = searchQuery.toLowerCase().trim();

				const matchesQuery =
					!query ||
					label.includes(query) ||
					notes.includes(query) ||
					examiner.includes(query);

				const matchesLang =
					selectedLanguageFilter === "all" ||
					s.language?.toLowerCase() === selectedLanguageFilter.toLowerCase();

				return matchesQuery && matchesLang;
			})
			.sort((a, b) => {
				const timeA = new Date(a.date || a.createdAt || 0).getTime();
				const timeB = new Date(b.date || b.createdAt || 0).getTime();
				if (timeB !== timeA) return timeB - timeA;
				return (Number(b.id) || 0) - (Number(a.id) || 0);
			});
	}, [hafalanSessions, searchQuery, selectedLanguageFilter]);

	// Real-time synchronization handler
	const handleRefreshAll = useCallback(async () => {
		try {
			await Promise.all([fetchCrmData(), fetchPaData?.()]);
		} catch {
			// polling senyap: gagal sesekali tidak perlu mengganggu pengguna
		}
	}, [fetchCrmData, fetchPaData]);

	// Auto-polling every 25 seconds when TabHafalan is active
	useEffect(() => {
		const interval = setInterval(() => {
			handleRefreshAll();
		}, 25000);
		return () => clearInterval(interval);
	}, [handleRefreshAll]);

	// Listen to real-time custom events when PA updates data
	useEffect(() => {
		const handleSyncEvent = (e: any) => {
			if (!e?.detail || e.detail.studentId === studentId) {
				handleRefreshAll();
			}
		};

		window.addEventListener("student-pa-hafalan-synced", handleSyncEvent);
		window.addEventListener("student-data-updated", handleSyncEvent);

		return () => {
			window.removeEventListener("student-pa-hafalan-synced", handleSyncEvent);
			window.removeEventListener("student-data-updated", handleSyncEvent);
		};
	}, [studentId, handleRefreshAll]);

	// Toggle ACC Vocab CRM handler
	const handleToggleSetujuiHafalan = async (targetValue: boolean) => {
		if (!canEdit) return;
		onUpdateField?.("isVocabComplete", targetValue);
		setIsVocabComplete(targetValue);
		setIsLoading(true);
		try {
			const { error } = await api.students[studentId.toString()].crm.patch({
				isVocabComplete: targetValue,
			});
			if (error)
				throw new Error(
					targetValue
						? "Gagal menyetujui hafalan"
						: "Gagal membatalkan persetujuan",
				);

			toast.success(
				targetValue
					? "Checklist Buku Hafalan berhasil disetujui (ACC CRM)!"
					: "Persetujuan checklist hafalan berhasil dibatalkan",
			);
			await Promise.all([fetchCrmData(), fetchPaData?.()]);
			onUpdate();
		} catch {
			onUpdateField?.("isVocabComplete", !targetValue);
			setIsVocabComplete(!targetValue);
			toast.error("Terjadi kesalahan saat memproses status hafalan");
		} finally {
			setIsLoading(false);
		}
	};

	const remaining = Math.max(targetVocab - totalVocab, 0);

	return (
		<div className="space-y-6">
			{/* Capaian kosakata + keputusan ACC */}
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5">
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<h3 className="text-base font-bold text-slate-900">
							Capaian Kosakata
						</h3>
					</div>
					<span
						className={`shrink-0 text-sm font-semibold ${isVocabComplete ? "text-emerald-700" : "text-amber-700"}`}
					>
						{isVocabComplete ? "Sudah ACC" : "Menunggu ACC"}
					</span>
				</div>

				<div>
					<div className="flex items-baseline justify-between gap-3">
						<p>
							<span className="text-3xl sm:text-4xl font-bold tabular-nums text-slate-900">
								{totalVocab.toLocaleString("id-ID")}
							</span>
							<span className="ml-1.5 text-sm text-slate-500">
								/ {targetVocab.toLocaleString("id-ID")} kata
							</span>
						</p>
						<span className="text-lg font-bold tabular-nums text-[#0517B0]">
							{vocabProgress}%
						</span>
					</div>
					<Progress
						value={vocabProgress}
						className="mt-3 h-2 bg-slate-100"
						indicatorClassName={isVocabDone ? "bg-emerald-500" : "bg-[#0517B0]"}
					/>
					{!isVocabDone && (
						<p className="mt-2 text-sm text-slate-600">
							Kurang {remaining.toLocaleString("id-ID")} kata lagi.
						</p>
					)}
				</div>

				<details>
					<summary className="flex min-h-11 cursor-pointer items-center rounded-sm text-sm font-semibold text-[#0517B0] outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40">
						Rincian per bahasa
					</summary>
					{languageStats.length > 0 ? (
						<ul className="mt-1 divide-y divide-slate-100">
							{languageStats.map((item) => (
								<li
									key={item.label}
									className="flex items-center justify-between gap-3 py-2 text-sm"
								>
									<span className="text-slate-800">
										{item.flag} {item.label}
									</span>
									<span className="font-semibold tabular-nums text-slate-900">
										{item.count} kata
									</span>
								</li>
							))}
						</ul>
					) : (
						<p className="mt-1 text-sm text-slate-500">
							Belum ada catatan setoran.
						</p>
					)}
				</details>

				{isVocabManual && (
					<p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
						{isVocabComplete
							? "Disetujui manual oleh tim CRM (dispensasi). Perubahan setoran di panel PA tidak mengubah status ini."
							: isVocabDone
								? "Target dari Dosen PA terpenuhi, tetapi tim CRM membatalkan persetujuan secara manual. Setujui kembali bila sudah sesuai."
								: "Status hafalan ditetapkan manual oleh tim CRM."}
					</p>
				)}

				<div className="border-t border-slate-100 pt-4">
					{isVocabComplete ? (
						<div className="flex justify-end">
							{canEdit && (
								<Button
									variant="outline"
									onClick={() => handleToggleSetujuiHafalan(false)}
									disabled={isLoading}
									className="h-11 border-slate-200 text-slate-700 text-sm font-semibold"
								>
									Batalkan ACC
								</Button>
							)}
						</div>
					) : (
						<div className="space-y-2">
							<Button
								disabled={!canEdit || isLoading}
								onClick={() => handleToggleSetujuiHafalan(true)}
								title={
									isVocabDone
										? undefined
										: "Target belum tercapai. ACC tetap bisa diberikan bila ada dispensasi dari tim CRM."
								}
								className="h-11 w-full sm:w-auto bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold"
							>
								{isLoading ? "Menyimpan..." : "Setujui Hafalan"}
							</Button>
						</div>
					)}
				</div>
			</section>

			{/* Riwayat setoran */}
			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="space-y-3 p-4 sm:p-6">
					<div className="flex items-start justify-between gap-3">
						<div className="min-w-0">
							<h3 className="text-base font-bold text-slate-900">
								Riwayat Setoran
							</h3>
							<p className="mt-0.5 text-sm text-slate-500">
								{hafalanSessions.length} sesi
							</p>
						</div>
					</div>

					{hafalanSessions.length > 0 && (
						<div className="relative w-full md:max-w-sm">
							<Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
							<Input
								placeholder="Cari bahasa atau catatan..."
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
								className="h-10 pl-9 text-base sm:text-sm bg-white border-slate-200"
							/>
							{searchQuery && (
								<button
									type="button"
									aria-label="Hapus pencarian"
									onClick={() => setSearchQuery("")}
									className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center text-slate-400 hover:text-slate-600"
								>
									<X className="w-4 h-4" />
								</button>
							)}
						</div>
					)}
				</div>

				<div className="max-h-[32rem] overflow-y-auto border-t border-slate-200">
					{filteredSessions.length > 0 && (
						<ul className="divide-y divide-slate-100">
							{filteredSessions.map((session, idx) => {
								const sessionDate = session.date || session.createdAt;
								const dateStr = sessionDate
									? new Date(sessionDate).toLocaleDateString("id-ID", {
											day: "numeric",
											month: "long",
											year: "numeric",
										})
									: "-";
								return (
									<li
										key={session.id || idx}
										className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
									>
										<div className="min-w-0">
											<p className="text-sm font-semibold text-slate-900">
												{getLanguageFlag(session.language)}{" "}
												{getLanguageLabel(session)}
												<span className="ml-2 font-normal text-slate-500">
													{dateStr}
												</span>
											</p>
											<p className="mt-0.5 text-sm text-slate-700">
												+{session.vocabCount || 0} kata
												{session.sentenceCount > 0
													? ` · +${session.sentenceCount} kalimat`
													: ""}
												<span className="text-slate-500">
													{" "}
													· Penguji{" "}
													{session.createdByUser?.fullName ||
														session.createdByUser?.username ||
														"Dosen PA"}
												</span>
											</p>
											{session.notes && (
												<p className="mt-0.5 text-xs italic text-slate-500 [overflow-wrap:anywhere]">
													"{session.notes}"
												</p>
											)}
										</div>
										<Button
											type="button"
											variant="outline"
											onClick={() => setDetailSession(session)}
											className="h-10 shrink-0 border-slate-200 text-sm font-semibold text-[#0517B0] hover:text-[#0517B0]"
										>
											Lihat detail
										</Button>
									</li>
								);
							})}
						</ul>
					)}

					{hafalanSessions.length === 0 && vocabLogs.length > 0 && (
						<ul className="divide-y divide-slate-100">
							{[...vocabLogs]
								.sort(
									(a, b) =>
										new Date(b.date || b.createdAt || 0).getTime() -
										new Date(a.date || a.createdAt || 0).getTime(),
								)
								.map((log) => (
									<li key={log.id} className="p-4 sm:px-6">
										<p className="text-sm font-semibold text-slate-900">
											+{log.addedWords} kata
											<span className="ml-2 font-normal text-slate-500">
												{new Date(log.date).toLocaleDateString("id-ID", {
													day: "numeric",
													month: "long",
													year: "numeric",
												})}
											</span>
										</p>
										{log.notes && (
											<p className="mt-0.5 text-xs italic text-slate-500">
												"{log.notes}"
											</p>
										)}
									</li>
								))}
						</ul>
					)}

					{filteredSessions.length === 0 && hafalanSessions.length > 0 && (
						<p className="p-8 text-center text-sm text-slate-500">
							Tidak ada setoran yang cocok dengan "{searchQuery}".
						</p>
					)}

					{hafalanSessions.length === 0 && vocabLogs.length === 0 && (
						<div className="p-8 text-center">
							<p className="text-sm font-semibold text-slate-700">
								Belum ada setoran hafalan.
							</p>
							<p className="mt-1 text-sm text-slate-500">
								Data muncul otomatis setelah Dosen PA mencatat sesi hafalan.
							</p>
						</div>
					)}
				</div>
			</section>

			{detailSession && (
				<HafalanSessionDetail
					session={detailSession}
					onClose={() => setDetailSession(null)}
				/>
			)}
		</div>
	);
}
