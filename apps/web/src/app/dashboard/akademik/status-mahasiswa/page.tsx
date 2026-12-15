"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ProfileRequestList } from "@/components/panels/akademik/ProfileRequestList";
import { StatusRequestList } from "@/components/panels/akademik/StatusRequestList";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TablePagination } from "@/components/ui/TablePagination";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";

/**
 * Status Mahasiswa (AKD-183–197, UI-047): pengajuan cuti/aktif kembali/
 * mengundurkan diri, daftar pantau (tidak aktif > 1 semester, cuti habis),
 * surat peringatan, dan usulan DO ke Direksi.
 */

type WatchStudent = {
	id: number;
	name: string;
	nim: string | null;
	cohort?: number;
	note?: string;
};
type Warning = {
	id: number;
	studentId: number;
	letterNumber: string;
	level: number;
	issuedAt: string;
	reason: string;
	considerationNote: string | null;
};

async function call(path: string, init?: RequestInit) {
	const res = await fetch(`${API_URL}/student-status${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${getToken()}`,
		},
		cache: "no-store",
	});
	const json = await res.json().catch(() => ({}));
	return { ok: res.ok && json?.success, json };
}

export default function StatusMahasiswaPage() {
	const [inactive, setInactive] = useState<WatchStudent[]>([]);
	const [cutiExpired, setCutiExpired] = useState<WatchStudent[]>([]);
	const [overStudyLimit, setOverStudyLimit] = useState<WatchStudent[]>([]);
	const [warnings, setWarnings] = useState<Warning[]>([]);
	const [target, setTarget] = useState<WatchStudent | null>(null);
	const [mode, setMode] = useState<"sp" | "do" | null>(null);
	const [form, setForm] = useState({
		letterNumber: "",
		level: "1",
		issuedAt: new Date().toISOString().slice(0, 10),
		reason: "",
		evidence: "",
		considerationNote: "",
	});
	const [busy, setBusy] = useState(false);
	const [tab, setTab] = useState("inactive");
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);

	const load = async () => {
		const { ok, json } = await call("/watchlist");
		if (ok) {
			setInactive(json.data.inactive || []);
			setCutiExpired(json.data.cutiExpired || []);
			setOverStudyLimit(json.data.overStudyLimit || []);
			setWarnings(json.data.warnings || []);
		}
	};

	useEffect(() => {
		load();
	}, []);

	const open = (s: WatchStudent, m: "sp" | "do") => {
		setTarget(s);
		setMode(m);
		setForm({
			...form,
			letterNumber: "",
			reason: "",
			evidence: "",
			considerationNote: "",
		});
	};

	const submit = async () => {
		if (!target || !mode) return;
		setBusy(true);
		const { ok, json } =
			mode === "sp"
				? await call("/warnings", {
						method: "POST",
						body: JSON.stringify({
							studentId: target.id,
							letterNumber: form.letterNumber,
							level: Number(form.level),
							issuedAt: form.issuedAt,
							reason: form.reason,
							evidence: form.evidence || undefined,
							considerationNote: form.considerationNote || undefined,
						}),
					})
				: await call("/do-proposals", {
						method: "POST",
						body: JSON.stringify({
							studentId: target.id,
							reason: form.reason,
							evidence: form.evidence,
						}),
					});
		setBusy(false);
		if (!ok) {
			toast.error(json?.message || "Belum tersimpan");
			return;
		}
		toast.success(
			mode === "sp"
				? "Surat peringatan dicatat"
				: "Usulan DO dikirim ke Direksi",
		);
		setTarget(null);
		setMode(null);
		load();
	};

	const warningsOf = (id: number) => warnings.filter((w) => w.studentId === id);

	const closeForm = () => {
		setTarget(null);
		setMode(null);
	};

	const PAGE_SIZE = 10;
	const spText = (sp: Warning[]) =>
		sp.length > 0
			? `${sp.length} surat · terakhir ${sp[0].letterNumber}`
			: "Belum ada";

	const watchList = (hint: string, list: WatchStudent[]) => {
		const term = q.trim().toLowerCase();
		// Yang sudah punya SP di atas (paling dekat ke DO); sort stabil menjaga urutan asal
		const rows = list
			.filter(
				(s) =>
					!term ||
					s.name.toLowerCase().includes(term) ||
					(s.nim ?? "").toLowerCase().includes(term),
			)
			.map((s) => ({ s, sp: warningsOf(s.id) }))
			.sort((a, b) => b.sp.length - a.sp.length);
		const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
		return (
			<>
				<p className="hidden px-4 pb-3 text-sm text-slate-500 sm:block sm:px-6">
					{hint}
				</p>
				<Table>
					<TableHeader className="hidden bg-slate-50 md:table-header-group">
						<TableRow className="hover:bg-transparent">
							<TableHead className="px-4 text-xs font-semibold text-slate-600 sm:px-6">
								Mahasiswa
							</TableHead>
							<TableHead className="hidden w-28 text-xs font-semibold text-slate-600 md:table-cell">
								NIM
							</TableHead>
							<TableHead className="hidden w-24 text-xs font-semibold text-slate-600 md:table-cell">
								Angkatan
							</TableHead>
							<TableHead className="hidden text-xs font-semibold text-slate-600 md:table-cell">
								Surat peringatan
							</TableHead>
							<TableHead className="px-4 text-right text-xs font-semibold text-slate-600 sm:px-6">
								Aksi
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.length === 0 ? (
							<TableRow className="hover:bg-transparent">
								<TableCell
									colSpan={5}
									className="px-4 py-6 text-center text-sm text-slate-500"
								>
									{term
										? "Tidak ada yang cocok dengan pencarian."
										: "Tidak ada mahasiswa."}
								</TableCell>
							</TableRow>
						) : (
							pageRows.map(({ s, sp }) => (
								<TableRow key={s.id}>
									<TableCell className="whitespace-normal px-4 py-3 sm:px-6">
										<Link
											href={`/dashboard/students/${s.id}`}
											title={s.note}
											className="font-medium text-slate-900 break-words hover:text-[#0517B0] hover:underline"
										>
											{s.name}
										</Link>
										<p className="text-xs text-slate-500 md:hidden">
											{s.nim || "NIM belum ada"} · SP: {spText(sp)}
										</p>
									</TableCell>
									<TableCell className="hidden text-sm tabular-nums text-slate-700 md:table-cell">
										{s.nim || "-"}
									</TableCell>
									<TableCell className="hidden text-sm text-slate-700 md:table-cell">
										{s.cohort ?? "-"}
									</TableCell>
									<TableCell
										className={`hidden text-sm md:table-cell ${sp.length > 0 ? "font-medium text-amber-700" : "text-slate-500"}`}
									>
										{spText(sp)}
									</TableCell>
									<TableCell className="px-4 text-right sm:px-6">
										<div className="flex items-center justify-end gap-1.5">
											<Button
												variant="outline"
												onClick={() => open(s, "sp")}
												title="Catat surat peringatan"
												className="h-11 px-3 text-xs font-semibold sm:h-9"
											>
												Catat SP
											</Button>
											<DropdownMenu>
												<DropdownMenuTrigger
													aria-label={`Aksi lain untuk ${s.name}`}
													className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 sm:h-9 sm:w-9"
												>
													<MoreHorizontal className="h-4 w-4" />
												</DropdownMenuTrigger>
												<DropdownMenuContent align="end">
													<DropdownMenuItem
														disabled={sp.length === 0}
														onClick={() => open(s, "do")}
													>
														{sp.length === 0
															? "Usulkan DO (beri SP dulu)"
															: "Usulkan DO"}
													</DropdownMenuItem>
												</DropdownMenuContent>
											</DropdownMenu>
										</div>
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
				<div className="px-4 sm:px-6">
					<TablePagination
						currentPage={page}
						totalItems={rows.length}
						pageSize={PAGE_SIZE}
						onPageChange={setPage}
						itemName="mahasiswa"
					/>
				</div>
			</>
		);
	};

	return (
		<div className="space-y-6 pb-12">
			<div className="min-w-0">
				<h1 className="text-xl sm:text-2xl font-bold text-slate-900">
					Status Mahasiswa
				</h1>
				<p className="text-slate-500 text-xs sm:text-sm mt-0.5">
					Cuti, aktif kembali, pengunduran diri, surat peringatan, usulan DO,
					dan pengajuan ubah data profil.
				</p>
			</div>

			<StatusRequestList variant="akademik" />

			<ProfileRequestList />

			<section className="rounded-xl border border-slate-200 bg-white">
				<Tabs
					value={tab}
					onValueChange={(v) => {
						setTab(String(v));
						setPage(1);
					}}
				>
					<div className="flex flex-col gap-3 p-4 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
						<div className="space-y-3">
							<h2 className="text-base font-semibold text-slate-900">
								Daftar pantau
							</h2>
							<TabsList className="grid h-auto w-full grid-cols-3 sm:inline-flex sm:w-fit">
								<TabsTrigger
									value="inactive"
									className="min-h-11 whitespace-normal px-2 text-xs leading-tight sm:whitespace-nowrap sm:px-4 sm:text-sm"
								>
									Tidak aktif ({inactive.length})
								</TabsTrigger>
								<TabsTrigger
									value="cuti"
									className="min-h-11 whitespace-normal px-2 text-xs leading-tight sm:whitespace-nowrap sm:px-4 sm:text-sm"
								>
									Cuti habis ({cutiExpired.length})
								</TabsTrigger>
								<TabsTrigger
									value="limit"
									className="min-h-11 whitespace-normal px-2 text-xs leading-tight sm:whitespace-nowrap sm:px-4 sm:text-sm"
								>
									Batas studi ({overStudyLimit.length})
								</TabsTrigger>
							</TabsList>
						</div>
						<Input
							id="watchSearch"
							type="search"
							placeholder="Cari nama atau NIM"
							aria-label="Cari mahasiswa di daftar pantau"
							value={q}
							onChange={(e) => {
								setQ(e.target.value);
								setPage(1);
							}}
							className="h-11 w-full sm:h-9 lg:w-64"
						/>
					</div>
					<TabsContent value="inactive">
						{watchList(
							"Tidak aktif lebih dari 1 semester: tidak mengisi KRS di 2 periode terakhir dan tidak sedang cuti.",
							inactive,
						)}
					</TabsContent>
					<TabsContent value="cuti">
						{watchList(
							"Cuti sudah selesai tetapi belum mengajukan aktif kembali — masuk alur DO.",
							cutiExpired,
						)}
					</TabsContent>
					<TabsContent value="limit">
						{watchList(
							"Sudah memakai 10 semester (semester cuti tidak dihitung). Perlu keputusan Akademik.",
							overStudyLimit,
						)}
					</TabsContent>
				</Tabs>
			</section>

			<Dialog
				open={Boolean(target && mode)}
				onOpenChange={(o) => {
					if (!o) closeForm();
				}}
			>
				<DialogContent className="max-h-[90vh] space-y-1 overflow-y-auto sm:max-w-xl sm:p-6">
					{target && mode && (
						<>
							<DialogHeader>
								<DialogTitle className="pr-8 text-base font-semibold text-slate-900">
									{mode === "sp" ? "Surat peringatan" : "Usulan DO"} ·{" "}
									{target.name}
								</DialogTitle>
								<p className="text-xs text-slate-500">
									IPK rendah cukup diberi peringatan akademik, bukan alasan DO.
								</p>
							</DialogHeader>
							{mode === "sp" && (
								<div className="grid gap-3 sm:grid-cols-3">
									<div className="space-y-1.5">
										<Label htmlFor="spNumber">Nomor surat</Label>
										<Input
											id="spNumber"
											value={form.letterNumber}
											onChange={(e) =>
												setForm({ ...form, letterNumber: e.target.value })
											}
											className="h-11"
										/>
									</div>
									<div className="space-y-1.5">
										<Label htmlFor="spLevel">Tingkat (SP 1–3)</Label>
										<Input
											id="spLevel"
											type="number"
											min={1}
											max={3}
											value={form.level}
											onChange={(e) =>
												setForm({ ...form, level: e.target.value })
											}
											className="h-11"
										/>
									</div>
									<div className="space-y-1.5">
										<Label htmlFor="spDate">Tanggal</Label>
										<Input
											id="spDate"
											type="date"
											value={form.issuedAt}
											onChange={(e) =>
												setForm({ ...form, issuedAt: e.target.value })
											}
											className="h-11"
										/>
									</div>
								</div>
							)}
							<div className="space-y-1.5">
								<Label htmlFor="stReason">Alasan</Label>
								<Textarea
									id="stReason"
									value={form.reason}
									onChange={(e) => setForm({ ...form, reason: e.target.value })}
									className="min-h-20"
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="stEvidence">
									Bukti {mode === "do" ? "(wajib)" : "(opsional)"}
								</Label>
								<Textarea
									id="stEvidence"
									placeholder="Contoh: tidak mengisi KRS 2026/2027 Ganjil & Genap, tidak ada kabar"
									value={form.evidence}
									onChange={(e) =>
										setForm({ ...form, evidence: e.target.value })
									}
									className="min-h-16"
								/>
							</div>
							{mode === "sp" && (
								<div className="space-y-1.5">
									<Label htmlFor="stConsider">Pertimbangan / kompensasi</Label>
									<Textarea
										id="stConsider"
										value={form.considerationNote}
										onChange={(e) =>
											setForm({ ...form, considerationNote: e.target.value })
										}
										className="min-h-16"
									/>
								</div>
							)}
							<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
								<Button variant="outline" onClick={closeForm} className="h-11">
									Batal
								</Button>
								<Button
									onClick={submit}
									disabled={
										busy ||
										!form.reason.trim() ||
										(mode === "sp" && !form.letterNumber.trim()) ||
										(mode === "do" && !form.evidence.trim())
									}
									className="h-11 bg-[#0517B0] hover:bg-[#0517B0]/90 text-white"
								>
									{mode === "sp"
										? "Simpan surat peringatan"
										: "Kirim usulan ke Direksi"}
								</Button>
							</div>
						</>
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}
