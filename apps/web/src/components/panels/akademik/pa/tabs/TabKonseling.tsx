"use client";

import { ChevronDown, Loader2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import {
	DISCIPLINE_CATEGORIES,
	getDisciplineCategoryConfig,
} from "@/components/panels/pa/types";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

interface CounselingLog {
	id: number;
	type: string;
	date: string;
	notes: string;
	condition: string;
	createdAt: string;
}

interface TripartiteLog {
	id: number;
	contactType: string;
	contactName: string | null;
	contactDate: string;
	summary: string;
	result: string | null;
	createdAt: string;
}

interface InterviewLog {
	id: number;
	interviewDate: string;
	companyName: string;
	country: string | null;
	result: string;
	notes: string | null;
	createdAt: string;
}

interface StudentNote {
	id: number;
	type: string;
	content: string;
	date?: string;
	category?: string;
	createdAt: string;
	updatedAt: string;
	createdByUser?: { fullName: string; username: string } | null;
}

interface PAData {
	counselingLogs: CounselingLog[];
	tripartiteLogs: TripartiteLog[];
	interviewLogs: InterviewLog[];
	studentNotes: StudentNote[];
}

interface Props {
	studentId: number;
	canEdit: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(dateStr: string): string {
	try {
		return new Intl.DateTimeFormat("id-ID", {
			day: "numeric",
			month: "short",
			year: "numeric",
		}).format(new Date(dateStr));
	} catch {
		return dateStr;
	}
}

// Satu-satunya penanda status: merah hanya untuk kondisi yang perlu tindakan.
const ALERT_VALUES = new Set(["Kritis", "Tidak Lulus", "pelanggaran_berat"]);
const toneClass = (value?: string | null) =>
	value && ALERT_VALUES.has(value) ? "text-rose-600" : "text-slate-500";

const fieldClass = "h-11 bg-white text-sm sm:h-9";
const labelClass = "text-xs font-medium text-slate-600";
const primaryClass =
	"h-11 gap-2 bg-[#0517B0] px-4 text-white hover:bg-[#0517B0]/90 sm:h-9";

// ── Shared presentational parts ──────────────────────────────────────────────

function SectionCard({
	title,
	subtitle,
	count = 0,
	children,
	defaultOpen = true,
}: {
	title: string;
	subtitle?: string;
	count?: number;
	children: React.ReactNode;
	defaultOpen?: boolean;
}) {
	const [open, setOpen] = useState(defaultOpen);
	const contentId = useId();

	return (
		<section className="rounded-xl border border-slate-200 bg-white">
			<button
				type="button"
				aria-expanded={open}
				aria-controls={contentId}
				onClick={() => setOpen((o) => !o)}
				className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-4 py-4 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:ring-inset sm:px-6"
			>
				<span className="min-w-0">
					<span className="block text-base font-semibold text-slate-900">
						{title}
					</span>
					<span className="mt-0.5 block text-sm text-slate-500">
						{count} catatan{subtitle && ` · ${subtitle}`}
					</span>
				</span>
				<ChevronDown
					aria-hidden="true"
					className={cn(
						"h-4 w-4 shrink-0 text-slate-400 transition-transform",
						open && "rotate-180",
					)}
				/>
			</button>
			{open && (
				<div
					id={contentId}
					className="border-t border-slate-100 px-4 py-5 sm:px-6"
				>
					{children}
				</div>
			)}
		</section>
	);
}

function SubSectionHeader({
	title,
	count,
	showAdd,
	addLabel,
	onAdd,
}: {
	title: string;
	count: number;
	showAdd: boolean;
	addLabel: string;
	onAdd: () => void;
}) {
	return (
		<div className="flex items-center justify-between gap-3">
			<h4 className="text-sm font-semibold text-slate-900">
				{title}{" "}
				<span className="font-normal text-slate-500 tabular-nums">
					({count})
				</span>
			</h4>
			{showAdd && (
				<Button
					variant="outline"
					onClick={onAdd}
					className="h-11 shrink-0 px-3 sm:h-8"
				>
					{addLabel}
				</Button>
			)}
		</div>
	);
}

function FormPanel({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<div className="space-y-4 rounded-lg border border-slate-200 p-4">
			<p className="text-sm font-medium text-slate-900">{title}</p>
			{children}
		</div>
	);
}

function FormActions({
	onCancel,
	onSave,
	saving,
	disabled,
	saveLabel,
}: {
	onCancel: () => void;
	onSave: () => void;
	saving: boolean;
	disabled: boolean;
	saveLabel: string;
}) {
	return (
		<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
			<Button variant="outline" onClick={onCancel} className="h-11 px-4 sm:h-9">
				Batal
			</Button>
			<Button onClick={onSave} disabled={disabled} className={primaryClass}>
				{saving && (
					<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
				)}
				{saveLabel}
			</Button>
		</div>
	);
}

function DeleteButton({
	label,
	deleting,
	onClick,
}: {
	label: string;
	deleting: boolean;
	onClick: () => void;
}) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon"
			onClick={onClick}
			disabled={deleting}
			aria-label={label}
			title={label}
			className="h-11 w-11 shrink-0 text-slate-400 hover:text-rose-600 sm:h-8 sm:w-8"
		>
			{deleting ? (
				<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
			) : (
				<Trash2 className="h-4 w-4" aria-hidden="true" />
			)}
		</Button>
	);
}

