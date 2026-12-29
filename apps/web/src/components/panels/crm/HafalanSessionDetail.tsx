"use client";

import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";

export interface HafalanSessionItem {
	id: number;
	language: string;
	languageCustom?: string | null;
	vocabCount: number;
	sentenceCount: number;
	vocabList?: string[];
	sentenceList?: string[];
	notes?: string | null;
	date?: string | Date;
	createdAt: string | Date;
	createdByUser?: { fullName?: string; username?: string } | null;
}

interface LanguageOption {
	id: string;
	label: string;
	flag: string;
	badgeClass: string;
	pillClass: string;
}

const LANGUAGE_CONFIGS: Record<string, LanguageOption> = {
	inggris: {
		id: "inggris",
		label: "Bahasa Inggris",
		flag: "🇬🇧",
		badgeClass: "bg-blue-50 text-blue-700 border-blue-200/80",
		pillClass: "bg-blue-500",
	},
	mandarin: {
		id: "mandarin",
		label: "Bahasa Mandarin",
		flag: "🇨🇳",
		badgeClass: "bg-red-50 text-red-700 border-red-200/80",
		pillClass: "bg-red-500",
	},
	jepang: {
		id: "jepang",
		label: "Bahasa Jepang",
		flag: "🇯🇵",
		badgeClass: "bg-rose-50 text-rose-700 border-rose-200/80",
		pillClass: "bg-rose-500",
	},
	jerman: {
		id: "jerman",
		label: "Bahasa Jerman",
		flag: "🇩🇪",
		badgeClass: "bg-amber-50 text-amber-700 border-amber-200/80",
		pillClass: "bg-amber-500",
	},
	arab: {
		id: "arab",
		label: "Bahasa Arab",
		flag: "🇸🇦",
		badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
		pillClass: "bg-emerald-500",
	},
	korea: {
		id: "korea",
		label: "Bahasa Korea",
		flag: "🇰🇷",
		badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
		pillClass: "bg-indigo-500",
	},
	lainnya: {
		id: "lainnya",
		label: "Bahasa Lainnya",
		flag: "🌐",
		badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
		pillClass: "bg-slate-500",
	},
};

export function getLanguageLabel(session: {
	language?: string;
	languageCustom?: string | null;
}) {
	if (session.language?.toLowerCase() === "lainnya" && session.languageCustom) {
		return session.languageCustom;
	}
	const key = (session.language || "").toLowerCase().trim();
	return LANGUAGE_CONFIGS[key]?.label || session.language || "Bahasa Asing";
}

export function getLanguageFlag(language?: string) {
	const key = (language || "").toLowerCase().trim();
	return LANGUAGE_CONFIGS[key]?.flag || "🌐";
}

export function getLanguageBadgeClass(language?: string) {
	const key = (language || "").toLowerCase().trim();
	return (
		LANGUAGE_CONFIGS[key]?.badgeClass ||
		"bg-slate-50 text-slate-700 border-slate-200"
	);
}

export function HafalanSessionDetail({
	session: detailSession,
	onClose,
}: {
	session: HafalanSessionItem;
	onClose: () => void;
}) {
	const vocabList = Array.isArray(detailSession.vocabList)
		? detailSession.vocabList
		: [];
	const sentenceList = Array.isArray(detailSession.sentenceList)
		? detailSession.sentenceList
		: [];

	return (
		<Dialog open={!!detailSession} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="w-[95vw] sm:max-w-lg max-h-[85vh] max-h-[85dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl">
				<div className="shrink-0 p-4 pr-14 sm:p-6 sm:pr-14">
					<p className="text-sm text-slate-500">
						<span className="font-semibold text-slate-900">
							{getLanguageLabel(detailSession)}
						</span>
						{" · "}
						{new Date(
							detailSession.date || detailSession.createdAt,
						).toLocaleDateString("id-ID", {
							weekday: "short",
							day: "numeric",
							month: "short",
							year: "numeric",
						})}
					</p>
					<DialogTitle className="mt-1 text-lg font-bold text-slate-900">
						Setoran hafalan
					</DialogTitle>
					<DialogDescription className="mt-0.5 text-sm text-slate-500">
						Diverifikasi oleh{" "}
						<span className="font-semibold text-slate-900">
							{detailSession.createdByUser?.fullName ||
								detailSession.createdByUser?.username ||
								"Dosen PA"}
						</span>
					</DialogDescription>
				</div>

				<div className="flex-1 min-h-0 space-y-6 overflow-y-auto border-t border-slate-100 p-4 sm:p-6">
					<dl className="flex flex-wrap gap-x-10 gap-y-3">
						<div>
							<dt className="text-sm text-slate-500">Kosakata disetor</dt>
							<dd className="text-2xl font-bold tabular-nums text-slate-900">
								+{detailSession.vocabCount} kata
							</dd>
						</div>
						<div>
							<dt className="text-sm text-slate-500">Kalimat dipraktikkan</dt>
							<dd className="text-2xl font-bold tabular-nums text-slate-900">
								+{detailSession.sentenceCount} kalimat
							</dd>
						</div>
					</dl>

					{detailSession.notes && (
						<section>
							<h4 className="text-sm font-semibold text-slate-900">
								Catatan dan evaluasi dosen PA
							</h4>
							<p className="mt-1 text-sm italic text-slate-700">
								"{detailSession.notes}"
							</p>
						</section>
					)}

					<section>
						<h4 className="text-sm font-semibold text-slate-900">
							Kosakata yang disetor ({vocabList.length} kata)
						</h4>
						{vocabList.length > 0 ? (
							<ul className="mt-2 flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
								{vocabList.map((word, wIdx) => (
									<li
										key={wIdx}
										className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-sm text-slate-800"
									>
										{word}
									</li>
								))}
							</ul>
						) : (
							<p className="mt-1 text-sm text-slate-500">
								Sesi ini dicatat menggunakan input total kumulatif (+
								{detailSession.vocabCount} kata) oleh Dosen PA.
							</p>
						)}
					</section>

					{sentenceList.length > 0 && (
						<section>
							<h4 className="text-sm font-semibold text-slate-900">
								Kalimat yang dipraktikkan ({sentenceList.length})
							</h4>
							<ol className="mt-2 max-h-44 divide-y divide-slate-100 overflow-y-auto text-sm text-slate-700">
								{sentenceList.map((sentence, sIdx) => (
									<li
										key={sIdx}
										className="flex gap-2 py-2 first:pt-0 last:pb-0"
									>
										<span className="w-5 shrink-0 text-slate-400">
											{sIdx + 1}.
										</span>
										<span className="min-w-0 [overflow-wrap:anywhere]">
											{sentence}
										</span>
									</li>
								))}
							</ol>
						</section>
					)}
				</div>

				<DialogFooter className="m-0 shrink-0 rounded-none border-t border-slate-100 bg-white p-4 sm:px-6">
					<Button
						type="button"
						onClick={() => onClose()}
						className="h-11 w-full bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:w-auto sm:px-8"
					>
						Tutup
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
