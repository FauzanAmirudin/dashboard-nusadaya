"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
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
import { DEFAULT_ROMBEL_OPTIONS } from "@/constants/rooms";
import { API_URL, api, getToken } from "@/lib/eden";
import { filterNumeric, preventNonNumericKey } from "@/utils/form-validators";
import { FormSection } from "./FormSection";

interface TabDataMahasiswaProps {
	studentId: number;
	studentData?: {
		nim?: string | null;
		studentStatus?: string | null;
		paId?: number | null;
		rombel?: string | null;
	};
	canEdit: boolean;
	onUpdate: () => void;
}

const STATUS_OPTIONS = [
	{
		value: "aktif",
		label: "Aktif",
		color: "bg-emerald-50 text-emerald-700 border-emerald-200",
		dot: "bg-emerald-500",
	},
	{
		value: "cuti",
		label: "Cuti",
		color: "bg-amber-50 text-amber-700 border-amber-200",
		dot: "bg-amber-500",
	},
	{
		value: "dropout",
		label: "Drop Out",
		color: "bg-rose-50 text-rose-700 border-rose-200",
		dot: "bg-rose-500",
	},
	{
		value: "mengundurkan_diri",
		label: "Mengundurkan Diri",
		color: "bg-orange-50 text-orange-700 border-orange-200",
		dot: "bg-orange-500",
	},
	{
		value: "menunggu_pembayaran",
		label: "Menunggu Pembayaran",
		color: "bg-slate-50 text-slate-700 border-slate-200",
		dot: "bg-slate-500",
	},
	{
		value: "lulus",
		label: "Lulus",
		color: "bg-blue-50 text-blue-700 border-blue-200",
		dot: "bg-blue-500",
	},
];

function formatToTitleCase(str: string | null | undefined): string {
	if (!str) return "Aktif";
	return str
		.replace(/_/g, " ")
		.split(" ")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
		.join(" ");
}

function getStatusConfig(val: string | null | undefined) {
	const normalized = (val || "aktif").toLowerCase();
	const found = STATUS_OPTIONS.find((o) => o.value === normalized);
	if (found) return found;

	return {
		value: normalized,
		label: formatToTitleCase(val),
		color: "bg-slate-100 text-slate-700 border-slate-200",
		dot: "bg-slate-500",
	};
}

const FIELD_CLASS = "h-11 border-slate-200 bg-white text-base sm:text-sm";
const SAVE_BUTTON_CLASS =
	"h-11 w-full bg-[#0517B0] px-6 text-sm font-semibold text-white hover:bg-blue-800 sm:w-auto";

