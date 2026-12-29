"use client";

import { Loader2, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";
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
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";

type CourseData = {
	id: number;
	code: string;
	name: string;
	dosenId: number;
	dosen: { id: number; fullName: string };
	peminatan: string | null;
	cohort: number;
	type: "teori" | "praktik";
};

export default function RekapNilaiListPage() {
	const { user, hasHydrated } = useAuthStore();
	const [courses, setCourses] = useState<CourseData[]>([]);
	const [isLoading, setIsLoading] = useState(true);

	// Filters
	const [searchQuery, setSearchQuery] = useState("");
	const [filterCohort, setFilterCohort] = useState<string>("all");
	const [filterType, setFilterType] = useState<string>("all");
	const [filterPeminatan, setFilterPeminatan] = useState<string>("all");

	const fetchCourses = async () => {
		try {
			const { data, error } = await api.courses.get({
				$query: {
					...(filterCohort !== "all" && { cohort: filterCohort }),
					...(filterType !== "all" && { type: filterType }),
					...(filterPeminatan !== "all" && { peminatan: filterPeminatan }),
				},
			});
			if (error) throw error;
			if (data?.success) {
				let courseList = data.data as unknown as CourseData[];
				if (user?.role === "dosen") {
					courseList = courseList.filter(
						(c) => c.dosenId === user.id || c.dosen?.id === user.id,
					);
				}
				setCourses(courseList);
			}
		} catch (err: any) {
			toast.error(err.message || "Gagal memuat daftar mata kuliah");
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		if (hasHydrated && user) {
			setIsLoading(true);
			fetchCourses();
		}
	}, [hasHydrated, user, filterCohort, filterType, filterPeminatan]);

	const availableCohorts = useMemo(() => {
		const fromData = courses.map((c) => c.cohort).filter(Boolean);
		return Array.from(new Set(fromData)).sort((a, b) => Number(b) - Number(a));
	}, [courses]);

	const uniquePeminatan = useMemo(() => {
		return Array.from(
			new Set(courses.map((c) => c.peminatan).filter(Boolean)),
		) as string[];
	}, [courses]);

	const filteredCourses = useMemo(() => {
		return courses.filter((c) => {
			if (
				user?.role === "dosen" &&
				c.dosenId !== user.id &&
				c.dosen?.id !== user.id
			) {
				return false;
			}
			if (!searchQuery) return true;
			const query = searchQuery.toLowerCase();
			return (
				c.name.toLowerCase().includes(query) ||
				c.code.toLowerCase().includes(query) ||
				c.dosen?.fullName?.toLowerCase().includes(query) ||
				(c.peminatan && c.peminatan.toLowerCase().includes(query))
			);
		});
	}, [courses, searchQuery, user]);

	const isFilterActive =
		searchQuery.trim() !== "" ||
		filterCohort !== "all" ||
		filterType !== "all" ||
		filterPeminatan !== "all";

	const resetFilters = () => {
		setSearchQuery("");
		setFilterCohort("all");
		setFilterType("all");
		setFilterPeminatan("all");
	};

	if (!hasHydrated) return null;

	return (
		<div className="mx-auto max-w-7xl space-y-6 sm:p-6">
			<h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">
				Rekap nilai & presensi
			</h1>
			{/* Main Table Card */}
			<Card className="bg-white border-slate-200 shadow-xs overflow-hidden rounded-xl">
				<CardHeader className="flex flex-col gap-4 p-4 sm:p-6">
					<div>
						<CardTitle className="text-base font-semibold text-slate-900">
							Mata kuliah
						</CardTitle>
						{!isLoading && (
							<p className="mt-0.5 text-sm text-slate-500 tabular-nums">
								{isFilterActive
									? `${filteredCourses.length} dari ${courses.length}`
									: `${courses.length} mata kuliah`}
							</p>
						)}
					</div>

					{/* Search & Filter Bar */}
					<div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-3">
						{/* Search Bar */}
						<div className="relative min-w-0 flex-1">
							<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
							<Input
								placeholder="Cari nama, kode, atau dosen"
								className="h-11 w-full border-slate-200 bg-white pl-9 text-base sm:h-10 sm:text-sm"
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
							/>
						</div>

						{/* Dropdown Filters & Reset Button */}
						<div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
							{/* Filter Angkatan */}
							<Select
								value={filterCohort}
								onValueChange={(val) => setFilterCohort(val || "all")}
							>
								<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-base sm:h-10 sm:w-auto sm:text-sm">
									<SelectValue placeholder="Angkatan">
										{filterCohort === "all"
											? "Semua Angkatan"
											: `Angkatan ${filterCohort}`}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all" className="text-xs">
										Semua Angkatan
									</SelectItem>
									{availableCohorts.map((cohort) => (
										<SelectItem
											key={cohort}
											value={cohort.toString()}
											className="text-xs"
										>
											Angkatan {cohort}
										</SelectItem>
									))}
								</SelectContent>
							</Select>

							{/* Filter Jenis */}
							<Select
								value={filterType}
								onValueChange={(val) => setFilterType(val || "all")}
							>
								<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-base sm:h-10 sm:w-auto sm:text-sm">
									<SelectValue placeholder="Jenis MK">
										{filterType === "all"
											? "Semua Jenis"
											: filterType === "teori"
												? "Kelas Teori"
												: "Kelas Praktik"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all" className="text-xs">
										Semua Jenis
									</SelectItem>
									<SelectItem value="teori" className="text-xs">
										Kelas Teori
									</SelectItem>
									<SelectItem value="praktik" className="text-xs">
										Kelas Praktik
									</SelectItem>
								</SelectContent>
							</Select>

							{/* Filter Peminatan */}
							{uniquePeminatan.length > 0 && (
								<Select
									value={filterPeminatan}
									onValueChange={(val) => setFilterPeminatan(val || "all")}
								>
									<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-base sm:h-10 sm:w-auto sm:text-sm">
										<SelectValue placeholder="Peminatan">
											{filterPeminatan === "all"
												? "Semua Peminatan"
												: `Peminatan: ${filterPeminatan}`}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all" className="text-xs">
											Semua Peminatan
										</SelectItem>
										{uniquePeminatan.map((p, i) => (
											<SelectItem key={i} value={p} className="text-xs">
												{p}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							)}

							{/* Reset Button Inline */}
							{isFilterActive && (
								<Button
									variant="outline"
									size="sm"
									onClick={resetFilters}
									className="h-11 px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 sm:h-10"
								>
									Reset
								</Button>
							)}
						</div>
					</div>
				</CardHeader>

				<CardContent className="p-0">
					<div className="overflow-x-auto min-w-full">
						<Table className="w-full">
							<TableHeader>
								<TableRow className="bg-slate-50/80 hover:bg-slate-50/80 border-b border-slate-200">
									<TableHead className="font-semibold text-slate-700 py-3.5 px-4 text-xs sm:px-6 2xl:w-28">
										<span className="2xl:hidden">Mata kuliah</span>
										<span className="hidden 2xl:inline">Kode</span>
									</TableHead>
									<TableHead className="hidden 2xl:table-cell font-semibold text-slate-700 py-3.5 px-4 min-w-52 text-xs">
										Nama Mata Kuliah
									</TableHead>
									<TableHead className="hidden 2xl:table-cell font-semibold text-slate-700 py-3.5 px-4 min-w-44 text-xs">
										Dosen Pengampu
									</TableHead>
									<TableHead className="hidden 2xl:table-cell font-semibold text-slate-700 py-3.5 px-4 min-w-40 text-xs">
										Peminatan
									</TableHead>
									<TableHead className="hidden 2xl:table-cell font-semibold text-slate-700 py-3.5 px-4 text-center w-28 text-xs">
										Angkatan
									</TableHead>
									<TableHead className="2xl:sticky 2xl:right-0 2xl:z-10 bg-slate-50 font-semibold text-slate-700 py-3.5 px-4 text-right min-w-36 text-xs">
										Aksi
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{isLoading ? (
									<TableRow>
										<TableCell colSpan={6} className="text-center py-12">
											<Loader2 className="h-6 w-6 animate-spin mx-auto text-[#0517B0] mb-2" />
											<p className="text-xs text-slate-400">
												Memuat daftar rekap mata kuliah...
											</p>
										</TableCell>
									</TableRow>
								) : filteredCourses.length === 0 ? (
									<TableRow>
										<TableCell
											colSpan={6}
											className="text-center py-12 text-slate-500"
										>
											<p className="text-sm text-slate-500">
												{isFilterActive
													? "Tidak ada mata kuliah yang cocok."
													: "Belum ada mata kuliah."}
											</p>
											{isFilterActive && (
												<button
													type="button"
													onClick={resetFilters}
													className="mt-1 inline-flex min-h-11 items-center text-sm text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900"
												>
													Reset filter
												</button>
											)}
										</TableCell>
									</TableRow>
								) : (
									filteredCourses.map((c) => (
										<TableRow
											key={c.id}
											className="border-b border-slate-100 hover:bg-slate-50/70"
										>
											<TableCell className="px-4 py-3.5 whitespace-normal sm:px-6">
												<span className="hidden font-mono text-xs font-semibold text-slate-700 2xl:block">
													{c.code}
												</span>
												<div className="2xl:hidden">
													<Link
														href={`/dashboard/mata-kuliah/rekap/${c.id}`}
														className="block text-sm font-semibold text-slate-900 hover:underline"
													>
														{c.name}
													</Link>
													<span className="mt-0.5 block text-xs text-slate-500">
														{c.code} ·{" "}
														<span className="capitalize">{c.type}</span> ·
														Angkatan {c.cohort}
														{user?.role !== "dosen" &&
															` · ${c.dosen?.fullName || "Belum ditugaskan"}`}
													</span>
												</div>
											</TableCell>
											<TableCell className="hidden px-4 py-3.5 text-sm font-semibold text-slate-900 2xl:table-cell">
												<Link
													href={`/dashboard/mata-kuliah/rekap/${c.id}`}
													className="hover:text-[#0517B0] hover:underline"
												>
													{c.name}
												</Link>
												<span className="block text-[11px] font-normal capitalize text-slate-500">
													{c.type}
												</span>
											</TableCell>
											<TableCell className="hidden px-4 py-3.5 text-xs text-slate-700 2xl:table-cell">
												{c.dosen?.fullName || "Belum Ditugaskan"}
											</TableCell>
											<TableCell className="hidden px-4 py-3.5 2xl:table-cell">
												{c.peminatan ? (
													<PeminatanBadge subProgram={c.peminatan} size="sm" />
												) : (
													<span className="text-xs text-slate-400">-</span>
												)}
											</TableCell>
											<TableCell className="hidden px-4 py-3.5 text-center text-xs font-semibold text-slate-700 2xl:table-cell">
												Angkatan {c.cohort}
											</TableCell>
											<TableCell className="bg-white px-4 py-3.5 text-right sm:pr-6 2xl:sticky 2xl:right-0">
												<div className="flex items-center justify-end gap-1.5">
													<Link href={`/dashboard/mata-kuliah/rekap/${c.id}`}>
														<Button
															variant="outline"
															className="h-11 border-blue-200 px-3 text-sm font-medium text-[#0517B0] hover:bg-blue-50 hover:text-[#0517B0] sm:h-9"
															title="Buka Rekapitulasi Nilai & Presensi"
														>
															Rekap nilai
														</Button>
													</Link>
												</div>
											</TableCell>
										</TableRow>
									))
								)}
							</TableBody>
						</Table>
					</div>
				</CardContent>
			</Card>
		</div>
	);
}