function LogList({
	empty,
	isEmpty,
	children,
	className,
}: {
	empty: string;
	isEmpty: boolean;
	children: React.ReactNode;
	className?: string;
}) {
	if (isEmpty) {
		return <p className="py-2 text-sm text-slate-500">{empty}</p>;
	}
	return (
		<ul className={cn("divide-y divide-slate-100", className)}>{children}</ul>
	);
}

function LogItem({
	meta,
	children,
	action,
}: {
	meta: React.ReactNode;
	children?: React.ReactNode;
	action?: React.ReactNode;
}) {
	return (
		<li className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
			<div className="min-w-0 flex-1 space-y-1">
				<p className="text-xs text-slate-500">{meta}</p>
				{children}
			</div>
			{action}
		</li>
	);
}

// ── Sub-component: Counseling Section ────────────────────────────────────────

function CounselingSection({
	studentId,
	type,
	title,
	logs,
	canEdit,
	onRefresh,
}: {
	studentId: number;
	type: "konseling" | "konseling_mental";
	title: string;
	logs: CounselingLog[];
	canEdit: boolean;
	onRefresh: () => void;
}) {
	const [showForm, setShowForm] = useState(false);
	const [formDate, setFormDate] = useState(
		new Date().toISOString().split("T")[0],
	);
	const [formCondition, setFormCondition] = useState("Stabil");
	const [formNotes, setFormNotes] = useState("");
	const [isSaving, setIsSaving] = useState(false);
	const [deletingId, setDeletingId] = useState<number | null>(null);
	const uid = useId();

	const handleAdd = async () => {
		if (!formNotes.trim()) {
			toast.error("Catatan tidak boleh kosong");
			return;
		}
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/counseling`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						type,
						date: new Date(formDate).toISOString(),
						condition: formCondition,
						notes: formNotes,
					}),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Sesi berhasil ditambahkan");
			setShowForm(false);
			setFormNotes("");
			onRefresh();
		} catch {
			toast.error("Gagal menyimpan sesi");
		} finally {
			setIsSaving(false);
		}
	};

	const handleDelete = async (id: number) => {
		setDeletingId(id);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/counseling/${id}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Sesi dihapus");
			onRefresh();
		} catch {
			toast.error("Gagal menghapus sesi");
		} finally {
			setDeletingId(null);
		}
	};

	return (
		<div className="space-y-4">
			<SubSectionHeader
				title={title}
				count={logs.length}
				showAdd={canEdit && !showForm}
				addLabel="Tambah sesi"
				onAdd={() => setShowForm(true)}
			/>

			{canEdit && showForm && (
				<FormPanel title="Sesi konseling baru">
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div className="space-y-1.5">
							<Label htmlFor={`${uid}-date`} className={labelClass}>
								Tanggal konseling *
							</Label>
							<Input
								id={`${uid}-date`}
								type="date"
								value={formDate}
								onChange={(e) => setFormDate(e.target.value)}
								className={fieldClass}
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor={`${uid}-condition`} className={labelClass}>
								Kondisi mahasiswa *
							</Label>
							<Select
								value={formCondition}
								onValueChange={(v) => setFormCondition(v ?? "Stabil")}
							>
								<SelectTrigger
									id={`${uid}-condition`}
									className={cn(fieldClass, "w-full")}
								>
									<SelectValue>{formCondition}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="Stabil">Stabil</SelectItem>
									<SelectItem value="Perlu Perhatian">
										Perlu Perhatian
									</SelectItem>
									<SelectItem value="Kritis">Kritis</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={`${uid}-notes`} className={labelClass}>
							Catatan hasil konseling *
						</Label>
						<Textarea
							id={`${uid}-notes`}
							placeholder="Poin hasil konseling, arahan, dan komitmen mahasiswa"
							value={formNotes}
							onChange={(e) => setFormNotes(e.target.value)}
							rows={3}
							className="resize-none bg-white text-sm"
						/>
					</div>

					<FormActions
						onCancel={() => {
							setShowForm(false);
							setFormNotes("");
						}}
						onSave={handleAdd}
						saving={isSaving}
						disabled={isSaving || !formNotes.trim()}
						saveLabel="Simpan sesi"
					/>
				</FormPanel>
			)}

			<LogList
				isEmpty={logs.length === 0 && !showForm}
				empty={`Belum ada ${title.toLowerCase()}.`}
			>
				{logs.map((log) => (
					<LogItem
						key={log.id}
						meta={
							<>
								{formatDate(log.date)} ·{" "}
								<span className={toneClass(log.condition)}>
									{log.condition || "Stabil"}
								</span>
							</>
						}
						action={
							canEdit && (
								<DeleteButton
									label="Hapus sesi"
									deleting={deletingId === log.id}
									onClick={() => handleDelete(log.id)}
								/>
							)
						}
					>
						<p className="text-sm leading-relaxed whitespace-pre-wrap text-slate-800">
							{log.notes}
						</p>
					</LogItem>
				))}
			</LogList>
		</div>
	);
}

// ── Sub-component: Tripartite Section ────────────────────────────────────────

function TripartiteSection({
	studentId,
	sectionLabel,
	filterType,
	logs,
	canEdit,
	onRefresh,
}: {
	studentId: number;
	sectionLabel: string;
	filterType: "orang-tua" | "lapangan";
	logs: TripartiteLog[];
	canEdit: boolean;
	onRefresh: () => void;
}) {
	const [showForm, setShowForm] = useState(false);
	const [formData, setFormData] = useState({
		contactType: filterType === "orang-tua" ? "Orang Tua" : "Mitra PJTKI",
		contactName: "",
		contactDate: new Date().toISOString().split("T")[0],
		summary: "",
		result: "",
	});
	const [isSaving, setIsSaving] = useState(false);
	const [deletingId, setDeletingId] = useState<number | null>(null);
	const uid = useId();

	const handleAdd = async () => {
		if (!formData.summary.trim()) {
			toast.error("Topik / ringkasan komunikasi tidak boleh kosong");
			return;
		}
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/tripartite`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						contactDate: new Date(formData.contactDate).toISOString(),
						contactMethod: formData.contactType,
						parentName: formData.contactName || null,
						topic: formData.summary,
						result: formData.result || null,
					}),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Log tripartit berhasil ditambahkan");
			setShowForm(false);
			setFormData((prev) => ({
				...prev,
				contactName: "",
				summary: "",
				result: "",
			}));
			onRefresh();
		} catch {
			toast.error("Gagal menyimpan log tripartit");
		} finally {
			setIsSaving(false);
		}
	};

	const handleDelete = async (id: number) => {
		setDeletingId(id);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/tripartite/${id}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Log dihapus");
			onRefresh();
		} catch {
			toast.error("Gagal menghapus log");
		} finally {
			setDeletingId(null);
		}
	};

	return (
		<div className="space-y-4">
			<SubSectionHeader
				title={sectionLabel}
				count={logs.length}
				showAdd={canEdit && !showForm}
				addLabel="Tambah log"
				onAdd={() => setShowForm(true)}
			/>

			{canEdit && showForm && (
				<FormPanel title="Log komunikasi baru">
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						{filterType === "lapangan" && (
							<div className="space-y-1.5 sm:col-span-2">
								<Label htmlFor={`${uid}-type`} className={labelClass}>
									Jenis pihak kontak *
								</Label>
								<Select
									value={formData.contactType}
									onValueChange={(v) =>
										setFormData((p) => ({
											...p,
											contactType: v ?? "Mitra PJTKI",
										}))
									}
								>
									<SelectTrigger
										id={`${uid}-type`}
										className={cn(fieldClass, "w-full")}
									>
										<SelectValue>{formData.contactType}</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Mitra PJTKI">Mitra PJTKI</SelectItem>
										<SelectItem value="Koordinator Lapangan">
											Koordinator Lapangan
										</SelectItem>
									</SelectContent>
								</Select>
							</div>
						)}
						<div className="space-y-1.5">
							<Label htmlFor={`${uid}-name`} className={labelClass}>
								Nama kontak / wali *
							</Label>
							<Input
								id={`${uid}-name`}
								placeholder="Contoh: Bpk. Bambang"
								value={formData.contactName}
								onChange={(e) =>
									setFormData((p) => ({
										...p,
										contactName: e.target.value,
									}))
								}
								className={fieldClass}
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor={`${uid}-date`} className={labelClass}>
								Tanggal komunikasi *
							</Label>
							<Input
								id={`${uid}-date`}
								type="date"
								value={formData.contactDate}
								onChange={(e) =>
									setFormData((p) => ({
										...p,
										contactDate: e.target.value,
									}))
								}
								className={fieldClass}
							/>
						</div>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={`${uid}-summary`} className={labelClass}>
							Topik / ringkasan pembicaraan *
						</Label>
						<Textarea
							id={`${uid}-summary`}
							placeholder="Ringkasan hasil komunikasi"
							value={formData.summary}
							onChange={(e) =>
								setFormData((p) => ({
									...p,
									summary: e.target.value,
								}))
							}
							rows={3}
							className="resize-none bg-white text-sm"
						/>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={`${uid}-result`} className={labelClass}>
							Hasil / kesepakatan (opsional)
						</Label>
						<Input
							id={`${uid}-result`}
							placeholder="Hasil atau tindak lanjut"
							value={formData.result}
							onChange={(e) =>
								setFormData((p) => ({
									...p,
									result: e.target.value,
								}))
							}
							className={fieldClass}
						/>
					</div>

					<FormActions
						onCancel={() => setShowForm(false)}
						onSave={handleAdd}
						saving={isSaving}
						disabled={isSaving || !formData.summary.trim()}
						saveLabel="Simpan log"
					/>
				</FormPanel>
			)}

			<LogList
				isEmpty={logs.length === 0 && !showForm}
				empty={`Belum ada log ${sectionLabel.toLowerCase()}.`}
			>
				{logs.map((log) => (
					<LogItem
						key={log.id}
						meta={
							<>
								{formatDate(log.contactDate)} · {log.contactType}
								{log.contactName && (
									<span className="font-medium text-slate-700">
										{" "}
										· {log.contactName}
									</span>
								)}
							</>
						}
						action={
							canEdit && (
								<DeleteButton
									label="Hapus log"
									deleting={deletingId === log.id}
									onClick={() => handleDelete(log.id)}
								/>
							)
						}
					>
						<p className="text-sm leading-relaxed whitespace-pre-wrap text-slate-800">
							{log.summary}
						</p>
						{log.result && (
							<p className="text-sm text-slate-600">
								<span className="font-medium text-slate-700">Hasil:</span>{" "}
								{log.result}
							</p>
						)}
					</LogItem>
				))}
			</LogList>
		</div>
	);
}

