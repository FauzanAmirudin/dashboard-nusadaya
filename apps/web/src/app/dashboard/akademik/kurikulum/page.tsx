"use client";

import { Search } from "lucide-react";
import type React from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";
import { useAuthStore } from "@/store";

const SEMESTERS = [1, 2, 3, 4, 5, 6];
const primaryBtn =
	"min-h-11 bg-[#0517B0] hover:bg-[#0517B0]/90 text-white focus-visible:ring-[#0517B0]/30";

const EMPTY_MASTER = {
	code: "",
	name: "",
	sks: 2,
	type: "teori",
	meetingCount: 16,
	description: "",
	isActive: true,
};

export default function KurikulumPage() {
	const { user } = useAuthStore();
	const canEdit = user?.role === "superadmin" || user?.role === "akademik";

	const [activeTab, setActiveTab] = useState("kurikulum");
	const [curricula, setCurricula] = useState<any[]>([]);
	const [selectedCurriculumId, setSelectedCurriculumId] = useState<string>("");
	const [selectedCurriculum, setSelectedCurriculum] = useState<any>(null);

	const [masterCoursesList, setMasterCoursesList] = useState<any[]>([]);
	const [activeTerm, setActiveTerm] = useState<any>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [searchMaster, setSearchMaster] = useState("");

	// Master Course Modal State (buat & edit — AKD-042)
	const [isMasterModalOpen, setIsMasterModalOpen] = useState(false);
	const [editingMasterId, setEditingMasterId] = useState<number | null>(null);
	const [masterForm, setMasterForm] = useState(EMPTY_MASTER);

	// Kurikulum baru (AKD-041)
	const [isCurriculumModalOpen, setIsCurriculumModalOpen] = useState(false);
	const [curriculumForm, setCurriculumForm] = useState({
		name: "",
		startCohort: 17,
		maxSksPerSemester: 24,
	});
	const [maxSksDraft, setMaxSksDraft] = useState<string>("");
	const [savingMode, setSavingMode] = useState<number | null>(null);

	// Add to Package Modal State
	const [isPackageModalOpen, setIsPackageModalOpen] = useState(false);
	const [packageForm, setPackageForm] = useState({
		masterCourseId: "",
		semester: 1,
		isRequired: true,
	});

	// Open Classes Modal State
	const [isOpenClassesModalOpen, setIsOpenClassesModalOpen] = useState(false);
	const [openClassesForm, setOpenClassesForm] = useState({
		cohort: 18,
		semester: 1,
		rombel: "Kelas A",
	});
	const [isOpeningClasses, setIsOpeningClasses] = useState(false);

	const authHeaders = () => ({
		"Content-Type": "application/json",
		Authorization: `Bearer ${getToken()}`,
	});

	const loadCurriculumDetail = async (id: string) => {
		if (!id) {
			setSelectedCurriculum(null);
			return;
		}
		try {
			const res = await fetch(`${API_URL}/curricula/${id}`, {
				headers: { Authorization: `Bearer ${getToken()}` },
			});
			const json = await res.json();
			if (res.ok && json.success) {
				setSelectedCurriculum(json.data);
				setMaxSksDraft(String(json.data.maxSksPerSemester ?? 24));
			}
		} catch {
			toast.error("Gagal memuat rincian kurikulum");
		}
	};

	const fetchData = async (keepSelection?: string) => {
		setIsLoading(true);
		try {
			const [curRes, masterRes, termRes] = await Promise.all([
				fetch(`${API_URL}/curricula`, {
					headers: { Authorization: `Bearer ${getToken()}` },
				}),
				fetch(`${API_URL}/master-courses`, {
					headers: { Authorization: `Bearer ${getToken()}` },
				}),
				fetch(`${API_URL}/academic-terms/active`, {
					headers: { Authorization: `Bearer ${getToken()}` },
				}),
			]);

			if (curRes.ok) {
				const json = await curRes.json();
				if (json.success) {
					const list = json.data || [];
					setCurricula(list);
					const targetId =
						keepSelection ||
						selectedCurriculumId ||
						(list.length > 0 ? list[0].id.toString() : "");
					setSelectedCurriculumId(targetId);
					await loadCurriculumDetail(targetId);
				}
			}
			if (masterRes.ok) {
				const json = await masterRes.json();
				if (json.success) setMasterCoursesList(json.data || []);
			}
			if (termRes.ok) {
				const json = await termRes.json();
				if (json.success) setActiveTerm(json.data);
			}
		} catch (e) {
			console.error("Gagal memuat data kurikulum", e);
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchData();
	}, []);

	const handleCurriculumChange = (id: string | null) => {
		const v = id || "";
		setSelectedCurriculumId(v);
		loadCurriculumDetail(v);
	};

	const openCreateMaster = () => {
		setEditingMasterId(null);
		setMasterForm(EMPTY_MASTER);
		setIsMasterModalOpen(true);
	};

	const openEditMaster = (m: any) => {
		setEditingMasterId(m.id);
		setMasterForm({
			code: m.code,
			name: m.name,
			sks: m.sks,
			type: m.type,
			meetingCount: m.meetingCount ?? 16,
			description: m.description || "",
			isActive: m.isActive,
		});
		setIsMasterModalOpen(true);
	};

	const handleCreateMasterCourse = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			const isEdit = editingMasterId !== null;
			const { code: _code, ...editable } = masterForm;
			const res = await fetch(
				isEdit
					? `${API_URL}/master-courses/${editingMasterId}`
					: `${API_URL}/master-courses`,
				{
					method: isEdit ? "PUT" : "POST",
					headers: authHeaders(),
					body: JSON.stringify(isEdit ? editable : masterForm),
				},
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success(
					isEdit ? "Mata kuliah diperbarui" : "Mata kuliah ditambahkan",
				);
				setIsMasterModalOpen(false);
				setMasterForm(EMPTY_MASTER);
				setEditingMasterId(null);
				fetchData();
			} else {
				toast.error(json.message || "Gagal menyimpan mata kuliah");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		}
	};

	const handleCreateCurriculum = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			const res = await fetch(`${API_URL}/curricula`, {
				method: "POST",
				headers: authHeaders(),
				body: JSON.stringify(curriculumForm),
			});
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Kurikulum baru dibuat");
				setIsCurriculumModalOpen(false);
				fetchData(String(json.data.id));
			} else {
				toast.error(json.message || "Gagal membuat kurikulum");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		}
	};

	const handleSaveMaxSks = async () => {
		const value = Number(maxSksDraft);
		if (!selectedCurriculumId || !value) return;
		try {
			const res = await fetch(`${API_URL}/curricula/${selectedCurriculumId}`, {
				method: "PATCH",
				headers: authHeaders(),
				body: JSON.stringify({ maxSksPerSemester: value }),
			});
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Batas SKS disimpan");
				loadCurriculumDetail(selectedCurriculumId);
			} else {
				toast.error(json.message || "Gagal menyimpan batas SKS");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		}
	};

	const handleKrsModeChange = async (semester: number, krsMode: string) => {
		if (!selectedCurriculumId) return;
		setSavingMode(semester);
		try {
			const res = await fetch(
				`${API_URL}/curricula/${selectedCurriculumId}/semester-settings`,
				{
					method: "PUT",
					headers: authHeaders(),
					body: JSON.stringify({ semester, krsMode }),
				},
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success(`Mode KRS Semester ${semester} disimpan`);
				loadCurriculumDetail(selectedCurriculumId);
			} else {
				toast.error(json.message || "Gagal menyimpan mode KRS");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		} finally {
			setSavingMode(null);
		}
	};

	const handleAddToPackage = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedCurriculumId || !packageForm.masterCourseId) return;

		try {
			const res = await fetch(
				`${API_URL}/curricula/${selectedCurriculumId}/packages`,
				{
					method: "POST",
					headers: authHeaders(),
					body: JSON.stringify({
						masterCourseId: parseInt(packageForm.masterCourseId, 10),
						semester: Number(packageForm.semester),
						isRequired: packageForm.isRequired,
					}),
				},
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Mata kuliah dimasukkan ke paket semester");
				setIsPackageModalOpen(false);
				loadCurriculumDetail(selectedCurriculumId);
			} else {
				toast.error(json.message || "Gagal menambahkan mata kuliah ke paket");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		}
	};

	const handleRemoveFromPackage = async (packageId: number) => {
		if (!confirm("Hapus mata kuliah ini dari paket kurikulum?")) return;
		try {
			const res = await fetch(
				`${API_URL}/curricula/${selectedCurriculumId}/packages/${packageId}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (res.ok) {
				toast.success("Mata kuliah dihapus dari paket");
				loadCurriculumDetail(selectedCurriculumId);
			} else {
				toast.error("Gagal menghapus mata kuliah");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		}
	};

	const handleOpenClasses = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!activeTerm) {
			toast.error("Belum ada periode akademik yang aktif");
			return;
		}
		setIsOpeningClasses(true);
		try {
			const res = await fetch(`${API_URL}/curriculum/open-classes`, {
				method: "POST",
				headers: authHeaders(),
				body: JSON.stringify({
					termId: activeTerm.id,
					curriculumId: parseInt(selectedCurriculumId, 10),
					cohort: Number(openClassesForm.cohort),
					semester: Number(openClassesForm.semester),
					rombel: openClassesForm.rombel,
				}),
			});
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success(json.message || "Kelas berhasil dibuka dari paket");
				setIsOpenClassesModalOpen(false);
			} else {
				toast.error(json.message || "Gagal membuka kelas");
			}
		} catch {
			toast.error("Kesalahan saat membuka kelas");
		} finally {
			setIsOpeningClasses(false);
		}
	};

	const packagesBySemester: Record<number, any[]> = {
		1: [],
		2: [],
		3: [],
		4: [],
		5: [],
		6: [],
	};
	if (selectedCurriculum?.packages) {
		for (const p of selectedCurriculum.packages) {
			if (packagesBySemester[p.semester]) {
				packagesBySemester[p.semester].push(p);
			}
		}
	}
	const modeBySemester: Record<number, string> = {};
	for (const s of selectedCurriculum?.semesterSettings || []) {
		modeBySemester[s.semester] = s.krsMode;
	}
	const maxSks = selectedCurriculum?.maxSksPerSemester ?? 24;

	const filteredMasterCourses = masterCoursesList.filter(
		(m) =>
			m.code.toLowerCase().includes(searchMaster.toLowerCase()) ||
			m.name.toLowerCase().includes(searchMaster.toLowerCase()),
	);
	// Penanda "sudah di Semester N" pada dialog tambah MK (dari paket yang sudah dimuat)
	const packagedSemesters: Record<number, number[]> = {};
	for (const p of selectedCurriculum?.packages || []) {
		const list = packagedSemesters[p.masterCourseId] ?? [];
		list.push(p.semester);
		packagedSemesters[p.masterCourseId] = list;
	}
	const selectedPackageCourse = masterCoursesList.find(
		(m) => m.id.toString() === packageForm.masterCourseId,
	);

	return (
		<div className="max-w-6xl space-y-6 pb-12">
			<div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="min-w-0">
					<h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
						Kurikulum
					</h1>
					<p className="text-slate-500 text-sm mt-1">
						Susun mata kuliah per semester, atur mode KRS, lalu buka kelas untuk
						periode aktif.
					</p>
				</div>
				{canEdit && (
					<Button
						onClick={() => setIsOpenClassesModalOpen(true)}
						disabled={!selectedCurriculum}
						className={`${primaryBtn} w-full px-5 sm:w-auto sm:shrink-0`}
					>
						Buka kelas dari paket
					</Button>
				)}
			</div>

			<Tabs
				value={activeTab}
				onValueChange={setActiveTab}
				className="space-y-5"
			>
				<TabsList className="w-full sm:w-fit">
					<TabsTrigger
						value="kurikulum"
						className="min-h-11 flex-1 sm:flex-initial px-4"
					>
						Paket semester
					</TabsTrigger>
					<TabsTrigger
						value="master"
						className="min-h-11 flex-1 sm:flex-initial px-4"
					>
						Mata kuliah ({masterCoursesList.length})
					</TabsTrigger>
				</TabsList>

				<TabsContent value="kurikulum" className="space-y-5">
					<section className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-6 space-y-6">
						{/* Grid 2 baris: semua label di baris 1, semua kontrol di baris 2 → pasti sejajar */}
						<div className="grid grid-cols-1 gap-y-1.5 border-b border-slate-100 pb-5 sm:grid-cols-[minmax(0,28rem)_auto] sm:gap-x-6 lg:grid-cols-[minmax(0,28rem)_auto_1fr]">
							<div className="flex h-5 items-center justify-between gap-2 sm:col-start-1 sm:row-start-1">
								<Label className="text-slate-700">Kurikulum</Label>
								{canEdit && (
									<Button
										variant="link"
										onClick={() => setIsCurriculumModalOpen(true)}
										className="-my-3 -mr-2 h-11 px-2 text-sm font-normal text-[#0517B0]"
									>
										Buat baru
									</Button>
								)}
							</div>
							<div className="min-w-0 sm:col-start-1 sm:row-start-2">
								<Select
									value={selectedCurriculumId}
									onValueChange={handleCurriculumChange}
								>
									<SelectTrigger
										title={selectedCurriculum?.name}
										className="w-full bg-white data-[size=default]:h-11"
									>
										<SelectValue
											placeholder="Pilih kurikulum"
											className="min-w-0 flex-1"
										>
											{selectedCurriculum ? (
												// Nama dipotong "…", angkatan selalu terlihat
												<span className="flex min-w-0 flex-1 items-center gap-2">
													<span className="truncate">
														{selectedCurriculum.name}
													</span>
													<span className="ml-auto shrink-0 text-slate-500">
														Angk. {selectedCurriculum.startCohort}+
													</span>
												</span>
											) : (
												"Pilih kurikulum"
											)}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{curricula.map((c) => (
											<SelectItem
												key={c.id}
												value={c.id.toString()}
												className="py-2"
											>
												<span className="block whitespace-normal">
													<span className="block leading-snug text-slate-900">
														{c.name}
													</span>
													<span className="block text-xs text-slate-500">
														Angkatan {c.startCohort}+
													</span>
												</span>
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							{selectedCurriculum && (
								<>
									<Label
										htmlFor="maxSks"
										className="mt-3 flex h-5 items-center text-slate-700 sm:col-start-2 sm:row-start-1 sm:mt-0"
									>
										Batas SKS
									</Label>
									<div className="flex items-center gap-2 sm:col-start-2 sm:row-start-2">
										<Input
											id="maxSks"
											type="number"
											min={1}
											max={40}
											value={maxSksDraft}
											onChange={(e) => setMaxSksDraft(e.target.value)}
											disabled={!canEdit}
											aria-label="Batas SKS per semester"
											className="h-11 w-20 tabular-nums"
										/>
										<span className="whitespace-nowrap text-sm text-slate-500">
											per semester
										</span>
										{/* Simpan hanya muncul bila angka diubah */}
										{canEdit && Number(maxSksDraft) !== maxSks && (
											<Button
												variant="outline"
												onClick={handleSaveMaxSks}
												className="h-11"
											>
												Simpan
											</Button>
										)}
									</div>
								</>
							)}
							{selectedCurriculum && canEdit && (
								<Button
									variant="outline"
									onClick={() => setIsPackageModalOpen(true)}
									className="mt-3 h-11 w-full border-[#0517B0]/30 text-[#0517B0] hover:border-[#0517B0]/50 hover:bg-[#0517B0]/5 hover:text-[#0517B0] sm:col-span-2 sm:row-start-3 lg:col-span-1 lg:col-start-3 lg:row-start-2 lg:mt-0 lg:w-auto lg:justify-self-end"
								>
									Tambah MK ke paket
								</Button>
							)}
						</div>

						{isLoading ? (
							<p className="py-12 text-center text-sm text-slate-500">
								Memuat kurikulum...
							</p>
						) : !selectedCurriculum ? (
							<div className="flex flex-col items-center gap-3 py-12 text-center">
								<p className="text-sm text-slate-500">
									Belum ada kurikulum. Buat kurikulum baru terlebih dahulu.
								</p>
								{canEdit && (
									<Button
										variant="outline"
										onClick={() => setIsCurriculumModalOpen(true)}
										className="h-11"
									>
										Buat kurikulum baru
									</Button>
								)}
							</div>
						) : (
							<div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
								{SEMESTERS.map((sem) => {
									const semPackages = packagesBySemester[sem] || [];
									const totalSks = semPackages.reduce(
										(acc, p) => acc + (p.masterCourse?.sks || 2),
										0,
									);
									const mode = modeBySemester[sem] || "paket";
									const isOverSks = totalSks > maxSks;
									const sksRatio =
										maxSks > 0
											? Math.min(100, Math.round((totalSks / maxSks) * 100))
											: 0;
									return (
										<article
											key={sem}
											className="flex flex-col rounded-xl border border-slate-200/90 bg-white overflow-hidden transition-colors hover:border-slate-300"
										>
											<div className="bg-slate-50/70 border-b border-slate-100 px-4 py-3.5 sm:px-5 space-y-3">
												<div className="flex items-baseline justify-between gap-3">
													<div className="flex items-baseline gap-2.5 min-w-0">
														<h3 className="text-base font-semibold text-slate-900">
															Semester {sem}
														</h3>
														<span className="text-xs text-slate-500 tabular-nums">
															{semPackages.length} MK
														</span>
													</div>
													<span
														className={`text-sm tabular-nums shrink-0 ${
															isOverSks
																? "font-semibold text-rose-700"
																: "font-medium text-slate-600"
														}`}
													>
														{totalSks} / {maxSks} SKS
													</span>
												</div>
												<div
													className="h-1 w-full rounded-full bg-slate-200/70 overflow-hidden"
													aria-hidden="true"
												>
													<div
														className={`h-full rounded-full transition-all duration-300 ${
															isOverSks ? "bg-rose-600" : "bg-slate-400"
														}`}
														style={{ width: `${sksRatio}%` }}
													/>
												</div>
												<div className="space-y-1.5">
													<Label className="text-xs text-slate-500">
														Mode KRS
													</Label>
													<Select
														value={mode}
														onValueChange={(val) =>
															val && handleKrsModeChange(sem, val)
														}
														disabled={!canEdit || savingMode === sem}
													>
														<SelectTrigger className="h-11 w-full bg-white">
															<SelectValue>
																{mode === "per_mk"
																	? "Per mata kuliah (pilih sendiri)"
																	: "Paketan (terisi otomatis)"}
															</SelectValue>
														</SelectTrigger>
														<SelectContent>
															<SelectItem value="paket">
																Paketan (terisi otomatis)
															</SelectItem>
															<SelectItem value="per_mk">
																Per mata kuliah (pilih sendiri)
															</SelectItem>
														</SelectContent>
													</Select>
												</div>
											</div>

											<div className="flex-1 px-4 py-2 sm:px-5">
												{semPackages.length === 0 ? (
													<p className="py-8 text-center text-sm text-slate-400">
														{sem >= 5
															? "Fokus magang / OJT"
															: "Belum ada mata kuliah"}
													</p>
												) : (
													<ul className="divide-y divide-slate-100">
														{semPackages.map((pkg) => (
															<li
																key={pkg.id}
																className="group flex items-center justify-between gap-3 py-3 -mx-2 px-2 rounded-lg transition-colors hover:bg-slate-50/80"
															>
																<div className="min-w-0 flex-1">
																	<p className="text-sm font-medium text-slate-900 leading-snug break-words">
																		{pkg.masterCourse?.name}
																	</p>
																	<p className="mt-0.5 text-xs text-slate-500 tabular-nums">
																		<span className="font-mono text-slate-600">
																			{pkg.masterCourse?.code}
																		</span>{" "}
																		· {pkg.masterCourse?.sks} SKS ·{" "}
																		{pkg.masterCourse?.meetingCount ?? 16}{" "}
																		pertemuan
																	</p>
																</div>
																{canEdit && (
																	<Button
																		size="sm"
																		variant="ghost"
																		onClick={() =>
																			handleRemoveFromPackage(pkg.id)
																		}
																		className="min-h-11 min-w-11 px-3 shrink-0 text-xs font-medium text-slate-400 hover:text-rose-700 hover:bg-rose-50/70"
																		aria-label={`Hapus ${pkg.masterCourse?.name} dari paket`}
																	>
																		Hapus
																	</Button>
																)}
															</li>
														))}
													</ul>
												)}
											</div>

											{canEdit && (
												<div className="border-t border-slate-100 px-4 py-2.5 sm:px-5">
													<Button
														type="button"
														variant="ghost"
														onClick={() => {
															setPackageForm((prev) => ({
																...prev,
																semester: sem,
															}));
															setIsPackageModalOpen(true);
														}}
														className="min-h-11 w-full justify-center text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50"
													>
														+ Tambah MK ke Semester {sem}
													</Button>
												</div>
											)}
										</article>
									);
								})}
							</div>
						)}
					</section>
				</TabsContent>

				<TabsContent value="master" className="space-y-4">
					<section className="rounded-xl border border-slate-200/80 bg-white overflow-hidden">
						<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
							<div className="relative w-full sm:max-w-xs">
								<Search
									className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
									aria-hidden
								/>
								<Input
									placeholder="Cari kode atau nama..."
									value={searchMaster}
									onChange={(e) => setSearchMaster(e.target.value)}
									className="h-11 pl-9 bg-white border-slate-200"
									aria-label="Cari mata kuliah"
								/>
							</div>
							{canEdit && (
								<Button
									onClick={openCreateMaster}
									className={`${primaryBtn} w-full sm:w-auto`}
								>
									Tambah mata kuliah
								</Button>
							)}
						</div>
						<div className="overflow-x-auto border-t border-slate-100">
							<Table>
								<TableHeader>
									<TableRow className="text-xs">
										<TableHead className="pl-4 sm:pl-6">Kode</TableHead>
										<TableHead>Nama</TableHead>
										<TableHead>SKS</TableHead>
										<TableHead>Pertemuan</TableHead>
										<TableHead>Tipe</TableHead>
										<TableHead>Status</TableHead>
										{canEdit && (
											<TableHead className="pr-4 sm:pr-6 text-right">
												Aksi
											</TableHead>
										)}
									</TableRow>
								</TableHeader>
								<TableBody>
									{filteredMasterCourses.map((m) => (
										<TableRow key={m.id} className="text-sm">
											<TableCell className="pl-4 sm:pl-6 font-mono text-slate-700">
												{m.code}
											</TableCell>
											<TableCell className="font-medium text-slate-900 min-w-48">
												{m.name}
											</TableCell>
											<TableCell className="tabular-nums">{m.sks}</TableCell>
											<TableCell className="tabular-nums">
												{m.meetingCount ?? 16}
											</TableCell>
											<TableCell className="capitalize">{m.type}</TableCell>
											<TableCell
												className={
													m.isActive ? "text-emerald-700" : "text-slate-400"
												}
											>
												{m.isActive ? "Aktif" : "Nonaktif"}
											</TableCell>
											{canEdit && (
												<TableCell className="pr-4 sm:pr-6 text-right">
													<Button
														size="sm"
														variant="outline"
														onClick={() => openEditMaster(m)}
														className="min-h-11 min-w-11 px-3.5"
													>
														Edit
													</Button>
												</TableCell>
											)}
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
					</section>
				</TabsContent>
			</Tabs>

			{/* Buat kurikulum baru (AKD-041) */}
			<Dialog
				open={isCurriculumModalOpen}
				onOpenChange={setIsCurriculumModalOpen}
			>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Buat kurikulum baru</DialogTitle>
						<DialogDescription>
							Kurikulum berlaku mulai angkatan tertentu. Isi paket semesternya
							setelah dibuat.
						</DialogDescription>
					</DialogHeader>
					<form onSubmit={handleCreateCurriculum} className="space-y-4 pt-2">
						<div className="space-y-1.5">
							<Label htmlFor="curName">Nama kurikulum</Label>
							<Input
								id="curName"
								placeholder="Contoh: Kurikulum D3 Perhotelan 2026"
								value={curriculumForm.name}
								onChange={(e) =>
									setCurriculumForm({ ...curriculumForm, name: e.target.value })
								}
								required
								className="h-11"
							/>
						</div>
						<div className="grid gap-3 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor="curCohort">Mulai angkatan</Label>
								<Input
									id="curCohort"
									type="number"
									value={curriculumForm.startCohort}
									onChange={(e) =>
										setCurriculumForm({
											...curriculumForm,
											startCohort: parseInt(e.target.value, 10) || 17,
										})
									}
									required
									className="h-11"
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="curMaxSks">Batas SKS per semester</Label>
								<Input
									id="curMaxSks"
									type="number"
									min={1}
									max={40}
									value={curriculumForm.maxSksPerSemester}
									onChange={(e) =>
										setCurriculumForm({
											...curriculumForm,
											maxSksPerSemester: parseInt(e.target.value, 10) || 24,
										})
									}
									className="h-11"
								/>
							</div>
						</div>
						<DialogFooter className="pt-2 gap-2">
							<Button
								type="button"
								variant="outline"
								onClick={() => setIsCurriculumModalOpen(false)}
								className="h-11"
							>
								Batal
							</Button>
							<Button type="submit" className={primaryBtn}>
								Buat kurikulum
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			{/* Tambah / edit mata kuliah (AKD-042, AKD-044) */}
			<Dialog open={isMasterModalOpen} onOpenChange={setIsMasterModalOpen}>
				<DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>
							{editingMasterId ? "Edit mata kuliah" : "Tambah mata kuliah"}
						</DialogTitle>
						<DialogDescription>
							Jumlah pertemuan sudah termasuk UTS (tengah) dan UAS (akhir).
						</DialogDescription>
					</DialogHeader>
					<form onSubmit={handleCreateMasterCourse} className="space-y-4 pt-2">
						<div className="grid gap-3 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor="mkCode">Kode *</Label>
								<Input
									id="mkCode"
									placeholder="Contoh: HK101"
									value={masterForm.code}
									onChange={(e) =>
										setMasterForm({ ...masterForm, code: e.target.value })
									}
									required
									disabled={editingMasterId !== null}
									className="h-11"
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="mkSks">SKS *</Label>
								<Input
									id="mkSks"
									type="number"
									min={1}
									max={6}
									value={masterForm.sks}
									onChange={(e) =>
										setMasterForm({
											...masterForm,
											sks: parseInt(e.target.value, 10) || 2,
										})
									}
									required
									className="h-11"
								/>
							</div>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="mkName">Nama *</Label>
							<Input
								id="mkName"
								placeholder="Contoh: Housekeeping & Room Management"
								value={masterForm.name}
								onChange={(e) =>
									setMasterForm({ ...masterForm, name: e.target.value })
								}
								required
								className="h-11"
							/>
						</div>
						<div className="grid gap-3 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label>Tipe</Label>
								<Select
									value={masterForm.type}
									onValueChange={(val) =>
										setMasterForm({ ...masterForm, type: val || "teori" })
									}
								>
									<SelectTrigger className="h-11">
										<SelectValue>
											{masterForm.type === "praktik" ? "Praktik" : "Teori"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="teori">Teori</SelectItem>
										<SelectItem value="praktik">Praktik</SelectItem>
									</SelectContent>
								</Select>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="mkMeetings">Jumlah pertemuan</Label>
								<Input
									id="mkMeetings"
									type="number"
									min={2}
									max={60}
									value={masterForm.meetingCount}
									onChange={(e) =>
										setMasterForm({
											...masterForm,
											meetingCount: parseInt(e.target.value, 10) || 16,
										})
									}
									className="h-11"
								/>
							</div>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="mkDesc">Deskripsi (opsional)</Label>
							<Textarea
								id="mkDesc"
								placeholder="Silabus ringkas atau tujuan pembelajaran..."
								value={masterForm.description}
								onChange={(e) =>
									setMasterForm({ ...masterForm, description: e.target.value })
								}
								rows={2}
							/>
						</div>
						<DialogFooter className="pt-2 gap-2">
							<Button
								type="button"
								variant="outline"
								onClick={() => setIsMasterModalOpen(false)}
								className="h-11"
							>
								Batal
							</Button>
							<Button type="submit" className={primaryBtn}>
								{editingMasterId ? "Simpan perubahan" : "Simpan mata kuliah"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			{/* Masukkan MK ke paket */}
			<Dialog open={isPackageModalOpen} onOpenChange={setIsPackageModalOpen}>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Tambah mata kuliah ke paket</DialogTitle>
						<DialogDescription>
							Pilih mata kuliah dan semester tempatnya di kurikulum ini.
						</DialogDescription>
					</DialogHeader>
					<form onSubmit={handleAddToPackage} className="space-y-4 pt-2">
						<div className="space-y-1.5">
							<Label id="pkgCourseLabel">Mata kuliah</Label>
							<Select
								value={packageForm.masterCourseId}
								onValueChange={(val) =>
									setPackageForm({ ...packageForm, masterCourseId: val || "" })
								}
							>
								<SelectTrigger
									aria-labelledby="pkgCourseLabel"
									title={selectedPackageCourse?.name}
									className="w-full data-[size=default]:h-11"
								>
									<SelectValue
										placeholder="Pilih mata kuliah"
										className="min-w-0 flex-1"
									>
										{selectedPackageCourse ? (
											<span className="flex min-w-0 flex-1 items-center gap-2">
												<span className="truncate">
													{selectedPackageCourse.name}
												</span>
												<span className="ml-auto shrink-0 text-slate-500">
													{selectedPackageCourse.sks} SKS
												</span>
											</span>
										) : (
											"Pilih mata kuliah"
										)}
									</SelectValue>
								</SelectTrigger>
								<SelectContent className="max-h-80">
									{masterCoursesList.map((m) => {
										const inSemesters = packagedSemesters[m.id];
										return (
											<SelectItem
												key={m.id}
												value={m.id.toString()}
												// Merah = sudah di paket, hijau = belum; teks tetap menjelaskan
												className={`my-0.5 py-2 ${
													inSemesters
														? "bg-rose-50 focus:bg-rose-100 data-highlighted:bg-rose-100"
														: "bg-emerald-50 focus:bg-emerald-100 data-highlighted:bg-emerald-100"
												}`}
											>
												<span className="block whitespace-normal">
													<span className="block leading-snug text-slate-900">
														{m.name}
													</span>
													<span className="block text-xs text-slate-500">
														{m.code} · {m.sks} SKS ·{" "}
														{inSemesters ? (
															<span className="font-medium text-rose-700">
																Sudah di Semester {inSemesters.join(", ")}
															</span>
														) : (
															<span className="font-medium text-emerald-700">
																Belum di paket
															</span>
														)}
													</span>
												</span>
											</SelectItem>
										);
									})}
								</SelectContent>
							</Select>
						</div>
						<div className="space-y-1.5">
							<Label id="pkgSemesterLabel">Semester</Label>
							<Select
								value={packageForm.semester.toString()}
								onValueChange={(val) =>
									setPackageForm({
										...packageForm,
										semester: parseInt(val || "1", 10),
									})
								}
							>
								<SelectTrigger
									aria-labelledby="pkgSemesterLabel"
									className="w-full data-[size=default]:h-11"
								>
									<SelectValue>
										Semester {packageForm.semester} (
										{packageForm.semester % 2 === 1 ? "Ganjil" : "Genap"})
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{SEMESTERS.map((s) => (
										<SelectItem key={s} value={String(s)}>
											Semester {s} ({s % 2 === 1 ? "Ganjil" : "Genap"})
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<DialogFooter className="flex-col gap-2 pt-2 sm:flex-row">
							<Button
								type="button"
								variant="outline"
								onClick={() => setIsPackageModalOpen(false)}
								className="h-11"
							>
								Batal
							</Button>
							<Button
								type="submit"
								className={`${primaryBtn} w-full px-5 sm:w-auto`}
							>
								Tambahkan
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			{/* Buka kelas dari paket */}
			<Dialog
				open={isOpenClassesModalOpen}
				onOpenChange={setIsOpenClassesModalOpen}
			>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Buka kelas dari paket</DialogTitle>
						<DialogDescription>
							Semua mata kuliah di paket semester dibuka untuk{" "}
							{activeTerm?.name || "periode aktif"} · kurikulum{" "}
							{selectedCurriculum?.name}.
						</DialogDescription>
					</DialogHeader>
					<form onSubmit={handleOpenClasses} className="space-y-4 pt-2">
						<div className="grid gap-3 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor="ocCohort">Angkatan</Label>
								<Input
									id="ocCohort"
									type="number"
									value={openClassesForm.cohort}
									onChange={(e) =>
										setOpenClassesForm({
											...openClassesForm,
											cohort: parseInt(e.target.value, 10) || 18,
										})
									}
									required
									className="h-11"
								/>
							</div>
							<div className="space-y-1.5">
								<Label>Semester paket</Label>
								<Select
									value={openClassesForm.semester.toString()}
									onValueChange={(val) =>
										setOpenClassesForm({
											...openClassesForm,
											semester: parseInt(val || "1", 10),
										})
									}
								>
									<SelectTrigger className="h-11">
										<SelectValue>
											Semester {openClassesForm.semester} (
											{openClassesForm.semester % 2 === 1 ? "Ganjil" : "Genap"})
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{SEMESTERS.map((s) => (
											<SelectItem key={s} value={String(s)}>
												Semester {s} ({s % 2 === 1 ? "Ganjil" : "Genap"})
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="ocRombel">Rombel</Label>
							<Input
								id="ocRombel"
								placeholder="Kelas A"
								value={openClassesForm.rombel}
								onChange={(e) =>
									setOpenClassesForm({
										...openClassesForm,
										rombel: e.target.value,
									})
								}
								required
								className="h-11"
							/>
						</div>
						<DialogFooter className="pt-2 gap-2">
							<Button
								type="button"
								variant="outline"
								onClick={() => setIsOpenClassesModalOpen(false)}
								className="h-11"
							>
								Batal
							</Button>
							<Button
								type="submit"
								disabled={isOpeningClasses}
								className={primaryBtn}
							>
								{isOpeningClasses ? "Membuka kelas..." : "Buka semua kelas"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</div>
	);
}
