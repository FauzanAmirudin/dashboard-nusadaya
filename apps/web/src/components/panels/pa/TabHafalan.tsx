"use client";

import { Copy, Edit2, Search, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { HafalanFormState, HafalanSession } from "./types";

interface TabHafalanProps {
	studentId: number;
	hafalanSessions: HafalanSession[];
	targetVocab?: number;
	canEdit: boolean;
	isSaving: boolean;
	onAddHafalan: (form: HafalanFormState) => Promise<void>;
	onEditHafalan: (id: number, form: HafalanFormState) => Promise<void>;
	onDeleteHafalan: (id: number) => Promise<void>;
	onUpdateTargetVocab?: (newTarget: number) => Promise<void>;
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
		badgeClass: "bg-white text-slate-900 border-slate-200",
		pillClass: "bg-slate-500",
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
		badgeClass: "bg-white text-slate-900 border-slate-200",
		pillClass: "bg-slate-500",
	},
	arab: {
		id: "arab",
		label: "Bahasa Arab",
		flag: "🇸🇦",
		badgeClass: "bg-white text-slate-900 border-slate-200",
		pillClass: "bg-slate-500",
	},
	korea: {
		id: "korea",
		label: "Bahasa Korea",
		flag: "🇰🇷",
		badgeClass: "bg-white text-slate-900 border-slate-200",
		pillClass: "bg-slate-500",
	},
	lainnya: {
		id: "lainnya",
		label: "Bahasa Lainnya",
		flag: "🌐",
		badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
		pillClass: "bg-slate-500",
	},
};

const QUICK_EVALUATION_TAGS = [
	"⭐ Sangat Lancar",
	"👍 Cukup Lancar",
	"🗣️ Pelafalan Bagus",
	"🔄 Butuh Pengulangan",
	"📚 Kosakata Bertambah",
	"⚡ Respon Cepat",
];

function getLanguageLabel(session: HafalanSession): string {
	if (session.language === "lainnya" && session.languageCustom) {
		return session.languageCustom;
	}
	const key = (session.language || "").toLowerCase().trim();
	return LANGUAGE_CONFIGS[key]?.label ?? session.language;
}

function getLanguageFlag(language: string): string {
	const key = (language || "").toLowerCase().trim();
	return LANGUAGE_CONFIGS[key]?.flag ?? "🌐";
}

const INITIAL_FORM: HafalanFormState = {
	language: "inggris",
	languageCustom: "",
	vocabCount: 0,
	sentenceCount: 0,
	vocabList: [],
	sentenceList: [],
	notes: "",
	date: new Date().toISOString().split("T")[0],
};

const segmentClass = (active: boolean) =>
	`min-h-11 rounded-md px-3 font-medium transition-colors sm:min-h-8 ${
		active
			? "bg-white text-slate-900 shadow-xs"
			: "text-slate-600 hover:text-slate-900"
	}`;