// ── Sub-component: Interview Section ─────────────────────────────────────────

function InterviewSection({
	studentId,
	logs,
	canEdit,
	onRefresh,
}: {
	studentId: number;
	logs: InterviewLog[];
	canEdit: boolean;
	onRefresh: () => void;
}) {
	const [showForm, setShowForm] = useState(false);
	const [formData, setFormData] = useState({
		interviewDate: new Date().toISOString().split("T")[0],
		companyName: "",
		country: "",
		result: "Menunggu",
		notes: "",
	});
	const [isSaving, setIsSaving] = useState(false);
	const [deletingId, setDeletingId] = useState<number | null>(null);
	const uid = useId();

	const handleAdd = async () => {
		if (!formData.companyName.trim()) {
			toast.error("Nama perusahaan tidak boleh kosong");
			return;
		}
		setIsSaving(true);
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/pa/interview`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${getToken()}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					interviewDate: new Date(formData.interviewDate).toISOString(),
					companyName: formData.companyName,
					country: formData.country || null,
					result: formData.result,
					notes: formData.notes || null,
				}),
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Log interview berhasil disimpan");
			setShowForm(false);
			setFormData((p) => ({
				...p,
				companyName: "",
				country: "",
				notes: "",
				result: "Menunggu",
			}));
			onRefresh();
		} catch {
			toast.error("Gagal menyimpan log interview");
		} finally {
			setIsSaving(false);
		}
	};

	const handleDelete = async (id: number) => {
		setDeletingId(id);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/interview/${id}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Log dihapus");
			onRefresh();
		} catch {
			toast.error("Gagal menghapus log");
		} finally {
			setDeletingId(null);
		}
	};

	return (
		<div className="space-y-4">
			<SubSectionHeader
				title="Riwayat interview"
				count={logs.length}
				showAdd={canEdit && !showForm}
				addLabel="Tambah interview"
				onAdd={() => setShowForm(true)}
			/>

			{canEdit && showForm && (
				<FormPanel title="Log interview baru">
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div className="space-y-1.5">
							<Label htmlFor={`${uid}-date`} className={labelClass}>
								Tanggal interview *
							</Label>
							<Input
								id={`${uid}-date`}
								type="date"
								value={formData.interviewDate}
								onChange={(e) =>
									setFormData((p) => ({
										...p,
										interviewDate: e.target.value,
									}))
								}
								className={fieldClass}
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor={`${uid}-company`} className={labelClass}>
								Nama perusahaan *
							</Label>
							<Input
								id={`${uid}-company`}
								placeholder="Contoh: Hilton Hotel"
								value={formData.companyName}
								onChange={(e) =>
									setFormData((p) => ({
										...p,
										companyName: e.target.value,
									}))
								}
								className={fieldClass}
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor={`${uid}-country`} className={labelClass}>
								Negara tujuan (opsional)
							</Label>
							<Input
								id={`${uid}-country`}
								placeholder="Contoh: Jepang, Malaysia"
								value={formData.country}
								onChange={(e) =>
									setFormData((p) => ({
										...p,
										country: e.target.value,
									}))
								}
								className={fieldClass}
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor={`${uid}-result`} className={labelClass}>
								Hasil interview *
							</Label>
							<Select
								value={formData.result}
								onValueChange={(v) =>
									setFormData((p) => ({ ...p, result: v ?? "Menunggu" }))
								}
							>
								<SelectTrigger
									id={`${uid}-result`}
									className={cn(fieldClass, "w-full")}
								>
									<SelectValue>{formData.result}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="Menunggu">Menunggu</SelectItem>
									<SelectItem value="Lulus">Lulus</SelectItem>
									<SelectItem value="Tidak Lulus">Tidak Lulus</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={`${uid}-notes`} className={labelClass}>
							Catatan pendampingan (opsional)
						</Label>
						<Textarea
							id={`${uid}-notes`}
							placeholder="Catatan evaluasi jalannya interview"
							value={formData.notes}
							onChange={(e) =>
								setFormData((p) => ({ ...p, notes: e.target.value }))
							}
							rows={2}
							className="resize-none bg-white text-sm"
						/>
					</div>

					<FormActions
						onCancel={() => setShowForm(false)}
						onSave={handleAdd}
						saving={isSaving}
						disabled={isSaving || !formData.companyName.trim()}
						saveLabel="Simpan interview"
					/>
				</FormPanel>
			)}

			<LogList
				isEmpty={logs.length === 0 && !showForm}
				empty="Belum ada riwayat pendampingan interview."
			>
				{logs.map((log) => (
					<LogItem
						key={log.id}
						meta={
							<>
								{formatDate(log.interviewDate)} ·{" "}
								<span className={toneClass(log.result)}>
									{log.result || "Menunggu"}
								</span>
							</>
						}
						action={
							canEdit && (
								<DeleteButton
									label="Hapus log"
									deleting={deletingId === log.id}
									onClick={() => handleDelete(log.id)}
								/>
							)
						}
					>
						<p className="text-sm font-medium text-slate-900">
							{log.companyName}
							{log.country && (
								<span className="font-normal text-slate-500">
									{" "}
									· {log.country}
								</span>
							)}
						</p>
						{log.notes && (
							<p className="text-sm leading-relaxed whitespace-pre-wrap text-slate-600">
								{log.notes}
							</p>
						)}
					</LogItem>
				))}
			</LogList>
		</div>
	);
}

// ── Sub-component: Student Notes Section ─────────────────────────────────────

function StudentNotesSection({
	studentId,
	noteType,
	title,
	notes,
	canEdit,
	onRefresh,
}: {
	studentId: number;
	noteType: "kedisiplinan" | "internal";
	title: string;
	notes: StudentNote[];
	canEdit: boolean;
	onRefresh: () => void;
}) {
	const [showForm, setShowForm] = useState(false);
	const [formContent, setFormContent] = useState("");
	const [formDate, setFormDate] = useState(
		() => new Date().toISOString().split("T")[0],
	);
	const [formCategory, setFormCategory] = useState("umum");
	const [isSaving, setIsSaving] = useState(false);
	const [deletingId, setDeletingId] = useState<number | null>(null);
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);
	const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
	const uid = useId();

	const handleAdd = async () => {
		if (!formContent.trim()) {
			toast.error("Catatan tidak boleh kosong");
			return;
		}
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/student-notes`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						type: noteType,
						content: formContent.trim(),
						date: formDate
							? new Date(formDate).toISOString()
							: new Date().toISOString(),
						category: noteType === "kedisiplinan" ? formCategory : undefined,
					}),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Catatan berhasil ditambahkan");
			setShowForm(false);
			setFormContent("");
			setFormCategory("umum");
			onRefresh();
		} catch {
			toast.error("Gagal menyimpan catatan");
		} finally {
			setIsSaving(false);
		}
	};

	const handleDelete = async () => {
		if (!pendingDeleteId) return;
		setDeletingId(pendingDeleteId);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/student-notes/${pendingDeleteId}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Catatan berhasil dihapus");
			setShowDeleteDialog(false);
			setPendingDeleteId(null);
			onRefresh();
		} catch {
			toast.error("Gagal menghapus catatan");
		} finally {
			setDeletingId(null);
		}
	};

	return (
		<>
			<div className="space-y-4">
				<SubSectionHeader
					title={title}
					count={notes.length}
					showAdd={canEdit && !showForm}
					addLabel="Tambah catatan"
					onAdd={() => setShowForm(true)}
				/>

				{canEdit && showForm && (
					<FormPanel title={`${title} baru`}>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor={`${uid}-date`} className={labelClass}>
									{noteType === "kedisiplinan"
										? "Tanggal kejadian / catatan"
										: "Tanggal catatan"}
								</Label>
								<Input
									id={`${uid}-date`}
									type="date"
									value={formDate}
									onChange={(e) => setFormDate(e.target.value)}
									className={fieldClass}
									required={noteType === "kedisiplinan"}
								/>
							</div>

							{noteType === "kedisiplinan" && (
								<div className="space-y-1.5">
									<Label htmlFor={`${uid}-category`} className={labelClass}>
										Kategori kedisiplinan
									</Label>
									<Select
										value={formCategory}
										onValueChange={(val) => setFormCategory(val || "umum")}
									>
										<SelectTrigger
											id={`${uid}-category`}
											className={cn(fieldClass, "w-full")}
										>
											<SelectValue placeholder="Pilih kategori">
												{getDisciplineCategoryConfig(formCategory).label}
											</SelectValue>
										</SelectTrigger>
										<SelectContent className="w-auto min-w-(--anchor-width)">
											{Object.entries(DISCIPLINE_CATEGORIES).map(
												([key, cfg]) => (
													<SelectItem key={key} value={key}>
														{cfg.label}
													</SelectItem>
												),
											)}
										</SelectContent>
									</Select>
								</div>
							)}
						</div>

						<div className="space-y-1.5">
							<div className="flex items-baseline justify-between gap-2">
								<Label htmlFor={`${uid}-content`} className={labelClass}>
									Isi catatan
								</Label>
								<span className="text-xs text-slate-400 tabular-nums">
									{formContent.length} karakter
								</span>
							</div>
							<Textarea
								id={`${uid}-content`}
								placeholder={`Tuliskan isi ${title.toLowerCase()}`}
								value={formContent}
								onChange={(e) => setFormContent(e.target.value)}
								rows={3}
								className="resize-none bg-white text-sm"
								autoFocus
							/>
						</div>

						<FormActions
							onCancel={() => {
								setShowForm(false);
								setFormContent("");
							}}
							onSave={handleAdd}
							saving={isSaving}
							disabled={isSaving || !formContent.trim()}
							saveLabel="Simpan catatan"
						/>
					</FormPanel>
				)}

				<LogList
					isEmpty={notes.length === 0 && !showForm}
					empty={`Belum ada ${title.toLowerCase()}.`}
					className="max-h-[460px] overflow-y-auto pr-1"
				>
					{notes.map((note) => {
						const catConfig =
							noteType === "kedisiplinan"
								? getDisciplineCategoryConfig(note.category)
								: null;
						return (
							<LogItem
								key={note.id}
								meta={
									<>
										{formatDate(note.date || note.createdAt)}
										{catConfig && (
											<>
												{" · "}
												<span className={toneClass(note.category)}>
													{catConfig.label}
												</span>
											</>
										)}
										{note.createdByUser?.fullName &&
											` · ${note.createdByUser.fullName}`}
									</>
								}
								action={
									canEdit && (
										<DeleteButton
											label="Hapus catatan"
											deleting={deletingId === note.id}
											onClick={() => {
												setPendingDeleteId(note.id);
												setShowDeleteDialog(true);
											}}
										/>
									)
								}
							>
								<p className="text-sm leading-relaxed whitespace-pre-wrap text-slate-800">
									{note.content}
								</p>
							</LogItem>
						);
					})}
				</LogList>
			</div>

			<AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Hapus catatan?</AlertDialogTitle>
						<AlertDialogDescription>
							Catatan ini akan dihapus permanen dan tidak dapat dipulihkan.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={!!deletingId}>Batal</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDelete}
							disabled={!!deletingId}
							className="bg-rose-600 text-white hover:bg-rose-700"
						>
							{deletingId && (
								<Loader2
									className="mr-1.5 h-4 w-4 animate-spin"
									aria-hidden="true"
								/>
							)}
							Hapus
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