export function TabDataMahasiswa({
	studentId,
	studentData,
	canEdit,
	onUpdate,
}: TabDataMahasiswaProps) {
	// ── 1. Status Mahasiswa ──────────────────────────────
	const [selectedStatus, setSelectedStatus] = useState<string>(
		studentData?.studentStatus || "aktif",
	);
	const [isSavingStatus, setIsSavingStatus] = useState(false);

	// ── 2. NIM ───────────────────────────────────────────
	const [nim, setNim] = useState<string>(studentData?.nim || "");
	const [isSavingNim, setIsSavingNim] = useState(false);
	const [clearanceStatus, setClearanceStatus] = useState<{
		pmbCleared: boolean;
		financeCleared: boolean;
		canReleaseNim: boolean;
	}>({
		pmbCleared: false,
		financeCleared: false,
		canReleaseNim: false,
	});
	const [isLoadingClearance, setIsLoadingClearance] = useState(true);

	const fetchClearance = async () => {
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/clearance-status`,
				{
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (res.ok) {
				const json = await res.json();
				if (json.success && json.data) {
					setClearanceStatus(json.data);
				}
			}
		} catch (err) {
			console.error("Gagal mengambil status clearance", err);
		} finally {
			setIsLoadingClearance(false);
		}
	};

	useEffect(() => {
		fetchClearance();
	}, [studentId, studentData?.studentStatus, studentData?.nim]);

	// ── 3. PA (Pembimbing Akademik) ──────────────────────
	const [paList, setPaList] = useState<{ id: number; fullName: string }[]>([]);
	const [selectedPaId, setSelectedPaId] = useState<string>(
		studentData?.paId ? String(studentData.paId) : "",
	);
	const [isSavingPa, setIsSavingPa] = useState(false);

	// ── 4. Rombel (Rombongan Belajar) ───────────────────
	const [selectedRombel, setSelectedRombel] = useState<string>(
		studentData?.rombel || "Kelas A",
	);
	const [isSavingRombel, setIsSavingRombel] = useState(false);

	// Real-time synchronization from props
	useEffect(() => {
		setSelectedStatus(studentData?.studentStatus || "aktif");
		setNim(studentData?.nim || "");
		setSelectedPaId(studentData?.paId ? String(studentData.paId) : "");
		setSelectedRombel(studentData?.rombel || "Kelas A");
	}, [
		studentData?.studentStatus,
		studentData?.nim,
		studentData?.paId,
		studentData?.rombel,
	]);

	// Fetch PA list
	useEffect(() => {
		const fetchPaList = async () => {
			try {
				const res = await api.students["pa-list"].get();
				if (res.data?.success && res.data.data) {
					setPaList(res.data.data as { id: number; fullName: string }[]);
				}
			} catch (err) {
				console.error("Failed fetching PA list", err);
			}
		};
		fetchPaList();
	}, []);

	// Look up active PA name
	const currentPa = useMemo(() => {
		const targetId = studentData?.paId;
		if (!targetId) return null;
		return paList.find((p) => p.id === targetId) || null;
	}, [paList, studentData?.paId]);

	// Has NIM already been assigned?
	const isAlreadyHasNim = Boolean(studentData?.nim);
	// Can edit NIM: HANYA KETIKA pembayaran awal atau DP sudah lunas dan terverifikasi di panel Finance
	const canEditNim = Boolean(canEdit && clearanceStatus.financeCleared);

	// ── Save Handlers ─────────────────────────────────────
	const handleSaveStatus = async () => {
		if (!canEdit) return;
		setIsSavingStatus(true);
		try {
			const res = await api.students[studentId.toString()][
				"student-status"
			].patch({
				studentStatus: selectedStatus,
			});
			if (res.error) {
				toast.error("Gagal memperbarui status mahasiswa");
			} else {
				toast.success("Status mahasiswa berhasil diperbarui");
				onUpdate();
				fetchClearance();
			}
		} catch (err) {
			toast.error("Terjadi kesalahan jaringan saat menyimpan status");
		} finally {
			setIsSavingStatus(false);
		}
	};

	const handleSaveNim = async () => {
		if (!canEditNim) return;
		setIsSavingNim(true);
		try {
			const res = await api.students[studentId.toString()].nim.patch({ nim });
			if (res.error) {
				const msg =
					(res.error as any)?.value?.message ?? "Gagal memperbarui NIM";
				toast.error(msg);
			} else {
				toast.success("NIM berhasil diperbarui");
				onUpdate();
				fetchClearance();
			}
		} catch (err) {
			toast.error("Terjadi kesalahan jaringan saat menyimpan NIM");
		} finally {
			setIsSavingNim(false);
		}
	};

	const handleAutoGenerateNim = async () => {
		if (!canEditNim) return;
		setIsSavingNim(true);
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/generate-nim`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${getToken()}`,
					"Content-Type": "application/json",
				},
			});
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success(
					json.message ||
						`NIM resmi ${json.nim} berhasil diterbitkan otomatis!`,
				);
				setNim(json.nim);
				onUpdate();
				fetchClearance();
			} else {
				toast.error(json.message || "Gagal menerbitkan NIM otomatis");
			}
		} catch (err) {
			toast.error("Terjadi kesalahan jaringan saat menerbitkan NIM");
		} finally {
			setIsSavingNim(false);
		}
	};

	const handleSavePa = async () => {
		if (!canEdit) return;
		setIsSavingPa(true);
		try {
			const paId =
				selectedPaId && selectedPaId !== "none"
					? parseInt(selectedPaId, 10)
					: null;
			const res = await api.students[studentId.toString()].pa.patch({ paId });
			if (res.error) {
				toast.error("Gagal memperbarui Pembimbing Akademik");
			} else {
				toast.success("Pembimbing Akademik berhasil diperbarui");
				onUpdate();
			}
		} catch (err) {
			toast.error("Terjadi kesalahan jaringan saat menyimpan PA");
		} finally {
			setIsSavingPa(false);
		}
	};

	const currentStatusConfig = getStatusConfig(
		studentData?.studentStatus || selectedStatus,
	);

	const handleSaveRombel = async () => {
		if (!canEdit) return;
		setIsSavingRombel(true);
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/rombel`, {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${getToken()}`,
				},
				body: JSON.stringify({ rombel: selectedRombel.trim() }),
			});
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Rombel mahasiswa berhasil diperbarui");
				onUpdate();
			} else {
				toast.error(json?.message || "Gagal memperbarui rombel");
			}
		} catch {
			toast.error("Terjadi kesalahan jaringan saat menyimpan rombel");
		} finally {
			setIsSavingRombel(false);
		}
	};

	return (
		<div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
			{/* ── Status Mahasiswa ── */}
			<FormSection
				title="Status Mahasiswa"
				hint={
					<span className="inline-flex items-center gap-1.5">
						<span
							className={`size-2 rounded-full ${currentStatusConfig.dot}`}
						/>
						{currentStatusConfig.label}
					</span>
				}
			>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium text-slate-700">
						Pilih Status Mahasiswa
					</Label>
					<Select
						value={selectedStatus}
						onValueChange={(v) => setSelectedStatus(v || "aktif")}
						disabled={!canEdit}
					>
						<SelectTrigger className={FIELD_CLASS}>
							<span className="flex items-center gap-2 truncate text-slate-800">
								<span
									className={`size-2 rounded-full ${getStatusConfig(selectedStatus).dot}`}
								/>
								{getStatusConfig(selectedStatus).label}
							</span>
						</SelectTrigger>
						<SelectContent>
							{STATUS_OPTIONS.map((opt) => (
								<SelectItem key={opt.value} value={opt.value}>
									<span className="flex items-center gap-2 text-sm font-medium">
										<span className={`size-2 rounded-full ${opt.dot}`} />
										{opt.label}
									</span>
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<p className="text-xs text-slate-500">
						Mengubah status memengaruhi hak akses dan absensi mahasiswa.
					</p>
				</div>
				{canEdit && (
					<div className="flex sm:justify-end">
						<Button
							onClick={handleSaveStatus}
							disabled={isSavingStatus}
							className={SAVE_BUTTON_CLASS}
						>
							{isSavingStatus && (
								<Loader2 className="mr-1.5 size-4 animate-spin" />
							)}
							Simpan Status
						</Button>
					</div>
				)}
			</FormSection>

			{/* ── NIM ── */}
			<FormSection
				title="NIM"
				hint={
					isAlreadyHasNim ? (
						<span className="font-mono text-slate-700">{studentData?.nim}</span>
					) : (
						"Belum terbit"
					)
				}
			>
				<p className="text-sm text-slate-600">
					PMB {clearanceStatus.pmbCleared ? "sudah ACC" : "belum ACC"} · Finance{" "}
					{clearanceStatus.financeCleared ? "lunas" : "belum lunas"}
				</p>
				{!clearanceStatus.financeCleared && (
					<p className="text-sm text-amber-700">
						NIM terkunci sampai pembayaran registrasi awal (DP) lunas dan
						divalidasi Finance.
					</p>
				)}
				<div className="space-y-1.5">
					<Label className="text-sm font-medium text-slate-700">
						{isAlreadyHasNim ? "Perbarui NIM" : "Input NIM manual"}
					</Label>
					<Input
						placeholder={canEditNim ? "Contoh: 260001" : "NIM terkunci"}
						value={nim}
						onKeyDown={preventNonNumericKey}
						onChange={(e) =>
							setNim(
								filterNumeric(
									e.target.value,
									20,
									"NIM hanya boleh berupa angka numerik",
								),
							)
						}
						disabled={!canEditNim}
						className={`${FIELD_CLASS} font-mono ${
							!canEditNim
								? "cursor-not-allowed bg-slate-100 text-slate-400"
								: ""
						}`}
					/>
				</div>
				{canEdit && (
					<div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
						{!isAlreadyHasNim && clearanceStatus.financeCleared && (
							<Button
								type="button"
								variant="outline"
								onClick={handleAutoGenerateNim}
								disabled={isSavingNim}
								className="h-11 w-full border-slate-200 px-6 text-sm font-semibold text-slate-700 sm:w-auto"
							>
								Terbitkan NIM otomatis
							</Button>
						)}
						<Button
							onClick={handleSaveNim}
							disabled={isSavingNim || !canEditNim}
							className={SAVE_BUTTON_CLASS}
						>
							{isSavingNim && (
								<Loader2 className="mr-1.5 size-4 animate-spin" />
							)}
							{canEditNim
								? isAlreadyHasNim
									? "Simpan NIM"
									: "Rilis & simpan NIM"
								: "NIM terkunci"}
						</Button>
					</div>
				)}
			</FormSection>

			{/* ── Dosen Pembimbing Akademik (PA) ── */}
			<FormSection
				title="Dosen Pembimbing Akademik (PA)"
				hint={currentPa ? currentPa.fullName : "Belum ada"}
			>
				<div className="space-y-1.5">
					<Label className="text-sm font-medium text-slate-700">
						Pilih Dosen PA
					</Label>
					<Select
						value={selectedPaId || "none"}
						onValueChange={(v) =>
							setSelectedPaId(v === "none" ? "" : (v ?? ""))
						}
						disabled={!canEdit}
					>
						<SelectTrigger className={FIELD_CLASS}>
							<span className="truncate text-slate-800">
								{selectedPaId && selectedPaId !== "none"
									? paList.find((p) => String(p.id) === selectedPaId)
											?.fullName ||
										(currentPa?.fullName ?? "Pilih Dosen PA...")
									: "— Belum Ditentukan —"}
							</span>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="none">
								<span className="italic text-slate-400">
									— Belum Ditentukan —
								</span>
							</SelectItem>
							{paList.map((pa) => (
								<SelectItem key={pa.id} value={String(pa.id)}>
									<span className="font-medium text-slate-800">
										{pa.fullName}
									</span>
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				{canEdit && (
					<div className="flex sm:justify-end">
						<Button
							onClick={handleSavePa}
							disabled={isSavingPa}
							className={SAVE_BUTTON_CLASS}
						>
							{isSavingPa && <Loader2 className="mr-1.5 size-4 animate-spin" />}
							Simpan Dosen PA
						</Button>
					</div>
				)}
			</FormSection>

			{/* ── Rombongan Belajar (Rombel) ── */}
			<FormSection
				title="Rombongan Belajar (Rombel)"
				hint={studentData?.rombel || "Kelas A"}
			>
				<div className="space-y-2">
					<Label className="text-sm font-medium text-slate-700">
						Nama Rombel
					</Label>
					<Input
						value={selectedRombel}
						onChange={(e) => setSelectedRombel(e.target.value)}
						placeholder="Cth: Kelas A, Kelas B..."
						disabled={!canEdit}
						className={FIELD_CLASS}
					/>
					<div className="flex flex-wrap gap-2">
						{DEFAULT_ROMBEL_OPTIONS.map((opt) => (
							<button
								key={opt}
								type="button"
								onClick={() => setSelectedRombel(opt)}
								disabled={!canEdit}
								className={`h-11 rounded-lg border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 disabled:opacity-50 sm:h-9 ${
									selectedRombel === opt
										? "border-[#0517B0] bg-[#0517B0] text-white"
										: "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
								}`}
							>
								{opt}
							</button>
						))}
					</div>
				</div>
				{canEdit && (
					<div className="flex sm:justify-end">
						<Button
							onClick={handleSaveRombel}
							disabled={isSavingRombel}
							className={SAVE_BUTTON_CLASS}
						>
							{isSavingRombel && (
								<Loader2 className="mr-1.5 size-4 animate-spin" />
							)}
							Simpan Rombel
						</Button>
					</div>
				)}
			</FormSection>
		</div>
	);
}
