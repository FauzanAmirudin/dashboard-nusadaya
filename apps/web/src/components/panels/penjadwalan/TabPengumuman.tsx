"use client";

import {
	CalendarDays,
	Loader2,
	MoreHorizontal,
	Plus,
	RotateCcw,
	Search,
	User,
	X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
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
import {
	Dialog,
	DialogContent,
	DialogFooter,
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { TiptapEditor } from "@/components/ui/TiptapEditor";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/eden";
import { sanitizeHtml } from "@/lib/sanitize-html";

export function TabPengumuman({
	canEdit,
	user,
}: {
	canEdit: boolean;
	user: any;
}) {
	const [announcements, setAnnouncements] = useState<any[]>([]);
	const [isLoading, setIsLoading] = useState(true);

	// Filters
	const [cohortFilter, setCohortFilter] = useState("all");
	const [searchQuery, setSearchQuery] = useState("");

	// Modal states
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
	const [selectedAnnouncement, setSelectedAnnouncement] = useState<any>(null);
	const [deleteId, setDeleteId] = useState<number | null>(null);

	const fetchAnnouncements = async () => {
		setIsLoading(true);
		try {
			const query: any = {};
			if (cohortFilter !== "all") query.targetCohort = cohortFilter;
			if (searchQuery) query.search = searchQuery;

			const { data, error } = await (api as any).scheduling.announcements.get({
				$query: query,
			});
			if (!error && data?.success) {
				setAnnouncements(data.data || []);
			}
		} catch {
			toast.error("Gagal memuat pengumuman");
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		const timeoutId = setTimeout(() => {
			fetchAnnouncements();
		}, 300);
		return () => clearTimeout(timeoutId);
	}, [cohortFilter, searchQuery]);

	// Extract unique cohorts dynamically
	const dynamicCohorts = useMemo(() => {
		const cohorts = new Set<string>();
		announcements.forEach((a) => {
			if (a.targetCohort) cohorts.add(a.targetCohort.toString());
		});
		return Array.from(cohorts).sort((a, b) => Number(b) - Number(a));
	}, [announcements]);

	const handleDeleteConfirm = async () => {
		if (!deleteId) return;
		try {
			const { error } = await (api as any).scheduling.announcements[
				deleteId.toString()
			].delete();
			if (!error) {
				toast.success("Pengumuman berhasil dihapus");
				fetchAnnouncements();
			} else {
				toast.error("Gagal menghapus pengumuman");
			}
		} catch {
			toast.error("Gagal menghapus pengumuman");
		} finally {
			setDeleteId(null);
		}
	};

	const hasActiveFilters = searchQuery !== "" || cohortFilter !== "all";

	const resetFilters = () => {
		setSearchQuery("");
		setCohortFilter("all");
	};

	// Helper to strip html tags for preview snippet
	return (
		<div className="space-y-4">
			{/* Main Card Container */}
			<div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
				{/* Top Action & Toolbar */}
				<div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col gap-4">
					<div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
						<div className="min-w-0">
							<div>
								<h2 className="text-base font-semibold text-slate-900">
									Pengumuman Akademik{" "}
									<span className="text-sm font-normal text-slate-500">
										({announcements.length})
									</span>
								</h2>
								<p className="text-xs text-slate-500">
									Pusat siaran informasi resmi, edaran akademik, dan agenda
									kampus
								</p>
							</div>
						</div>

						{canEdit && (
							<Button
								onClick={() => {
									setSelectedAnnouncement(null);
									setIsModalOpen(true);
								}}
								className="h-11 w-full rounded-xl bg-[#0517B0] px-3.5 text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:h-10 sm:w-auto"
							>
								<Plus className="w-4 h-4 mr-1.5" />
								Buat Pengumuman
							</Button>
						)}
					</div>

					{/* Search and Filters Bar */}
					<div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
						<div className="relative min-w-0 flex-1 sm:min-w-56">
							<Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
							<Input
								placeholder="Cari judul pengumuman atau konten..."
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
								className="pl-9 pr-8 h-11 sm:h-10 text-base sm:text-sm rounded-xl bg-white border-slate-200"
							/>
							{searchQuery && (
								<button
									type="button"
									onClick={() => setSearchQuery("")}
									className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full"
								>
									<X className="w-3.5 h-3.5" />
								</button>
							)}
						</div>

						<div className="w-36 shrink-0 sm:w-[180px]">
							<Select
								value={cohortFilter}
								onValueChange={(val) => setCohortFilter(val || "all")}
							>
								<SelectTrigger className="h-11 sm:h-10 text-base sm:text-sm rounded-xl bg-white border-slate-200">
									<SelectValue placeholder="Semua Angkatan" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">Semua Angkatan (Umum)</SelectItem>
									{dynamicCohorts.map((cohort) => (
										<SelectItem key={cohort} value={cohort}>
											Angkatan {cohort}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						{hasActiveFilters && (
							<Button
								variant="ghost"
								size="sm"
								onClick={resetFilters}
								className="h-11 sm:h-10 px-2.5 text-xs text-slate-600 hover:text-slate-900 rounded-xl"
							>
								<RotateCcw className="w-3.5 h-3.5 mr-1" />
								Reset
							</Button>
						)}
					</div>
				</div>

				{/* Table Body */}
				<div className="p-0">
					{isLoading ? (
						<div className="flex flex-col items-center justify-center py-16 gap-3">
							<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
							<p className="text-xs text-slate-500 font-medium">
								Memuat pengumuman...
							</p>
						</div>
					) : announcements.length === 0 ? (
						<div className="flex flex-col items-center justify-center py-16 text-center px-4">
							<p className="text-sm font-semibold text-slate-800">
								Tidak ada pengumuman
							</p>
							<p className="text-xs text-slate-500 max-w-sm mt-1 mb-4">
								{hasActiveFilters
									? "Tidak ada pengumuman yang cocok dengan filter atau kata kunci yang dicari."
									: "Belum ada pengumuman akademik yang dipublikasikan."}
							</p>
							{hasActiveFilters ? (
								<Button
									variant="outline"
									size="sm"
									onClick={resetFilters}
									className="rounded-xl text-xs"
								>
									Reset Filter
								</Button>
							) : canEdit ? (
								<Button
									onClick={() => {
										setSelectedAnnouncement(null);
										setIsModalOpen(true);
									}}
									className="h-11 rounded-xl bg-[#0517B0] px-4 text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:h-10"
								>
									<Plus className="w-4 h-4 mr-1.5" />
									Buat Pengumuman Baru
								</Button>
							) : null}
						</div>
					) : (
						<>
							{/* Ponsel: daftar ringkas, ketuk untuk membaca */}
							<ul className="divide-y divide-slate-100 md:hidden">
								{announcements.map((a) => (
									<li key={a.id} className="flex items-start gap-3 px-4 py-3">
										<button
											type="button"
											onClick={() => {
												setSelectedAnnouncement(a);
												setIsDetailModalOpen(true);
											}}
											className="min-h-11 min-w-0 flex-1 text-left"
										>
											<p className="text-xs tabular-nums text-slate-500">
												{new Date(a.publishedAt).toLocaleDateString("id-ID", {
													day: "numeric",
													month: "short",
													year: "numeric",
												})}{" "}
												·{" "}
												{a.targetCohort
													? `Angkatan ${a.targetCohort}`
													: "Semua angkatan"}
											</p>
											<p className="mt-0.5 line-clamp-2 text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
												{a.title}
											</p>
										</button>
										{canEdit && (
											<DropdownMenu>
												<DropdownMenuTrigger
													aria-label={`Aksi untuk ${a.title}`}
													className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
												>
													<MoreHorizontal className="h-4 w-4" />
												</DropdownMenuTrigger>
												<DropdownMenuContent align="end">
													<DropdownMenuItem
														onClick={() => {
															setSelectedAnnouncement(a);
															setIsModalOpen(true);
														}}
													>
														Edit
													</DropdownMenuItem>
													<DropdownMenuItem
														className="text-red-600"
														onClick={() => setDeleteId(a.id)}
													>
														Hapus pengumuman
													</DropdownMenuItem>
												</DropdownMenuContent>
											</DropdownMenu>
										)}
									</li>
								))}
							</ul>
							<div className="hidden overflow-x-auto md:block">
								<Table>
									<TableHeader className="bg-slate-50">
										<TableRow className="border-b border-slate-100 hover:bg-transparent">
											<TableHead className="w-32 pl-4 text-xs font-semibold text-slate-600 py-3 sm:pl-5">
												Tanggal terbit
											</TableHead>
											<TableHead className="text-xs font-semibold text-slate-600 py-3">
												Judul
											</TableHead>
											<TableHead className="hidden md:table-cell w-40 text-xs font-semibold text-slate-600 py-3">
												Sasaran
											</TableHead>
											<TableHead className="w-36 text-xs font-semibold text-slate-600 text-right pr-4 py-3 sm:pr-5">
												Aksi
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{announcements.map((a) => {
											return (
												<TableRow key={a.id}>
													<TableCell className="pl-4 py-3.5 align-top tabular-nums sm:pl-5">
														<div className="text-xs font-medium text-slate-600">
															<span>
																{new Date(a.publishedAt).toLocaleDateString(
																	"id-ID",
																	{
																		day: "numeric",
																		month: "short",
																		year: "numeric",
																	},
																)}
															</span>
														</div>
													</TableCell>

													<TableCell
														className="w-full max-w-0 py-3.5"
														title={a.title}
													>
														<span className="block truncate text-sm font-medium text-slate-900">
															{a.title}
														</span>
														<p className="text-[11px] text-slate-500 md:hidden">
															{a.targetCohort
																? `Angkatan ${a.targetCohort}`
																: "Semua angkatan"}
														</p>
													</TableCell>

													<TableCell className="hidden py-3.5 align-top text-xs font-medium text-slate-700 md:table-cell">
														{a.targetCohort
															? `Angkatan ${a.targetCohort}`
															: "Semua angkatan"}
													</TableCell>

													<TableCell className="text-right pr-4 py-3.5 align-top sm:pr-5">
														<div className="flex items-center justify-end gap-1.5">
															<Button
																variant="outline"
																className="h-11 px-3 text-xs font-semibold sm:h-9"
																onClick={() => {
																	setSelectedAnnouncement(a);
																	setIsDetailModalOpen(true);
																}}
															>
																Baca
															</Button>
															{canEdit && (
																<DropdownMenu>
																	<DropdownMenuTrigger
																		aria-label={`Aksi lain untuk ${a.title}`}
																		className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 sm:h-9 sm:w-9"
																	>
																		<MoreHorizontal className="h-4 w-4" />
																	</DropdownMenuTrigger>
																	<DropdownMenuContent align="end">
																		<DropdownMenuItem
																			onClick={() => {
																				setSelectedAnnouncement(a);
																				setIsModalOpen(true);
																			}}
																		>
																			Edit pengumuman
																		</DropdownMenuItem>
																		<DropdownMenuItem
																			className="text-red-600"
																			onClick={() => setDeleteId(a.id)}
																		>
																			Hapus pengumuman
																		</DropdownMenuItem>
																	</DropdownMenuContent>
																</DropdownMenu>
															)}
														</div>
													</TableCell>
												</TableRow>
											);
										})}
									</TableBody>
								</Table>
							</div>
						</>
					)}
				</div>
			</div>
			{/* Form Modal Dialog */}
			{isModalOpen && (
				<AnnouncementDialog
					announcement={selectedAnnouncement}
					onClose={() => setIsModalOpen(false)}
					onSuccess={() => {
						setIsModalOpen(false);
						fetchAnnouncements();
					}}
				/>
			)}
			{/* Detail View Reader Modal */}
			{isDetailModalOpen && selectedAnnouncement && (
				<Dialog
					open={true}
					onOpenChange={(open) => !open && setIsDetailModalOpen(false)}
				>
					<DialogContent className="sm:max-w-2xl rounded-2xl max-h-[90vh] overflow-y-auto">
						<DialogHeader className="border-b border-slate-100 pb-3">
							<div className="flex items-center gap-2 mb-1.5">
								<span className="text-xs font-medium text-slate-600">
									{selectedAnnouncement.targetCohort
										? `Angkatan ${selectedAnnouncement.targetCohort}`
										: "Semua angkatan"}
								</span>
							</div>
							<DialogTitle className="text-lg sm:text-xl font-bold text-slate-900 leading-tight">
								{selectedAnnouncement.title}
							</DialogTitle>
							<div className="text-xs text-slate-500 mt-2 flex flex-wrap items-center gap-4">
								<span className="flex items-center gap-1.5">
									<CalendarDays className="w-3.5 h-3.5 text-slate-400" />
									{new Date(
										selectedAnnouncement.publishedAt,
									).toLocaleDateString("id-ID", {
										day: "numeric",
										month: "long",
										year: "numeric",
									})}
								</span>
								<span className="flex items-center gap-1.5">
									<User className="w-3.5 h-3.5 text-slate-400" />
									Oleh:{" "}
									{selectedAnnouncement.creator?.fullName ||
										selectedAnnouncement.creator?.name ||
										"Admin Akademik"}
								</span>
							</div>
						</DialogHeader>

						<div
							className="py-4 prose prose-sm max-w-none prose-slate text-slate-800 leading-relaxed"
							dangerouslySetInnerHTML={{
								__html: sanitizeHtml(selectedAnnouncement.description),
							}}
						/>

						<DialogFooter className="border-t border-slate-100 pt-3">
							<Button
								onClick={() => setIsDetailModalOpen(false)}
								className="rounded-xl text-xs bg-slate-800 hover:bg-slate-900 text-white font-medium"
							>
								Tutup
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}
			{/* Delete Confirmation Alert Dialog */}
			<AlertDialog
				open={deleteId !== null}
				onOpenChange={(open) => !open && setDeleteId(null)}
			>
				<AlertDialogContent className="rounded-2xl">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-base font-bold text-slate-900">
							Hapus Pengumuman
						</AlertDialogTitle>
						<AlertDialogDescription className="text-xs text-slate-600">
							Apakah Anda yakin ingin menghapus pengumuman ini? Tindakan ini
							tidak dapat dibatalkan.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel className="rounded-xl text-xs">
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDeleteConfirm}
							className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs"
						>
							Hapus Pengumuman
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

function AnnouncementDialog({
	announcement,
	onClose,
	onSuccess,
}: {
	announcement: any;
	onClose: () => void;
	onSuccess: () => void;
}) {
	const [isSaving, setIsSaving] = useState(false);
	const [form, setForm] = useState({
		title: announcement?.title || "",
		description: announcement?.description || "",
		targetCohort: announcement?.targetCohort?.toString() || "all",
		publishedAt:
			announcement?.publishedAt || new Date().toISOString().split("T")[0],
	});

	const handleSave = async () => {
		if (!form.title || !form.description || !form.publishedAt) {
			toast.error("Mohon lengkapi Judul, Deskripsi, dan Tanggal terbit");
			return;
		}

		setIsSaving(true);
		try {
			const payload = {
				...form,
				targetCohort:
					form.targetCohort === "all"
						? undefined
						: parseInt(form.targetCohort, 10),
			};

			let error;
			if (announcement?.id) {
				const res = await (api as any).scheduling.announcements[
					announcement.id.toString()
				].patch(payload);
				error = res.error;
			} else {
				const res = await (api as any).scheduling.announcements.post(payload);
				error = res.error;
			}

			if (!error) {
				toast.success(
					announcement
						? "Pengumuman diperbarui"
						: "Pengumuman berhasil dipublish",
				);
				onSuccess();
			} else {
				toast.error(
					announcement
						? "Gagal memperbarui pengumuman"
						: "Gagal mempublish pengumuman",
				);
			}
		} catch (err: any) {
			toast.error(err?.message || "Terjadi kesalahan");
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<Dialog open={true} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-h-[90vh] overflow-y-auto rounded-xl sm:max-w-3xl sm:p-6">
				<DialogHeader>
					<DialogTitle className="text-lg font-semibold text-slate-900">
						{announcement ? "Edit pengumuman" : "Buat pengumuman"}
					</DialogTitle>
				</DialogHeader>

				<div className="space-y-5 py-2">
					<div className="space-y-1.5">
						<Label className="text-sm font-medium text-slate-700">
							Judul <span className="text-rose-500">*</span>
						</Label>
						<Input
							value={form.title}
							onChange={(e) => setForm({ ...form, title: e.target.value })}
							placeholder="Contoh: Jadwal UTS Semester Genap"
							className="h-11 rounded-xl text-sm sm:h-10"
						/>
					</div>

					<div className="grid gap-4 sm:grid-cols-2">
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Sasaran
							</Label>
							<Select
								value={form.targetCohort}
								onValueChange={(v) => setForm({ ...form, targetCohort: v })}
							>
								<SelectTrigger className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:data-[size=default]:h-10">
									<SelectValue placeholder="Pilih sasaran" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">Semua angkatan</SelectItem>
									{[...Array(6)].map((_, i) => {
										const num = 13 + i;
										return (
											<SelectItem key={num} value={num.toString()}>
												Angkatan {num}
											</SelectItem>
										);
									})}
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Tanggal terbit <span className="text-rose-500">*</span>
							</Label>
							<Input
								type="date"
								value={form.publishedAt}
								onChange={(e) =>
									setForm({ ...form, publishedAt: e.target.value })
								}
								className="h-11 rounded-xl text-sm sm:h-10"
							/>
						</div>
					</div>

					<div className="space-y-1.5">
						<Label className="text-sm font-medium text-slate-700">
							Isi pengumuman <span className="text-rose-500">*</span>
						</Label>
						<div className="border border-slate-200 rounded-xl overflow-hidden">
							<TiptapEditor
								content={form.description}
								onChange={(html) => setForm({ ...form, description: html })}
							/>
						</div>
					</div>
				</div>

				<DialogFooter className="gap-2 border-t border-slate-100 pt-4">
					<Button
						variant="outline"
						onClick={onClose}
						disabled={isSaving}
						className="h-11 rounded-xl text-sm sm:h-10"
					>
						Batal
					</Button>
					<Button
						onClick={handleSave}
						disabled={isSaving}
						className="h-11 rounded-xl bg-[#0517B0] text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:h-10"
					>
						{isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
						{announcement ? "Simpan perubahan" : "Terbitkan"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
