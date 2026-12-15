"use client";

import { ArrowLeft, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { formatTanggal, getJson } from "@/components/mahasiswa/portal-shared";
import { AvatarPersonFallback } from "@/components/ui/AvatarPersonFallback";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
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
import { api, authFetch } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { filterPhone, preventNonPhoneKey } from "@/utils/form-validators";

type ProfileRequest = {
	id: number;
	field: "birthDate" | "parentName";
	newValue: string;
	status: "menunggu" | "disetujui" | "ditolak";
	note: string | null;
};

/** Status pengajuan terbaru untuk satu data yang butuh ACC Akademik (P4). */
function RequestNote({
	requests,
	field,
}: {
	requests: ProfileRequest[];
	field: ProfileRequest["field"];
}) {
	const latest = requests.find((r) => r.field === field);
	if (!latest || latest.status === "disetujui") return null;
	const value =
		field === "birthDate" ? formatTanggal(latest.newValue) : latest.newValue;
	return latest.status === "menunggu" ? (
		<p className="text-sm text-st-menunggu-fg">
			Menunggu persetujuan Akademik: {value}
		</p>
	) : (
		<p className="text-sm text-st-bermasalah-fg">
			Perubahan ke {value} ditolak Akademik
			{latest.note ? `: ${latest.note}` : "."}
		</p>
	);
}

export default function MahasiswaProfil() {
	const { user, isAuthenticated, hasHydrated } = useAuthStore();
	const [mounted, setMounted] = useState(false);
	const [student, setStudent] = useState<any>(null);

	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isUploading, setIsUploading] = useState(false);

	// Form states
	const [phone, setPhone] = useState("");
	const [birthPlace, setBirthPlace] = useState("");
	const [birthDate, setBirthDate] = useState("");
	const [gender, setGender] = useState("");
	const [schoolOrigin, setSchoolOrigin] = useState("");

	const [parentName, setParentName] = useState("");
	const [parentJob, setParentJob] = useState("");
	const [parentIncome, setParentIncome] = useState("");
	const [parentPhone, setParentPhone] = useState("");
	// Hubungan hanya ditanyakan bila belum ada data orang tua dari PMB
	const [parentRelation, setParentRelation] = useState("");
	const [hasParentRecord, setHasParentRecord] = useState(false);
	const [requests, setRequests] = useState<ProfileRequest[]>([]);

	useEffect(() => {
		setMounted(true);
		if (hasHydrated && isAuthenticated && user?.role === "mahasiswa") {
			fetchData();
		}

		const handleFocus = () => {
			if (isAuthenticated && user?.role === "mahasiswa") {
				fetchData();
			}
		};
		window.addEventListener("focus", handleFocus);
		return () => window.removeEventListener("focus", handleFocus);
	}, [user, hasHydrated, isAuthenticated]);

	const fetchData = async () => {
		try {
			const res = await api.mahasiswa.me.get();
			if (res.data?.success && res.data.data) {
				const data = res.data.data as any;
				setStudent(data);

				// Populate form
				setPhone(data?.phone || "");
				setBirthPlace(data?.birthPlace || "");
				setBirthDate(data?.birthDate ? data.birthDate.split("T")[0] : "");
				setGender(data?.gender || "");
				setSchoolOrigin(data?.schoolOrigin || "");

				// Orang tua: satu sumber dengan data orang tua formulir PMB
				const parent = await getJson<{
					relation: string | null;
					parentName: string | null;
					parentJob: string | null;
					parentIncome: string | null;
					parentPhone: string | null;
				}>("/mahasiswa/profil/orang-tua");
				setParentName(parent?.parentName || "");
				setParentJob(parent?.parentJob || "");
				setParentIncome(parent?.parentIncome || "");
				setParentPhone(parent?.parentPhone || "");
				setParentRelation(parent?.relation || "");
				setHasParentRecord(Boolean(parent?.relation));
			}
			setRequests(
				(await getJson<ProfileRequest[]>("/mahasiswa/profil/pengajuan")) ?? [],
			);
		} catch (err) {
			console.error(err);
		}
	};

	const handleSave = async () => {
		if (phone && phone.length < 8) {
			toast.error("Nomor telepon mahasiswa minimal 8 digit");
			return;
		}
		if (parentPhone && parentPhone.length < 8) {
			toast.error("Nomor telepon orang tua minimal 8 digit");
			return;
		}
		const hasParentInput = [
			parentName,
			parentJob,
			parentIncome,
			parentPhone,
		].some((v) => v.trim());
		if (!hasParentRecord && hasParentInput && !parentRelation) {
			toast.error("Pilih hubungan orang tua: ayah, ibu, atau wali");
			return;
		}
		setIsSubmitting(true);
		try {
			const res = await api.mahasiswa.profil.patch({
				phone,
				birthPlace,
				birthDate: birthDate ? new Date(birthDate).toISOString() : undefined,
				gender,
				schoolOrigin,
			});
			// Orang tua disimpan ke data orang tua PMB (satu sumber)
			const parentRes = await authFetch("/mahasiswa/profil/orang-tua", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					...(hasParentRecord || !parentRelation
						? {}
						: { relation: parentRelation }),
					parentName,
					parentJob,
					parentIncome,
					parentPhone,
				}),
			});
			const parentBody = (await parentRes.json().catch(() => ({}))) as {
				success?: boolean;
				message?: string;
				data?: { needsApproval?: boolean };
			};
			if (!parentBody.success) {
				toast.error(parentBody.message || "Gagal menyimpan data orang tua");
				return;
			}
			// P4: tanggal lahir & nama orang tua disimpan setelah disetujui Akademik
			const needsApproval =
				birthDate !== (student?.birthDate?.split("T")[0] || "") ||
				Boolean(parentBody.data?.needsApproval);
			if (res.data?.success) {
				toast.success(
					needsApproval
						? "Profil disimpan. Perubahan tanggal lahir / nama orang tua menunggu persetujuan Akademik."
						: "Profil berhasil diperbarui",
				);
				fetchData();
			} else {
				toast.error(res.data?.message || "Gagal memperbarui profil");
			}
		} catch (error) {
			toast.error("Terjadi kesalahan sistem");
		} finally {
			setIsSubmitting(false);
		}
	};

	const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (!file) return;

		if (!file.type.startsWith("image/")) {
			toast.error("Format file harus berupa gambar");
			return;
		}
		if (file.size > 2 * 1024 * 1024) {
			toast.error("Ukuran maksimal file foto adalah 2MB");
			return;
		}

		setIsUploading(true);
		try {
			const formData = new FormData();
			formData.append("file", file);

			const token = localStorage.getItem("auth-storage")
				? JSON.parse(localStorage.getItem("auth-storage") as string)?.state
						?.token
				: "";

			const uploadRes = await fetch(
				`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}/mahasiswa/profil/photo`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${token}`,
					},
					body: formData,
				},
			);

			const data = await uploadRes.json();

			if (data.success) {
				toast.success("Foto profil berhasil diperbarui");
				fetchData();
				// Beri tahu header (MahasiswaHeader) agar foto avatar ikut berganti
				window.dispatchEvent(new Event("mahasiswa:foto-diperbarui"));
			} else {
				toast.error(data.message || "Gagal mengunggah foto");
			}
		} catch (err) {
			toast.error("Terjadi kesalahan saat mengunggah foto");
		} finally {
			setIsUploading(false);
			if (e.target) e.target.value = "";
		}
	};

	if (!mounted) return null;

	// Hanya baris penempatan yang terisi; perusahaan disembunyikan bila sama dengan mitra.
	const intern = student?.internship;
	const city = intern?.destinationCity;
	const country = intern?.agenNegaraTujuan || student?.destinationCountry;
	const internshipRows = (
		[
			[
				"Mitra penempatan",
				intern?.mitraPenempatanNama || intern?.internshipCompany,
			],
			[
				"Hotel / perusahaan magang",
				intern?.mitraPenempatanNama &&
				intern?.internshipCompany !== intern?.mitraPenempatanNama
					? intern?.internshipCompany
					: null,
			],
			[
				"Kota & negara tujuan",
				city && country ? `${city} (${country})` : city || country,
			],
			["Departemen peminatan", intern?.agenPeminatan || student?.subProgram],
			["Durasi magang", intern?.internshipDuration],
			[
				"Perkiraan keberangkatan",
				intern?.estDepartureDate
					? new Date(intern.estDepartureDate).toLocaleDateString("id-ID", {
							day: "numeric",
							month: "long",
							year: "numeric",
						})
					: null,
			],
		] as [string, string | null | undefined][]
	).filter(([, value]) => value);

	return (
		<div className="max-w-3xl space-y-10 pb-20 sm:pb-12 [&_[data-slot=input]]:min-h-11 [&_[data-slot=select-trigger]]:min-h-11 [&_button]:min-h-11">
			<div className="space-y-4">
				<Link
					href="/mahasiswa/saya"
					className="inline-flex min-h-11 items-center text-sm font-medium text-slate-600 hover:text-slate-900"
				>
					<ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Kembali ke Saya
				</Link>
				<header className="space-y-1">
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
						Profil
					</h1>
				</header>
			</div>

			{/* FOTO PROFIL */}
			<section
				aria-labelledby="foto-profil"
				className="flex items-center gap-4 sm:gap-5"
			>
				<Avatar className="h-20 w-20 shrink-0 border border-slate-200">
					<AvatarImage
						src={
							student?.profilePhotoUrl
								? `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}${student.profilePhotoUrl}`
								: ""
						}
					/>
					<AvatarPersonFallback />
				</Avatar>
				<div className="min-w-0 space-y-2">
					<h2 id="foto-profil" className="sr-only">
						Foto profil
					</h2>
					<p className="text-sm text-slate-500">Pas foto formal, maks. 2 MB.</p>
					<div className="relative w-fit">
						<Button
							disabled={isUploading}
							variant="outline"
							className="border-slate-300 text-slate-700 hover:bg-slate-50"
						>
							{isUploading ? "Mengunggah..." : "Ganti foto"}
						</Button>
						<input
							type="file"
							accept="image/*"
							aria-label="Ganti foto profil"
							className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
							onChange={handlePhotoUpload}
							disabled={isUploading || !student}
						/>
					</div>
				</div>
			</section>

			{/* DATA PRIBADI */}
			<section aria-labelledby="data-pribadi" className="space-y-5">
				<h2
					id="data-pribadi"
					className="text-base font-semibold text-slate-900"
				>
					Data pribadi
				</h2>
				<div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
					<div className="space-y-2">
						<Label htmlFor="profil-tempat-lahir">Tempat lahir</Label>
						<Input
							id="profil-tempat-lahir"
							value={birthPlace}
							onChange={(e) => setBirthPlace(e.target.value)}
							placeholder="Kota kelahiran"
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="profil-tanggal-lahir">
							Tanggal lahir
							<span className="font-normal text-slate-500">
								{" "}
								· diperiksa Akademik
							</span>
						</Label>
						<Input
							id="profil-tanggal-lahir"
							type="date"
							value={birthDate}
							onChange={(e) => setBirthDate(e.target.value)}
						/>
						<RequestNote requests={requests} field="birthDate" />
					</div>
					<div className="space-y-2">
						<Label htmlFor="profil-jenis-kelamin">Jenis kelamin</Label>
						<Select
							value={gender}
							onValueChange={(val) => setGender(val || "")}
						>
							<SelectTrigger id="profil-jenis-kelamin" className="w-full">
								<SelectValue placeholder="Pilih jenis kelamin" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="Laki-laki">Laki-laki</SelectItem>
								<SelectItem value="Perempuan">Perempuan</SelectItem>
							</SelectContent>
						</Select>
					</div>
					<div className="space-y-2">
						<Label htmlFor="profil-telepon">Nomor HP / WhatsApp aktif</Label>
						<Input
							id="profil-telepon"
							inputMode="tel"
							value={phone}
							onKeyDown={preventNonPhoneKey}
							onChange={(e) => setPhone(filterPhone(e.target.value, 15))}
							placeholder="Contoh: 081234567890"
						/>
					</div>
					<div className="space-y-2 sm:col-span-2">
						<Label htmlFor="profil-asal-sekolah">
							Asal sekolah (SMA/SMK/sederajat)
						</Label>
						<Input
							id="profil-asal-sekolah"
							value={schoolOrigin}
							onChange={(e) => setSchoolOrigin(e.target.value)}
							placeholder="Nama sekolah asal"
						/>
					</div>
				</div>
			</section>

			{/* ORANG TUA */}
			<section aria-labelledby="orang-tua" className="space-y-5">
				<h2 id="orang-tua" className="text-base font-semibold text-slate-900">
					Orang tua / wali
				</h2>
				<div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
					{!hasParentRecord && (
						<div className="space-y-2 sm:col-span-2">
							<Label htmlFor="profil-hubungan-ortu">Hubungan</Label>
							<Select
								value={parentRelation}
								onValueChange={(val) => setParentRelation(val || "")}
							>
								<SelectTrigger
									id="profil-hubungan-ortu"
									className="w-full sm:w-1/2"
								>
									<SelectValue placeholder="Pilih ayah, ibu, atau wali" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="ayah">Ayah</SelectItem>
									<SelectItem value="ibu">Ibu</SelectItem>
									<SelectItem value="wali">Wali</SelectItem>
								</SelectContent>
							</Select>
						</div>
					)}
					<div className="space-y-2">
						<Label htmlFor="profil-nama-ortu">
							Nama orang tua / wali
							<span className="font-normal text-slate-500">
								{" "}
								· diperiksa Akademik
							</span>
						</Label>
						<Input
							id="profil-nama-ortu"
							value={parentName}
							onChange={(e) => setParentName(e.target.value)}
							placeholder="Nama lengkap orang tua"
						/>
						<RequestNote requests={requests} field="parentName" />
					</div>
					<div className="space-y-2">
						<Label htmlFor="profil-telepon-ortu">Nomor HP orang tua</Label>
						<Input
							id="profil-telepon-ortu"
							inputMode="tel"
							value={parentPhone}
							onKeyDown={preventNonPhoneKey}
							onChange={(e) => setParentPhone(filterPhone(e.target.value, 15))}
							placeholder="Untuk dihubungi saat darurat"
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="profil-pekerjaan-ortu">Pekerjaan orang tua</Label>
						<Input
							id="profil-pekerjaan-ortu"
							value={parentJob}
							onChange={(e) => setParentJob(e.target.value)}
							placeholder="Pekerjaan saat ini"
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="profil-penghasilan-ortu">
							Perkiraan penghasilan per bulan
						</Label>
						<Select
							value={parentIncome}
							onValueChange={(val) => setParentIncome(val || "")}
						>
							<SelectTrigger id="profil-penghasilan-ortu" className="w-full">
								<SelectValue placeholder="Pilih kisaran penghasilan" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="< Rp 1.000.000">
									Kurang dari Rp 1.000.000
								</SelectItem>
								<SelectItem value="Rp 1.000.000 - Rp 3.000.000">
									Rp 1.000.000 - Rp 3.000.000
								</SelectItem>
								<SelectItem value="Rp 3.000.000 - Rp 5.000.000">
									Rp 3.000.000 - Rp 5.000.000
								</SelectItem>
								<SelectItem value="Rp 5.000.000 - Rp 10.000.000">
									Rp 5.000.000 - Rp 10.000.000
								</SelectItem>
								<SelectItem value="> Rp 10.000.000">
									Lebih dari Rp 10.000.000
								</SelectItem>
							</SelectContent>
						</Select>
					</div>
				</div>
			</section>

			{/* SIMPAN: menempel di atas menu bawah pada HP, di akhir formulir pada layar lebar */}
			<div className="fixed inset-x-0 bottom-[calc(3.5rem_+_env(safe-area-inset-bottom))] z-30 max-sm:mb-0 border-t border-slate-200 bg-white px-4 py-3 sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0">
				<Button
					onClick={handleSave}
					disabled={isSubmitting}
					className="min-h-11 w-full bg-[#0517B0] text-white hover:bg-[#04128A] sm:w-auto sm:px-6"
				>
					{isSubmitting ? "Menyimpan..." : "Simpan perubahan"}
				</Button>
			</div>

			{/* DATA DARI STAF (hanya baca) */}
			<section aria-labelledby="data-staf" className="space-y-1">
				<h2 id="data-staf" className="text-base font-semibold text-slate-900">
					Data dari staf
				</h2>
				<div className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
					<details className="group">
						<summary className="zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30">
							Data akademik
							<ChevronDown
								className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
								aria-hidden
							/>
						</summary>
						<dl className="grid grid-cols-1 gap-4 pb-4 sm:grid-cols-2">
							<ReadOnly
								label="Program & angkatan"
								value={
									student?.program
										? `${student.program} (${student.cohort})`
										: null
								}
							/>
							<ReadOnly
								label="Dosen PA"
								value={student?.pa?.fullName || "Belum ditentukan"}
							/>
						</dl>
					</details>
					<details className="group">
						<summary className="zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30">
							<span>Penempatan magang</span>
							<span className="ml-auto text-xs font-normal text-slate-500">
								{student?.internship?.agenReady
									? "Terverifikasi"
									: "Dalam proses"}
							</span>
							<ChevronDown
								className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
								aria-hidden
							/>
						</summary>
						{internshipRows.length > 0 ? (
							<dl className="grid grid-cols-1 gap-4 pb-4 sm:grid-cols-2">
								{internshipRows.map(([label, value]) => (
									<ReadOnly key={label} label={label} value={value} />
								))}
							</dl>
						) : (
							<p className="pb-4 text-sm text-slate-500">
								Belum ada data penempatan.
							</p>
						)}
					</details>
				</div>
			</section>
		</div>
	);
}

/** Satu pasang label–nilai data yang hanya bisa dibaca. */
function ReadOnly({ label, value }: { label: string; value?: string | null }) {
	if (!value) return null;
	return (
		<div className="min-w-0">
			<dt className="text-xs text-slate-500">{label}</dt>
			<dd className="mt-0.5 text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
				{value}
			</dd>
		</div>
	);
}