export function TabHafalan({
	studentId,
	hafalanSessions,
	targetVocab = 500,
	canEdit,
	isSaving,
	onAddHafalan,
	onEditHafalan,
	onDeleteHafalan,
	onUpdateTargetVocab,
}: TabHafalanProps) {
	// Form state
	const [form, setForm] = useState<HafalanFormState>(INITIAL_FORM);
	const [inputVocab, setInputVocab] = useState("");
	const [inputSentence, setInputSentence] = useState("");
	const [isFormOpen, setIsFormOpen] = useState(false);
	const [isEditing, setIsEditing] = useState(false);
	const [editingId, setEditingId] = useState<number | null>(null);

	// Dedicated "Input Total Jumlah Hafalan" Quick Modal
	const [isQuickTotalModalOpen, setIsQuickTotalModalOpen] = useState(false);
	const [quickTotalMode, setQuickTotalMode] = useState<"add" | "set">("add");
	const [quickTotalForm, setQuickTotalForm] = useState({
		language: "inggris",
		languageCustom: "",
		vocabCount: 50,
		sentenceCount: 0,
		date: new Date().toISOString().split("T")[0],
		notes: "",
	});

	// Input modes (tag vs direct number) for standard form
	const [vocabInputMode, setVocabInputMode] = useState<"tag" | "number">("tag");
	const [sentenceInputMode, setSentenceInputMode] = useState<"tag" | "number">(
		"tag",
	);

	// Batch Paste Modal
	const [isBatchPasteOpen, setIsBatchPasteOpen] = useState(false);
	const [showNotes, setShowNotes] = useState(false);
	const [batchPasteText, setBatchPasteText] = useState("");

	// Edit Target Modal
	const [isTargetModalOpen, setIsTargetModalOpen] = useState(false);
	const [tempTarget, setTempTarget] = useState(targetVocab);

	// Filters & Search
	const [searchQuery, setSearchQuery] = useState("");
	const [selectedLanguage, setSelectedLanguage] = useState<string>("all");
	const [sortBy, setSortBy] = useState<"newest" | "oldest" | "most_vocab">(
		"newest",
	);

	// Delete & Detail Dialogs
	const [deleteId, setDeleteId] = useState<number | null>(null);
	const [viewSessionDetail, setViewSessionDetail] =
		useState<HafalanSession | null>(null);
	const [detailSearchQuery, setDetailSearchQuery] = useState("");

	// Clipboard state
	const [copiedSessionId, setCopiedSessionId] = useState<number | null>(null);

	// Aggregated Metrics
	const totalVocab = useMemo(
		() =>
			hafalanSessions.reduce((acc, s) => acc + (Number(s.vocabCount) || 0), 0),
		[hafalanSessions],
	);

	const totalSentence = useMemo(
		() =>
			hafalanSessions.reduce(
				(acc, s) => acc + (Number(s.sentenceCount) || 0),
				0,
			),
		[hafalanSessions],
	);

	const progressPercentage = useMemo(() => {
		if (!targetVocab || targetVocab <= 0) return 0;
		return Math.min(100, Math.round((totalVocab / targetVocab) * 100));
	}, [totalVocab, targetVocab]);

	// Language Breakdown stats
	const languageStats = useMemo(() => {
		const map: Record<string, { label: string; count: number; flag: string }> =
			{};
		for (const s of hafalanSessions) {
			const label = getLanguageLabel(s);
			const flag = getLanguageFlag(s.language);
			if (!map[label]) {
				map[label] = { label, count: 0, flag };
			}
			map[label].count += Number(s.vocabCount) || 0;
		}
		return Object.values(map).sort((a, b) => b.count - a.count);
	}, [hafalanSessions]);

	// Latest session
	const latestSession = useMemo(() => {
		if (hafalanSessions.length === 0) return null;
		return [...hafalanSessions].sort(
			(a, b) =>
				new Date(b.date || b.createdAt).getTime() -
				new Date(a.date || a.createdAt).getTime(),
		)[0];
	}, [hafalanSessions]);

	// Filtered & Sorted Sessions
	const filteredSessions = useMemo(() => {
		let list = [...hafalanSessions];

		// Language filter
		if (selectedLanguage !== "all") {
			list = list.filter((s) => s.language === selectedLanguage);
		}

		// Search Query
		if (searchQuery.trim()) {
			const q = searchQuery.toLowerCase().trim();
			list = list.filter((s) => {
				const langName = getLanguageLabel(s).toLowerCase();
				const notes = (s.notes || "").toLowerCase();
				const recordedBy = (s.createdByUser?.fullName || "").toLowerCase();
				const hasInVocab = Array.isArray(s.vocabList)
					? s.vocabList.some((w) => String(w).toLowerCase().includes(q))
					: false;
				const hasInSentence = Array.isArray(s.sentenceList)
					? s.sentenceList.some((st) => String(st).toLowerCase().includes(q))
					: false;

				return (
					langName.includes(q) ||
					notes.includes(q) ||
					recordedBy.includes(q) ||
					hasInVocab ||
					hasInSentence
				);
			});
		}

		// Sort
		list.sort((a, b) => {
			if (sortBy === "oldest") {
				return (
					new Date(a.date || a.createdAt).getTime() -
					new Date(b.date || b.createdAt).getTime()
				);
			}
			if (sortBy === "most_vocab") {
				return (b.vocabCount || 0) - (a.vocabCount || 0);
			}
			// default newest
			return (
				new Date(b.date || b.createdAt).getTime() -
				new Date(a.date || a.createdAt).getTime()
			);
		});

		return list;
	}, [hafalanSessions, selectedLanguage, searchQuery, sortBy]);

	// Tag Handlers
	const handleAddVocabTag = (text: string) => {
		if (!text.trim()) return;
		const rawWords = text
			.split(/[,;\n]+/)
			.map((w) => w.replace(/^[\d+.\-•*)\s]+/, "").trim())
			.filter(Boolean);
		if (rawWords.length === 0) return;

		setForm((prev) => {
			const currentList = prev.vocabList || [];
			const merged = [...currentList, ...rawWords];
			return {
				...prev,
				vocabList: merged,
				vocabCount: merged.length,
			};
		});
		setInputVocab("");
	};

	const handleRemoveVocabTag = (index: number) => {
		setForm((prev) => {
			const currentList = prev.vocabList || [];
			const nextList = currentList.filter((_, i) => i !== index);
			return {
				...prev,
				vocabList: nextList,
				vocabCount: nextList.length,
			};
		});
	};

	const handleAddSentenceTag = (text: string) => {
		const clean = text.trim();
		if (!clean) return;

		setForm((prev) => {
			const currentList = prev.sentenceList || [];
			const merged = [...currentList, clean];
			return {
				...prev,
				sentenceList: merged,
				sentenceCount: merged.length,
			};
		});
		setInputSentence("");
	};

	const handleRemoveSentenceTag = (index: number) => {
		setForm((prev) => {
			const currentList = prev.sentenceList || [];
			const nextList = currentList.filter((_, i) => i !== index);
			return {
				...prev,
				sentenceList: nextList,
				sentenceCount: nextList.length,
			};
		});
	};

	// Batch Paste Execute
	const handleApplyBatchPaste = () => {
		if (!batchPasteText.trim()) return;
		const lines = batchPasteText
			.split(/\r?\n|[,;]+/)
			.map((w) => w.replace(/^[\d+.\-•*)\s]+/, "").trim())
			.filter((w) => w.length > 0);

		if (lines.length === 0) {
			toast.error("Tidak ada kata yang valid untuk ditambahkan");
			return;
		}

		setForm((prev) => {
			const current = prev.vocabList || [];
			const merged = [...current, ...lines];
			return {
				...prev,
				vocabList: merged,
				vocabCount: merged.length,
			};
		});

		toast.success(`Berhasil menambahkan ${lines.length} kosakata ke daftar`);
		setBatchPasteText("");
		setIsBatchPasteOpen(false);
	};

	// Quick evaluation append
	const handleAppendNoteTag = (evalTag: string) => {
		setForm((prev) => {
			const current = prev.notes ? prev.notes.trim() : "";
			const separator = current ? " | " : "";
			return {
				...prev,
				notes: `${current}${separator}${evalTag}`,
			};
		});
	};

	// Submit Standard Form (Add or Edit)
	const handleSubmit = async () => {
		if (form.language === "lainnya" && !form.languageCustom.trim()) {
			toast.error("Nama bahasa kustom wajib diisi");
			return;
		}

		// Flush any pending tag inputs
		const pendingVocab = inputVocab.trim();
		const finalVocabList = pendingVocab
			? [
					...(form.vocabList || []),
					...pendingVocab
						.split(/[,;\n]+/)
						.map((w) => w.replace(/^[\d+.\-•*)\s]+/, "").trim())
						.filter(Boolean),
				]
			: form.vocabList || [];

		const pendingSentence = inputSentence.trim();
		const finalSentenceList = pendingSentence
			? [...(form.sentenceList || []), pendingSentence]
			: form.sentenceList || [];

		let vCount = Number(form.vocabCount) || 0;
		if (vocabInputMode === "tag" || vCount <= 0) {
			vCount = finalVocabList.length > 0 ? finalVocabList.length : vCount;
		}

		let sCount = Number(form.sentenceCount) || 0;
		if (sentenceInputMode === "tag" || sCount <= 0) {
			sCount = finalSentenceList.length > 0 ? finalSentenceList.length : sCount;
		}

		if (vCount <= 0 && sCount <= 0) {
			toast.error(
				"Silakan masukkan jumlah atau daftar kosakata/kalimat yang dihafal",
			);
			return;
		}

		const payload: HafalanFormState = {
			...form,
			vocabCount: vCount,
			sentenceCount: sCount,
			vocabList: finalVocabList,
			sentenceList: finalSentenceList,
			notes: form.notes ? form.notes.trim() : undefined,
		};

		if (isEditing && editingId) {
			await onEditHafalan(editingId, payload);
			setIsEditing(false);
			setEditingId(null);
		} else {
			await onAddHafalan(payload);
		}

		setForm(INITIAL_FORM);
		setInputVocab("");
		setInputSentence("");
		setIsFormOpen(false);
	};

	// Submit Dedicated "Input Total Jumlah Hafalan" Quick Modal
	const handleQuickTotalSubmit = async () => {
		if (
			quickTotalForm.language === "lainnya" &&
			!quickTotalForm.languageCustom.trim()
		) {
			toast.error("Nama bahasa kustom wajib diisi");
			return;
		}

		const inputVal = Number(quickTotalForm.vocabCount) || 0;
		if (inputVal <= 0) {
			toast.error("Masukkan jumlah kosakata yang valid (lebih dari 0)");
			return;
		}

		let actualDelta = inputVal;
		let notesText = quickTotalForm.notes ? quickTotalForm.notes.trim() : "";

		if (quickTotalMode === "set") {
			// Mode setel total akumulasi: target total akhir = inputVal
			// actual delta = inputVal - totalVocab
			actualDelta = inputVal - totalVocab;
			if (actualDelta <= 0) {
				toast.error(
					`Total saat ini sudah ${totalVocab} kata. Masukkan angka target akumulasi yang lebih besar dari ${totalVocab}.`,
				);
				return;
			}
			const adjustmentNote = `[Penyesuaian Total Akumulasi ke ${inputVal} kata]`;
			notesText = notesText ? `${adjustmentNote} ${notesText}` : adjustmentNote;
		}

		const payload: HafalanFormState = {
			language: quickTotalForm.language,
			languageCustom:
				quickTotalForm.language === "lainnya"
					? quickTotalForm.languageCustom.trim()
					: "",
			vocabCount: actualDelta,
			sentenceCount: Number(quickTotalForm.sentenceCount) || 0,
			vocabList: [],
			sentenceList: [],
			notes: notesText || undefined,
			date: quickTotalForm.date,
		};

		await onAddHafalan(payload);
		setIsQuickTotalModalOpen(false);

		// Reset quick total form
		setQuickTotalForm({
			language: "inggris",
			languageCustom: "",
			vocabCount: 50,
			sentenceCount: 0,
			date: new Date().toISOString().split("T")[0],
			notes: "",
		});
	};

	const startEdit = (session: HafalanSession) => {
		setIsEditing(true);
		setIsFormOpen(true);
		setEditingId(session.id);
		setForm({
			language: session.language,
			languageCustom: session.languageCustom ?? "",
			vocabCount: session.vocabCount,
			sentenceCount: session.sentenceCount,
			vocabList: Array.isArray(session.vocabList) ? [...session.vocabList] : [],
			sentenceList: Array.isArray(session.sentenceList)
				? [...session.sentenceList]
				: [],
			notes: session.notes ?? "",
			date: new Date(session.date || session.createdAt)
				.toISOString()
				.split("T")[0],
		});
		setVocabInputMode(
			Array.isArray(session.vocabList) && session.vocabList.length > 0
				? "tag"
				: "number",
		);
		setSentenceInputMode(
			Array.isArray(session.sentenceList) && session.sentenceList.length > 0
				? "tag"
				: "number",
		);
		setInputVocab("");
		setInputSentence("");

		// Scroll to form smoothly
		window.scrollTo({ top: 350, behavior: "smooth" });
	};

	const cancelEdit = () => {
		setShowNotes(false);
		setIsEditing(false);
		setEditingId(null);
		setForm(INITIAL_FORM);
		setInputVocab("");
		setInputSentence("");
		setIsFormOpen(false);
	};

	// Copy single session words
	const handleCopySessionWords = (session: HafalanSession) => {
		const words = Array.isArray(session.vocabList) ? session.vocabList : [];
		if (words.length === 0) {
			toast.info("Tidak ada daftar kata untuk disalin");
			return;
		}
		navigator.clipboard.writeText(words.join(", "));
		setCopiedSessionId(session.id);
		setTimeout(() => setCopiedSessionId(null), 2000);
		toast.success(`${words.length} kosakata berhasil disalin ke clipboard`);
	};

	// Computed projected total for quick modal preview
	const projectedQuickTotal = useMemo(() => {
		const val = Number(quickTotalForm.vocabCount) || 0;
		if (quickTotalMode === "set") {
			return Math.max(val, totalVocab);
		}
		return totalVocab + val;
	}, [quickTotalForm.vocabCount, quickTotalMode, totalVocab]);

	const projectedPercentage = useMemo(() => {
		if (!targetVocab || targetVocab <= 0) return 0;
		return Math.min(100, Math.round((projectedQuickTotal / targetVocab) * 100));
	}, [projectedQuickTotal, targetVocab]);

	const quickLabel = "text-sm font-medium text-slate-700";
	const quickField =
		"h-11 w-full rounded-lg border-slate-200 bg-white text-base sm:h-10 sm:text-sm";

	const rowActionClass =
		"inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 md:h-9 text-slate-700 hover:bg-slate-50";

	return (
		<div className="space-y-6">
			{/* ─── 1. TARGET & RINGKASAN HAFALAN ─── */}
			<section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
				<div className="flex items-baseline justify-between gap-3">
					<h3 className="text-base font-semibold text-slate-900">
						Target hafalan
					</h3>
					{canEdit && onUpdateTargetVocab && (
						<button
							type="button"
							onClick={() => {
								setTempTarget(targetVocab);
								setIsTargetModalOpen(true);
							}}
							className="-my-3 inline-flex min-h-11 shrink-0 items-center text-sm text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 sm:min-h-9"
						>
							Atur target
						</button>
					)}
				</div>

				<div>
					<p className="flex flex-wrap items-baseline gap-x-1.5">
						<span className="text-3xl font-bold tabular-nums tracking-tight text-slate-900">
							{totalVocab.toLocaleString("id-ID")}
						</span>
						<span className="text-base text-slate-500">
							/ {targetVocab.toLocaleString("id-ID")} kata
						</span>
					</p>
					<p className="mt-0.5 text-sm text-slate-600">
						{totalVocab >= targetVocab
							? "Target tercapai · checklist CRM terpenuhi"
							: `${progressPercentage}% · kurang ${(targetVocab - totalVocab).toLocaleString("id-ID")} kata`}
					</p>
					<Progress
						value={progressPercentage}
						aria-label={`${progressPercentage}% dari target hafalan`}
						className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"
						indicatorClassName="bg-slate-900"
					/>
				</div>

				<p className="text-sm text-slate-600">
					<span className="font-semibold text-slate-900 tabular-nums">
						{totalSentence.toLocaleString("id-ID")}
					</span>{" "}
					kalimat · rata-rata{" "}
					<span className="font-semibold text-slate-900 tabular-nums">
						{hafalanSessions.length > 0
							? (totalSentence / hafalanSessions.length).toLocaleString(
									"id-ID",
									{ minimumFractionDigits: 1, maximumFractionDigits: 1 },
								)
							: "0"}
					</span>{" "}
					per sesi ·{" "}
					<span className="font-semibold text-slate-900 tabular-nums">
						{hafalanSessions.length}
					</span>{" "}
					sesi
				</p>

				<p className="text-sm text-slate-600">
					<span className="font-medium text-slate-900">Bahasa: </span>
					{languageStats.length > 0
						? languageStats
								.map((item) => `${item.flag} ${item.label} (${item.count})`)
								.join(" · ")
						: "Belum ada setoran"}
				</p>
			</section>

			{/* ─── 2. SETORAN HAFALAN: JUDUL, FILTER & AKSI ─── */}
			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
					<div className="min-w-0">
						<h3 className="text-base font-semibold text-slate-900">
							Setoran hafalan
						</h3>
						<p className="mt-0.5 text-sm text-slate-500 tabular-nums">
							{hafalanSessions.length} sesi ·{" "}
							{totalVocab.toLocaleString("id-ID")} kata ·{" "}
							{totalSentence.toLocaleString("id-ID")} kalimat
						</p>
					</div>
					{canEdit && !isFormOpen && (
						<Button
							type="button"
							onClick={() => setIsFormOpen(true)}
							className="h-11 w-full rounded-lg bg-[#0517B0] px-4 text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:h-9 sm:w-auto"
						>
							Tambah hafalan
						</Button>
					)}
				</div>

				{hafalanSessions.length > 0 && (
					<div className="flex flex-col gap-2 px-4 pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:px-6">
						<div className="relative sm:min-w-56 sm:flex-1">
							<Search
								className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
								aria-hidden="true"
							/>
							<Input
								aria-label="Cari setoran"
								placeholder="Cari kata, kalimat, catatan"
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
								className="h-11 rounded-lg border-slate-200 bg-white pl-9 text-base sm:h-9 sm:text-sm"
							/>
							{searchQuery && (
								<button
									type="button"
									onClick={() => setSearchQuery("")}
									aria-label="Hapus pencarian"
									className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center text-slate-400 hover:text-slate-600"
								>
									<X className="h-3.5 w-3.5" />
								</button>
							)}
						</div>
						<div className="grid grid-cols-2 gap-2 sm:flex">
							<Select
								value={selectedLanguage}
								onValueChange={(val) => setSelectedLanguage(val || "all")}
							>
								<SelectTrigger
									aria-label="Bahasa"
									className="h-11 w-full min-w-0 rounded-lg border-slate-200 bg-white text-sm sm:h-9 sm:w-40"
								>
									<SelectValue placeholder="Semua bahasa" className="min-w-0">
										<span className="truncate">
											{selectedLanguage === "all"
												? "Semua bahasa"
												: selectedLanguage.charAt(0).toUpperCase() +
													selectedLanguage.slice(1)}
										</span>
									</SelectValue>
								</SelectTrigger>
								<SelectContent className="w-auto min-w-(--anchor-width)">
									<SelectItem value="all">Semua bahasa</SelectItem>
									<SelectItem value="inggris">🇬🇧 Inggris</SelectItem>
									<SelectItem value="mandarin">🇨🇳 Mandarin</SelectItem>
									<SelectItem value="jepang">🇯🇵 Jepang</SelectItem>
									<SelectItem value="jerman">🇩🇪 Jerman</SelectItem>
									<SelectItem value="arab">🇸🇦 Arab</SelectItem>
									<SelectItem value="korea">🇰🇷 Korea</SelectItem>
									<SelectItem value="lainnya">🌐 Lainnya</SelectItem>
								</SelectContent>
							</Select>
							<Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
								<SelectTrigger
									aria-label="Urutkan"
									className="h-11 w-full min-w-0 rounded-lg border-slate-200 bg-white text-sm sm:h-9 sm:w-40"
								>
									<SelectValue placeholder="Urutkan" className="min-w-0">
										<span className="truncate">
											{sortBy === "oldest"
												? "Terlama"
												: sortBy === "most_vocab"
													? "Kata terbanyak"
													: "Terbaru"}
										</span>
									</SelectValue>
								</SelectTrigger>
								<SelectContent className="w-auto min-w-(--anchor-width)">
									<SelectItem value="newest">Terbaru</SelectItem>
									<SelectItem value="oldest">Terlama</SelectItem>
									<SelectItem value="most_vocab">Kata terbanyak</SelectItem>
								</SelectContent>
							</Select>
						</div>
						{(searchQuery || selectedLanguage !== "all") && (
							<button
								type="button"
								onClick={() => {
									setSearchQuery("");
									setSelectedLanguage("all");
								}}
								className="inline-flex min-h-11 items-center self-start text-sm text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 sm:min-h-9 sm:self-auto"
							>
								Reset
							</button>
						)}
					</div>
				)}

				{/* ─── 3. COLLAPSIBLE INPUT / EDIT FORM (DETAILED TAG FORM) ─── */}
				{canEdit && isFormOpen && (
					<div className="space-y-6 border-t border-slate-100 p-4 sm:p-6">
						<div className="flex items-center justify-between gap-3">
							<h3 className="text-base font-semibold text-slate-900">
								{isEditing ? "Ubah setoran" : "Catat setoran"}
							</h3>
							<button
								type="button"
								onClick={cancelEdit}
								className="-my-2 inline-flex min-h-11 items-center px-2 text-sm text-slate-500 hover:text-slate-900 sm:min-h-9"
							>
								Tutup
							</button>
						</div>

						{/* Date & Language Selection */}
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
							<div>
								<Label
									htmlFor="hafalan-date"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Tanggal <span className="text-rose-500">*</span>
								</Label>
								<Input
									id="hafalan-date"
									type="date"
									className="h-11 rounded-lg border-slate-200 bg-white text-base sm:h-10 sm:text-sm"
									value={form.date || new Date().toISOString().split("T")[0]}
									onChange={(e) =>
										setForm((p) => ({ ...p, date: e.target.value }))
									}
								/>
							</div>

							<div>
								<Label className="mb-1.5 block text-sm font-medium text-slate-700">
									Bahasa <span className="text-rose-500">*</span>
								</Label>
								<Select
									value={form.language}
									onValueChange={(val) =>
										setForm((p) => ({
											...p,
											language: val ?? "inggris",
											languageCustom: val === "lainnya" ? p.languageCustom : "",
										}))
									}
								>
									<SelectTrigger className="h-11 w-full rounded-lg border-slate-200 bg-white text-base sm:h-10 sm:text-sm">
										<SelectValue placeholder="Pilih Bahasa">
											<span className="flex items-center gap-2">
												<span>{getLanguageFlag(form.language)}</span>
												<span>
													{LANGUAGE_CONFIGS[form.language]?.label ||
														form.language}
												</span>
											</span>
										</SelectValue>
									</SelectTrigger>
									<SelectContent className="w-auto min-w-(--anchor-width)">
										<SelectItem value="inggris">
											🇬🇧 Bahasa Inggris (English)
										</SelectItem>
										<SelectItem value="mandarin">
											🇨🇳 Bahasa Mandarin (中文)
										</SelectItem>
										<SelectItem value="jepang">
											🇯🇵 Bahasa Jepang (日本語)
										</SelectItem>
										<SelectItem value="jerman">
											🇩🇪 Bahasa Jerman (Deutsch)
										</SelectItem>
										<SelectItem value="arab">
											🇸🇦 Bahasa Arab (العربية)
										</SelectItem>
										<SelectItem value="korea">
											🇰🇷 Bahasa Korea (한국어)
										</SelectItem>
										<SelectItem value="lainnya">
											🌐 Bahasa Lainnya...
										</SelectItem>
									</SelectContent>
								</Select>
							</div>

							{form.language === "lainnya" && (
								<div className="sm:col-span-2 lg:col-span-1">
									<Label
										htmlFor="hafalan-language-custom"
										className="mb-1.5 block text-sm font-medium text-slate-700"
									>
										Nama bahasa <span className="text-rose-500">*</span>
									</Label>
									<Input
										id="hafalan-language-custom"
										placeholder="Contoh: Prancis"
										className="h-11 rounded-lg border-slate-200 bg-white text-base sm:h-10 sm:text-sm"
										value={form.languageCustom}
										onChange={(e) =>
											setForm((p) => ({
												...p,
												languageCustom: e.target.value,
											}))
										}
									/>
								</div>
							)}
						</div>

						{/* ─── KOSAKATA INPUT SECTION ─── */}
						<div className="space-y-3">
							<div className="flex items-center justify-between gap-3">
								<h4 className="text-sm font-semibold text-slate-900">
									Kosakata
								</h4>
								<div className="inline-flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-sm">
									<button
										type="button"
										onClick={() => setVocabInputMode("tag")}
										className={segmentClass(vocabInputMode === "tag")}
									>
										Per kata
									</button>
									<button
										type="button"
										onClick={() => setVocabInputMode("number")}
										className={segmentClass(vocabInputMode === "number")}
									>
										Jumlah
									</button>
								</div>
							</div>

							{vocabInputMode === "tag" ? (
								<div className="space-y-3">
									<div className="flex gap-2">
										<Input
											aria-label="Kosakata"
											placeholder="Ketik kata"
											value={inputVocab}
											onChange={(e) => setInputVocab(e.target.value)}
											onKeyDown={(e) => {
												if (e.key === "Enter" || e.key === ",") {
													e.preventDefault();
													handleAddVocabTag(inputVocab);
												}
											}}
											className="h-11 min-w-0 rounded-lg bg-white text-base sm:h-10 sm:text-sm"
										/>
										<Button
											type="button"
											variant="outline"
											onClick={() => handleAddVocabTag(inputVocab)}
											disabled={!inputVocab.trim()}
											className="h-11 shrink-0 rounded-lg border-slate-200 px-4 text-sm font-medium sm:h-10"
										>
											Tambah
										</Button>
									</div>

									{(form.vocabList || []).length > 0 && (
										<div className="space-y-2">
											<div className="flex items-center justify-between text-sm text-slate-500">
												<span>
													<strong className="font-semibold text-slate-900">
														{(form.vocabList || []).length}
													</strong>{" "}
													kata
												</span>
												<button
													type="button"
													onClick={() =>
														setForm((p) => ({
															...p,
															vocabList: [],
															vocabCount: 0,
														}))
													}
													className="-my-2 inline-flex min-h-11 items-center text-rose-700 hover:underline sm:min-h-8"
												>
													Hapus semua
												</button>
											</div>
											<div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
												{(form.vocabList || []).map((word, idx) => (
													<span
														key={idx}
														className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white py-0.5 pr-0.5 pl-2.5 text-sm text-slate-900"
													>
														<span>{word}</span>
														<button
															type="button"
															onClick={() => handleRemoveVocabTag(idx)}
															aria-label={`Hapus kata ${word}`}
															className="inline-flex size-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
														>
															<X className="h-3 w-3" />
														</button>
													</span>
												))}
											</div>
										</div>
									)}

									<button
										type="button"
										onClick={() => setIsBatchPasteOpen(true)}
										className="-my-2 inline-flex min-h-11 items-center text-sm text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 sm:min-h-8"
									>
										Tempel banyak kata
									</button>
								</div>
							) : (
								<div className="flex items-center gap-3">
									<Input
										id="hafalan-vocab-count"
										type="number"
										min={0}
										placeholder="25"
										value={form.vocabCount || ""}
										onChange={(e) =>
											setForm((p) => ({
												...p,
												vocabCount: Number(e.target.value) || 0,
											}))
										}
										className="h-11 w-28 rounded-lg bg-white text-base sm:h-10 sm:text-sm"
									/>
									<Label
										htmlFor="hafalan-vocab-count"
										className="text-sm font-normal text-slate-600"
									>
										kata dihafal
									</Label>
								</div>
							)}
						</div>

						{/* ─── KALIMAT INPUT SECTION ─── */}
						<div className="space-y-3">
							<div className="flex items-center justify-between gap-3">
								<h4 className="text-sm font-semibold text-slate-900">
									Kalimat
								</h4>
								<div className="inline-flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-sm">
									<button
										type="button"
										onClick={() => setSentenceInputMode("tag")}
										className={segmentClass(sentenceInputMode === "tag")}
									>
										Per kalimat
									</button>
									<button
										type="button"
										onClick={() => setSentenceInputMode("number")}
										className={segmentClass(sentenceInputMode === "number")}
									>
										Jumlah
									</button>
								</div>
							</div>

							{sentenceInputMode === "tag" ? (
								<div className="space-y-3">
									<div className="flex gap-2">
										<Input
											aria-label="Kalimat"
											placeholder="Ketik kalimat"
											value={inputSentence}
											onChange={(e) => setInputSentence(e.target.value)}
											onKeyDown={(e) => {
												if (e.key === "Enter") {
													e.preventDefault();
													handleAddSentenceTag(inputSentence);
												}
											}}
											className="h-11 min-w-0 rounded-lg bg-white text-base sm:h-10 sm:text-sm"
										/>
										<Button
											type="button"
											variant="outline"
											onClick={() => handleAddSentenceTag(inputSentence)}
											disabled={!inputSentence.trim()}
											className="h-11 shrink-0 rounded-lg border-slate-200 px-4 text-sm font-medium sm:h-10"
										>
											Tambah
										</Button>
									</div>

									{(form.sentenceList || []).length > 0 && (
										<div className="space-y-2">
											<div className="flex items-center justify-between text-sm text-slate-500">
												<span>
													<strong className="font-semibold text-slate-900">
														{(form.sentenceList || []).length}
													</strong>{" "}
													kalimat
												</span>
												<button
													type="button"
													onClick={() =>
														setForm((p) => ({
															...p,
															sentenceList: [],
															sentenceCount: 0,
														}))
													}
													className="-my-2 inline-flex min-h-11 items-center text-rose-700 hover:underline sm:min-h-8"
												>
													Hapus semua
												</button>
											</div>
											<ol className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
												{(form.sentenceList || []).map((sentence, idx) => (
													<li
														key={idx}
														className="flex items-start justify-between gap-2 py-1 pr-1 pl-3 text-sm text-slate-800"
													>
														<span className="min-w-0 py-1.5 leading-relaxed break-words">
															<span className="mr-1.5 text-slate-400 tabular-nums">
																{idx + 1}.
															</span>
															{sentence}
														</span>
														<button
															type="button"
															onClick={() => handleRemoveSentenceTag(idx)}
															aria-label={`Hapus kalimat ${idx + 1}`}
															className="inline-flex size-9 shrink-0 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
														>
															<X className="h-3.5 w-3.5" />
														</button>
													</li>
												))}
											</ol>
										</div>
									)}
								</div>
							) : (
								<div className="flex items-center gap-3">
									<Input
										id="hafalan-sentence-count"
										type="number"
										min={0}
										placeholder="5"
										value={form.sentenceCount || ""}
										onChange={(e) =>
											setForm((p) => ({
												...p,
												sentenceCount: Number(e.target.value) || 0,
											}))
										}
										className="h-11 w-28 rounded-lg bg-white text-base sm:h-10 sm:text-sm"
									/>
									<Label
										htmlFor="hafalan-sentence-count"
										className="text-sm font-normal text-slate-600"
									>
										kalimat dipraktikkan
									</Label>
								</div>
							)}
						</div>

						{/* ─── EVALUATION NOTES SECTION ─── */}
						<div>
							{showNotes || isEditing || form.notes ? (
								<div className="space-y-3">
									<Label
										htmlFor="hafalan-notes"
										className="block text-sm font-semibold text-slate-900"
									>
										Catatan{" "}
										<span className="font-normal text-slate-500">
											(opsional)
										</span>
									</Label>
									<div className="flex flex-wrap gap-1.5">
										{QUICK_EVALUATION_TAGS.map((evalTag) => (
											<button
												key={evalTag}
												type="button"
												onClick={() => handleAppendNoteTag(evalTag)}
												className="inline-flex min-h-11 items-center rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:min-h-8"
											>
												+ {evalTag}
											</button>
										))}
									</div>
									<Textarea
										id="hafalan-notes"
										placeholder="Pelafalan, kelancaran, atau saran untuk pertemuan berikutnya"
										value={form.notes || ""}
										onChange={(e) =>
											setForm((p) => ({ ...p, notes: e.target.value }))
										}
										className="min-h-[88px] resize-none rounded-lg border-slate-200 bg-white text-base sm:text-sm"
									/>
								</div>
							) : (
								<button
									type="button"
									onClick={() => setShowNotes(true)}
									className="-my-2 inline-flex min-h-11 items-center text-sm text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 sm:min-h-8"
								>
									Tambah catatan (opsional)
								</button>
							)}
						</div>

						{/* ─── SAVE / CANCEL BUTTONS ─── */}
						<div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
							<Button
								type="button"
								variant="outline"
								onClick={cancelEdit}
								className="h-11 w-full rounded-lg border-slate-200 px-4 text-sm font-medium text-slate-700 sm:h-10 sm:w-auto"
							>
								Batal
							</Button>
							<Button
								type="button"
								onClick={handleSubmit}
								disabled={isSaving}
								className="h-11 w-full rounded-lg bg-[#0517B0] px-5 text-sm font-semibold text-white hover:bg-[#0517B0]/90 disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100 sm:h-10 sm:w-auto"
							>
								{isEditing ? "Perbarui setoran" : "Simpan setoran"}
							</Button>
						</div>
					</div>
				)}

				{/* ─── 4. RIWAYAT SETORAN ─── */}
				{filteredSessions.length === 0 ? (
					<p className="border-t border-slate-100 px-4 py-12 text-center text-sm text-slate-500">
						{searchQuery || selectedLanguage !== "all"
							? "Tidak ada setoran yang cocok dengan pencarian."
							: `Belum ada setoran hafalan.${canEdit ? " Klik “Tambah hafalan” untuk mencatat yang pertama." : ""}`}
					</p>
				) : (
					<Table>
						<TableHeader className="hidden bg-slate-50 md:table-header-group">
							<TableRow className="hover:bg-transparent">
								<TableHead className="px-4 text-xs font-semibold text-slate-600 sm:px-6">
									Sesi
								</TableHead>
								<TableHead className="hidden text-xs font-semibold text-slate-600 md:table-cell">
									Hafalan
								</TableHead>
								<TableHead className="px-4 sm:px-6">
									<span className="sr-only">Aksi</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{filteredSessions.map((session) => {
								const vocabList = Array.isArray(session.vocabList)
									? session.vocabList
									: [];
								const formattedDate = new Date(
									session.date || session.createdAt,
								).toLocaleDateString("id-ID", {
									day: "numeric",
									month: "short",
									year: "numeric",
								});
								const summary = `${session.vocabCount.toLocaleString("id-ID")} kata · ${session.sentenceCount.toLocaleString("id-ID")} kalimat`;
								const preview = vocabList.slice(0, 3).join(", ");

								return (
									<TableRow key={session.id}>
										<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
											<p className="truncate text-sm font-semibold text-slate-900">
												{getLanguageLabel(session)}
											</p>
											<p className="mt-0.5 truncate text-xs text-slate-500">
												{formattedDate}
												<span className="md:hidden"> · {summary}</span>
												{session.createdByUser?.fullName && (
													<span className="hidden md:inline">
														{" "}
														· {session.createdByUser.fullName}
													</span>
												)}
											</p>
										</TableCell>
										<TableCell className="hidden py-3 whitespace-normal md:table-cell">
											<p className="text-sm text-slate-900 tabular-nums">
												{summary}
											</p>
											{preview && (
												<p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
													{preview}
													{vocabList.length > 3 && ", …"}
												</p>
											)}
										</TableCell>
										<TableCell className="w-px px-4 sm:px-6">
											<div className="flex items-center justify-end gap-1">
												<button
													type="button"
													onClick={() => setViewSessionDetail(session)}
													className={cn(rowActionClass, "px-4 md:h-8")}
												>
													Lihat
												</button>
												{canEdit && (
													<>
														<Button
															variant="ghost"
															size="icon"
															onClick={() => startEdit(session)}
															aria-label={`Ubah setoran ${formattedDate}`}
															title="Ubah"
															className="h-11 w-11 text-slate-500 hover:text-slate-900 sm:h-8 sm:w-8"
														>
															<Edit2 className="h-4 w-4" aria-hidden="true" />
														</Button>
														<Button
															variant="ghost"
															size="icon"
															onClick={() => setDeleteId(session.id)}
															aria-label={`Hapus setoran ${formattedDate}`}
															title="Hapus"
															className="h-11 w-11 text-slate-400 hover:text-rose-600 sm:h-8 sm:w-8"
														>
															<Trash2 className="h-4 w-4" aria-hidden="true" />
														</Button>
													</>
												)}
											</div>
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				)}
			</section>

			{/* ─── 5. FULL DETAIL DIALOG (`viewSessionDetail`) ─── */}
			{viewSessionDetail && (
				<Dialog
					open={!!viewSessionDetail}
					onOpenChange={(open) => !open && setViewSessionDetail(null)}
				>
					<DialogContent className="w-[95vw] sm:max-w-2xl max-h-[90vh] max-h-[90dvh] overflow-hidden flex flex-col p-0 gap-0 rounded-xl">
						{/* Dialog Header */}
						<div className="p-5 border-b border-slate-100 bg-white">
							<div className="flex items-center justify-between gap-2">
								<div className="flex items-center gap-2">
									<span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
										<span>{getLanguageFlag(viewSessionDetail.language)}</span>
										<span>{getLanguageLabel(viewSessionDetail)}</span>
									</span>
									<span className="text-xs text-slate-500 font-medium">
										Sesi #{viewSessionDetail.id}
									</span>
								</div>

								<span className="text-xs text-slate-500 font-semibold flex items-center gap-1.5">
									{new Date(
										viewSessionDetail.date || viewSessionDetail.createdAt,
									).toLocaleDateString("id-ID", {
										weekday: "long",
										day: "numeric",
										month: "long",
										year: "numeric",
									})}
								</span>
							</div>

							<DialogTitle className="text-base font-bold text-slate-900 mt-2">
								Rincian Setoran Hafalan Siswa
							</DialogTitle>
							<DialogDescription className="text-xs text-slate-500">
								{viewSessionDetail.createdByUser?.fullName
									? `Dicatat oleh PA: ${viewSessionDetail.createdByUser.fullName}`
									: "Log sesi pendampingan akademik"}
							</DialogDescription>
						</div>

						{/* Scrollable Content Body */}
						<div className="p-5 overflow-y-auto space-y-4 flex-1">
							{/* Summary metrics pills */}
							<div className="grid grid-cols-2 gap-3">
								<div className="p-3 bg-white border border-slate-200 rounded-xl flex items-center justify-between">
									<span className="text-xs font-semibold text-slate-900">
										Kosakata Dihafal
									</span>
									<span className="text-base font-semibold text-slate-900">
										+{viewSessionDetail.vocabCount} kata
									</span>
								</div>
								<div className="p-3 bg-white border border-slate-200 rounded-xl flex items-center justify-between">
									<span className="text-xs font-semibold text-slate-900">
										Kalimat Dipraktikkan
									</span>
									<span className="text-base font-semibold text-slate-900">
										+{viewSessionDetail.sentenceCount} kalimat
									</span>
								</div>
							</div>

							{/* Kosakata Tag Cloud */}
							<div className="space-y-2 bg-white rounded-xl border border-slate-200/80 p-4">
								<div className="flex items-center justify-between gap-2">
									<Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
										Daftar Lengkap Kosakata (
										{Array.isArray(viewSessionDetail.vocabList)
											? viewSessionDetail.vocabList.length
											: 0}
										)
									</Label>

									{Array.isArray(viewSessionDetail.vocabList) &&
										viewSessionDetail.vocabList.length > 0 && (
											<Button
												type="button"
												variant="ghost"
												size="sm"
												onClick={() =>
													handleCopySessionWords(viewSessionDetail)
												}
												className="h-7 px-2 text-xs text-slate-900 hover:text-slate-900"
											>
												Salin Semua Kata
											</Button>
										)}
								</div>

								{/* Internal Search inside detail */}
								{Array.isArray(viewSessionDetail.vocabList) &&
									viewSessionDetail.vocabList.length > 10 && (
										<Input
											placeholder="Cari kata dalam sesi ini..."
											value={detailSearchQuery}
											onChange={(e) => setDetailSearchQuery(e.target.value)}
											className="h-8 text-xs bg-white rounded-lg mb-2"
										/>
									)}

								{Array.isArray(viewSessionDetail.vocabList) &&
								viewSessionDetail.vocabList.length > 0 ? (
									<div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-1">
										{viewSessionDetail.vocabList
											.filter((w) =>
												detailSearchQuery
													? String(w)
															.toLowerCase()
															.includes(detailSearchQuery.toLowerCase())
													: true,
											)
											.map((word, wi) => (
												<span
													key={wi}
													className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white text-slate-900 border border-slate-200"
												>
													{word}
												</span>
											))}
									</div>
								) : (
									<p className="text-xs text-slate-400 italic">
										Sesi ini dicatat sebagai nominal langsung (
										{viewSessionDetail.vocabCount} kata) tanpa tag rincian kata
										per kata.
									</p>
								)}
							</div>

							{/* Kalimat List */}
							<div className="space-y-2 bg-white rounded-xl border border-slate-200/80 p-4">
								<Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
									Daftar Lengkap Kalimat (
									{Array.isArray(viewSessionDetail.sentenceList)
										? viewSessionDetail.sentenceList.length
										: 0}
									)
								</Label>

								{Array.isArray(viewSessionDetail.sentenceList) &&
								viewSessionDetail.sentenceList.length > 0 ? (
									<div className="flex flex-col gap-2 max-h-48 overflow-y-auto p-1">
										{viewSessionDetail.sentenceList.map((st, si) => (
											<div
												key={si}
												className="p-2.5 rounded-xl bg-white text-xs text-slate-800 border border-slate-200 flex items-start justify-between gap-2"
											>
												<div className="flex items-start gap-2">
													<span className="font-bold text-slate-900 text-xs shrink-0">
														#{si + 1}
													</span>
													<span className="leading-relaxed font-medium">
														{st}
													</span>
												</div>
												<button
													type="button"
													onClick={() => {
														navigator.clipboard.writeText(st);
														toast.success("Kalimat disalin!");
													}}
													className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded text-slate-400 hover:text-slate-900"
													title="Salin kalimat ini"
													aria-label="Salin kalimat ini"
												>
													<Copy className="w-3.5 h-3.5" />
												</button>
											</div>
										))}
									</div>
								) : (
									<p className="text-xs text-slate-400 italic">
										Tidak ada rincian kalimat yang dicatat pada sesi ini.
									</p>
								)}
							</div>

							{/* Evaluator Notes */}
							{viewSessionDetail.notes && (
								<div className="p-4 bg-white rounded-xl border border-slate-200/80 space-y-1">
									<Label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
										Catatan Evaluasi PA
									</Label>
									<p className="text-xs text-slate-800 leading-relaxed font-normal pt-1">
										{viewSessionDetail.notes}
									</p>
								</div>
							)}
						</div>

						{/* Dialog Footer */}
						<div className="p-4 border-t border-slate-100 flex items-center justify-between bg-white">
							{canEdit ? (
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => {
										startEdit(viewSessionDetail);
										setViewSessionDetail(null);
									}}
									className="text-xs font-semibold text-slate-900 border-slate-200"
								>
									Edit Sesi Ini
								</Button>
							) : (
								<div />
							)}

							<Button
								type="button"
								size="sm"
								onClick={() => setViewSessionDetail(null)}
								className="text-xs font-semibold border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 rounded-xl px-4"
							>
								Tutup
							</Button>
						</div>
					</DialogContent>
				</Dialog>
			)}

			{/* ─── 6. INPUT TOTAL JUMLAH HAFALAN (INTEGRASI CRM) ─── */}
			<Dialog
				open={isQuickTotalModalOpen}
				onOpenChange={setIsQuickTotalModalOpen}
			>
				<DialogContent className="flex max-h-[85dvh] w-[95vw] flex-col gap-0 overflow-hidden rounded-xl p-0 sm:max-w-lg [&_[data-slot=dialog-close]]:top-3.5 [&_[data-slot=dialog-close]]:right-3.5">
					<div className="shrink-0 border-b border-slate-100 p-4 pr-12 sm:p-6 sm:pr-12">
						<DialogTitle className="text-base font-semibold text-slate-900">
							Input total hafalan
						</DialogTitle>
						<DialogDescription className="mt-1 text-sm text-slate-500">
							Tersimpan ke log PA dan checklist hafalan di CRM.
						</DialogDescription>
					</div>

					<div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
						{/* Jenis pencatatan */}
						<fieldset className="space-y-1.5">
							<legend className="mb-1.5 text-sm font-medium text-slate-700">
								Jenis pencatatan
							</legend>
							<div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
								{(
									[
										["add", "Tambah setoran"],
										["set", "Setel total akhir"],
									] as const
								).map(([mode, label]) => (
									<button
										key={mode}
										type="button"
										aria-pressed={quickTotalMode === mode}
										onClick={() => setQuickTotalMode(mode)}
										className={`min-h-11 rounded-md px-3 text-sm font-medium transition-colors sm:min-h-9 ${
											quickTotalMode === mode
												? "bg-white text-slate-900"
												: "text-slate-600 hover:text-slate-900"
										}`}
									>
										{label}
									</button>
								))}
							</div>
							<p className="text-xs text-slate-500">
								{quickTotalMode === "add"
									? "Jumlah kata yang disetor pada sesi ini."
									: `Total kata seluruhnya. Saat ini ${totalVocab} kata.`}
							</p>
						</fieldset>

						{/* Bahasa & Tanggal */}
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor="quick-language" className={quickLabel}>
									Bahasa <span className="text-rose-500">*</span>
								</Label>
								<Select
									value={quickTotalForm.language}
									onValueChange={(val) =>
										setQuickTotalForm((p) => ({
											...p,
											language: val || "inggris",
											languageCustom: val === "lainnya" ? p.languageCustom : "",
										}))
									}
								>
									<SelectTrigger id="quick-language" className={quickField}>
										<SelectValue placeholder="Pilih bahasa">
											{getLanguageFlag(quickTotalForm.language)}{" "}
											{LANGUAGE_CONFIGS[quickTotalForm.language]?.label ||
												"Bahasa lainnya"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent className="w-auto min-w-(--anchor-width)">
										<SelectItem value="inggris">🇬🇧 Bahasa Inggris</SelectItem>
										<SelectItem value="mandarin">🇨🇳 Bahasa Mandarin</SelectItem>
										<SelectItem value="jepang">🇯🇵 Bahasa Jepang</SelectItem>
										<SelectItem value="jerman">🇩🇪 Bahasa Jerman</SelectItem>
										<SelectItem value="arab">🇸🇦 Bahasa Arab</SelectItem>
										<SelectItem value="korea">🇰🇷 Bahasa Korea</SelectItem>
										<SelectItem value="lainnya">🌐 Lainnya...</SelectItem>
									</SelectContent>
								</Select>
							</div>

							<div className="space-y-1.5">
								<Label htmlFor="quick-date" className={quickLabel}>
									Tanggal setoran <span className="text-rose-500">*</span>
								</Label>
								<Input
									id="quick-date"
									type="date"
									value={quickTotalForm.date}
									onChange={(e) =>
										setQuickTotalForm((p) => ({ ...p, date: e.target.value }))
									}
									className={quickField}
								/>
							</div>

							{quickTotalForm.language === "lainnya" && (
								<div className="space-y-1.5 sm:col-span-2">
									<Label htmlFor="quick-language-custom" className={quickLabel}>
										Nama bahasa <span className="text-rose-500">*</span>
									</Label>
									<Input
										id="quick-language-custom"
										placeholder="Contoh: Prancis, Spanyol..."
										value={quickTotalForm.languageCustom}
										onChange={(e) =>
											setQuickTotalForm((p) => ({
												...p,
												languageCustom: e.target.value,
											}))
										}
										className={quickField}
									/>
								</div>
							)}
						</div>

						{/* Jumlah kata */}
						<div className="space-y-1.5">
							<Label htmlFor="quick-vocab" className={quickLabel}>
								{quickTotalMode === "add"
									? "Jumlah kata"
									: "Total akhir (kata)"}{" "}
								<span className="text-rose-500">*</span>
							</Label>
							<Input
								id="quick-vocab"
								type="number"
								inputMode="numeric"
								min={1}
								step={5}
								value={quickTotalForm.vocabCount || ""}
								onChange={(e) =>
									setQuickTotalForm((p) => ({
										...p,
										vocabCount: Number(e.target.value) || 0,
									}))
								}
								className={quickField}
							/>
							<div className="flex flex-wrap gap-2 pt-1">
								{[25, 50, 100, 200, 500].map((preset) => (
									<button
										key={preset}
										type="button"
										onClick={() =>
											setQuickTotalForm((p) => ({
												...p,
												vocabCount:
													quickTotalMode === "add"
														? preset
														: totalVocab + preset,
											}))
										}
										className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 tabular-nums transition-colors hover:bg-slate-50 sm:min-h-8"
									>
										+{preset}
									</button>
								))}
							</div>
						</div>

						{/* Kalimat & Catatan */}
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor="quick-sentence" className={quickLabel}>
									Jumlah kalimat (opsional)
								</Label>
								<Input
									id="quick-sentence"
									type="number"
									inputMode="numeric"
									min={0}
									placeholder="Contoh: 5"
									value={quickTotalForm.sentenceCount || ""}
									onChange={(e) =>
										setQuickTotalForm((p) => ({
											...p,
											sentenceCount: Number(e.target.value) || 0,
										}))
									}
									className={quickField}
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="quick-notes" className={quickLabel}>
									Catatan (opsional)
								</Label>
								<Input
									id="quick-notes"
									placeholder="Contoh: lancar, bab 1-3"
									value={quickTotalForm.notes}
									onChange={(e) =>
										setQuickTotalForm((p) => ({ ...p, notes: e.target.value }))
									}
									className={quickField}
								/>
							</div>
						</div>

						{/* Proyeksi ke CRM */}
						<div className="space-y-2">
							<p className="text-sm text-slate-600">
								Setelah disimpan:{" "}
								<span className="font-semibold text-slate-900 tabular-nums">
									{projectedQuickTotal} / {targetVocab} kata
								</span>{" "}
								({projectedPercentage}%)
								{projectedQuickTotal >= targetVocab &&
									" · target CRM terpenuhi"}
							</p>
							<Progress
								value={projectedPercentage}
								className="h-1.5 bg-slate-100"
								indicatorClassName="bg-slate-900"
							/>
						</div>
					</div>

					<div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-100 p-4 sm:flex-row sm:justify-end sm:px-6">
						<Button
							type="button"
							variant="ghost"
							onClick={() => setIsQuickTotalModalOpen(false)}
							className="h-11 sm:h-9"
						>
							Batal
						</Button>
						<Button
							type="button"
							onClick={handleQuickTotalSubmit}
							disabled={isSaving || Number(quickTotalForm.vocabCount) <= 0}
							className="h-11 bg-[#0517B0] font-semibold text-white hover:bg-[#0517B0]/90 disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100 sm:h-9"
						>
							Simpan & sinkronkan
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			{/* ─── 7. BATCH PASTE MODAL ─── */}
			<Dialog open={isBatchPasteOpen} onOpenChange={setIsBatchPasteOpen}>
				<DialogContent className="w-[95vw] sm:max-w-md rounded-xl max-h-[85vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle className="text-base font-bold flex items-center gap-2">
							Paste Banyak Kosakata Sekaligus
						</DialogTitle>
						<DialogDescription className="text-xs">
							Paste daftar kosakata dari WhatsApp, Excel, atau catatan. Format
							penomoran (1., 2., -) otomatis dibersihkan.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-3 py-2">
						<Textarea
							placeholder={`Contoh:\n1. Apple\n2. Banana\n3. Orange\n- Table\n- Chair`}
							value={batchPasteText}
							onChange={(e) => setBatchPasteText(e.target.value)}
							className="h-44 text-xs font-mono rounded-xl resize-none"
						/>
						<p className="text-xs text-slate-400">
							Perkiraan kata terdeteksi:{" "}
							<strong className="text-slate-900 font-bold">
								{
									batchPasteText
										.split(/\r?\n|[,;]+/)
										.map((w) => w.replace(/^[\d+.\-•*)\s]+/, "").trim())
										.filter(Boolean).length
								}
							</strong>{" "}
							kata
						</p>
					</div>

					<DialogFooter className="gap-2">
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => setIsBatchPasteOpen(false)}
							className="text-xs rounded-xl"
						>
							Batal
						</Button>
						<Button
							type="button"
							size="sm"
							onClick={handleApplyBatchPaste}
							disabled={!batchPasteText.trim()}
							className="text-xs font-bold bg-[#0517B0] hover:bg-[#0517B0]/90 text-white rounded-xl disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100"
						>
							Tambahkan ke Daftar Tag
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* ─── 8. EDIT TARGET MODAL ─── */}
			{canEdit && onUpdateTargetVocab && (
				<Dialog open={isTargetModalOpen} onOpenChange={setIsTargetModalOpen}>
					<DialogContent className="w-[95vw] sm:max-w-sm rounded-xl max-h-[85vh] overflow-y-auto">
						<DialogHeader>
							<DialogTitle className="text-base font-bold flex items-center gap-2">
								Ubah Target Kosakata Mahasiswa
							</DialogTitle>
							<DialogDescription className="text-xs">
								Tentukan target total kosakata hafalan untuk standar kelulusan
								pendampingan dan integrasi CRM.
							</DialogDescription>
						</DialogHeader>

						<div className="space-y-3 py-2">
							<Label className="text-xs font-semibold text-slate-700 block">
								Target Kosakata (Kata):
							</Label>
							<Input
								type="number"
								min={50}
								step={50}
								value={tempTarget}
								onChange={(e) => setTempTarget(Number(e.target.value) || 0)}
								className="h-10 text-base font-semibold text-slate-900 rounded-xl"
							/>
							<div className="flex gap-1.5 flex-wrap">
								{[300, 500, 800, 1000].map((preset) => (
									<button
										key={preset}
										type="button"
										onClick={() => setTempTarget(preset)}
										className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
											tempTarget === preset
												? "bg-[#0517B0] text-white border-[#0517B0]"
												: "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
										}`}
									>
										{preset} kata
									</button>
								))}
							</div>
						</div>

						<DialogFooter className="gap-2">
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => setIsTargetModalOpen(false)}
								className="text-xs rounded-xl"
							>
								Batal
							</Button>
							<Button
								type="button"
								size="sm"
								onClick={async () => {
									if (tempTarget > 0) {
										await onUpdateTargetVocab(tempTarget);
										setIsTargetModalOpen(false);
									}
								}}
								disabled={tempTarget <= 0 || isSaving}
								className="text-xs font-bold bg-[#0517B0] hover:bg-[#0517B0]/90 text-white rounded-xl disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100"
							>
								Simpan Target Baru
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}

			{/* ─── 9. DELETE CONFIRMATION DIALOG ─── */}
			<AlertDialog
				open={deleteId !== null}
				onOpenChange={(open) => !open && setDeleteId(null)}
			>
				<AlertDialogContent className="rounded-xl">
					<AlertDialogTitle className="text-base font-semibold text-slate-900">
						Hapus Sesi Setoran Hafalan?
					</AlertDialogTitle>
					<AlertDialogDescription className="text-xs leading-relaxed text-slate-600">
						Apakah Anda yakin ingin menghapus data sesi setoran hafalan beserta
						seluruh catatan daftar tag kata dan kalimat ini? Data yang terhapus
						tidak dapat dikembalikan.
					</AlertDialogDescription>
					<div className="flex justify-end gap-2.5 mt-4">
						<AlertDialogCancel
							onClick={() => setDeleteId(null)}
							className="text-xs font-semibold rounded-xl"
						>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={async () => {
								if (deleteId) {
									await onDeleteHafalan(deleteId);
									setDeleteId(null);
								}
							}}
							className="text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl"
						>
							Ya, Hapus Setoran
						</AlertDialogAction>
					</div>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