// ── Main Component ────────────────────────────────────────────────────────────

export function TabKonseling({ studentId, canEdit }: Props) {
	const [paData, setPaData] = useState<PAData | null>(null);
	const [isLoading, setIsLoading] = useState(true);

	const fetchData = useCallback(async () => {
		setIsLoading(true);
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/pa`, {
				headers: { Authorization: `Bearer ${getToken()}` },
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			const d = json.data;
			setPaData({
				counselingLogs: d.counselingLogs ?? [],
				tripartiteLogs: d.tripartiteLogs ?? [],
				interviewLogs: d.interviewLogs ?? [],
				studentNotes: d.studentNotes ?? [],
			});
		} catch {
			toast.error("Gagal memuat data konseling");
		} finally {
			setIsLoading(false);
		}
	}, [studentId]);

	useEffect(() => {
		fetchData();
	}, [fetchData]);

	if (isLoading) {
		return (
			<div
				className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500"
				role="status"
			>
				<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
				Memuat konseling dan catatan…
			</div>
		);
	}

	if (!paData) return null;

	const konselingLogs = paData.counselingLogs.filter(
		(l) => l.type === "konseling",
	);
	const konselingMentalLogs = paData.counselingLogs.filter(
		(l) => l.type === "konseling_mental",
	);
	const tripartiteOrangTua = paData.tripartiteLogs.filter(
		(l) => l.contactType === "Orang Tua",
	);
	const tripartiteLapangan = paData.tripartiteLogs.filter(
		(l) => l.contactType !== "Orang Tua",
	);
	const kedisiplinanNotes = paData.studentNotes.filter(
		(n) => n.type === "kedisiplinan",
	);
	const internalNotes = paData.studentNotes.filter(
		(n) => n.type === "internal",
	);

	return (
		<div className="space-y-6">
			<SectionCard
				title="Konseling"
				subtitle="akademik dan kesiapan mental"
				count={konselingLogs.length + konselingMentalLogs.length}
				defaultOpen
			>
				<div className="divide-y divide-slate-100 *:py-6 *:first:pt-0 *:last:pb-0">
					<CounselingSection
						studentId={studentId}
						type="konseling"
						title="Konseling akademik"
						logs={konselingLogs}
						canEdit={canEdit}
						onRefresh={fetchData}
					/>
					<CounselingSection
						studentId={studentId}
						type="konseling_mental"
						title="Kesiapan mental"
						logs={konselingMentalLogs}
						canEdit={canEdit}
						onRefresh={fetchData}
					/>
				</div>
			</SectionCard>

			<SectionCard
				title="Komunikasi tripartit"
				subtitle="orang tua dan pihak lapangan"
				count={tripartiteOrangTua.length + tripartiteLapangan.length}
				defaultOpen
			>
				<div className="divide-y divide-slate-100 *:py-6 *:first:pt-0 *:last:pb-0">
					<TripartiteSection
						studentId={studentId}
						sectionLabel="Orang tua / wali"
						filterType="orang-tua"
						logs={tripartiteOrangTua}
						canEdit={canEdit}
						onRefresh={fetchData}
					/>
					<TripartiteSection
						studentId={studentId}
						sectionLabel="Pihak lapangan / mitra"
						filterType="lapangan"
						logs={tripartiteLapangan}
						canEdit={canEdit}
						onRefresh={fetchData}
					/>
				</div>
			</SectionCard>

			<SectionCard
				title="Pendampingan interview magang"
				count={paData.interviewLogs.length}
				defaultOpen
			>
				<InterviewSection
					studentId={studentId}
					logs={paData.interviewLogs}
					canEdit={canEdit}
					onRefresh={fetchData}
				/>
			</SectionCard>

			<SectionCard
				title="Kedisiplinan dan evaluasi"
				count={kedisiplinanNotes.length + internalNotes.length}
				defaultOpen
			>
				<div className="divide-y divide-slate-100 *:py-6 *:first:pt-0 *:last:pb-0">
					<StudentNotesSection
						studentId={studentId}
						noteType="kedisiplinan"
						title="Catatan kedisiplinan"
						notes={kedisiplinanNotes}
						canEdit={canEdit}
						onRefresh={fetchData}
					/>
					<StudentNotesSection
						studentId={studentId}
						noteType="internal"
						title="Catatan evaluasi internal"
						notes={internalNotes}
						canEdit={canEdit}
						onRefresh={fetchData}
					/>
				</div>
			</SectionCard>
		</div>
	);
}
