"use client";

import {
	AlertCircle,
	Building2,
	CheckCircle2,
	Clock,
	Lock,
	Save,
	Upload,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PasswordStrengthChecklist } from "@/components/security/PasswordStrengthChecklist";
import { AvatarPersonFallback } from "@/components/ui/AvatarPersonFallback";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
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
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import {
	evaluatePasswordStrength,
	filterPhone,
	preventNonPhoneKey,
} from "@/utils/form-validators";

export default function MahasiswaProfil() {
	const { user, isAuthenticated, hasHydrated, updateUser } = useAuthStore();
	const [mounted, setMounted] = useState(false);
	const [student, setStudent] = useState<any>(null);

	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isUploading, setIsUploading] = useState(false);

	// Keamanan Kata Sandi
	const [pwdForm, setPwdForm] = useState({
		currentPassword: "",
		newPassword: "",
		confirmNewPassword: "",
	});
	const [isChangingPwd, setIsChangingPwd] = useState(false);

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

				setParentName(data?.parentName || "");
				setParentJob(data?.parentJob || "");
				setParentIncome(data?.parentIncome || "");
				setParentPhone(data?.parentPhone || "");
			}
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
		setIsSubmitting(true);
		try {
			const res = await api.mahasiswa.profil.patch({
				phone,
				birthPlace,
				birthDate: birthDate ? new Date(birthDate).toISOString() : undefined,
				gender,
				schoolOrigin,
				parentName,
				parentJob,
				parentIncome,
				parentPhone,
			});
			if (res.data?.success) {
				toast.success("Profil berhasil diperbarui");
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

	return (
		<div className="max-w-4xl mx-auto space-y-6">
			<Card className="border-slate-200 shadow-sm overflow-hidden">
				<div className="h-2 w-full bg-[#0517B0]"></div>
				<CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-6">
					<CardTitle className="text-2xl text-slate-800">
						Profil & Biodata Mahasiswa
					</CardTitle>
					<CardDescription className="text-sm mt-1">
						Lengkapi data diri Anda sesuai dengan identitas kependudukan yang
						sah. Beberapa data akademik dikunci dan hanya dapat diubah oleh
						administrator.
					</CardDescription>
				</CardHeader>
				<CardContent className="p-6">
					{/* FOTO PROFIL */}
					<div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 mb-8 pb-8 border-b border-slate-100">
						<Avatar className="h-32 w-32 border-4 border-white shadow-md">
							<AvatarImage
								src={
									student?.profilePhotoUrl
										? `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}${student.profilePhotoUrl}`
										: ""
								}
							/>
							<AvatarPersonFallback />
						</Avatar>
						<div className="flex flex-col items-center sm:items-start gap-2">
							<h3 className="text-lg font-semibold text-slate-800">
								Foto Profil
							</h3>
							<p className="text-sm text-slate-500 text-center sm:text-left mb-2 max-w-sm">
								Gunakan pas foto formal berlatar belakang warna solid
								(merah/biru). Maksimal ukuran file 2MB.
							</p>
							<div className="relative">
								<Button
									disabled={isUploading}
									variant="outline"
									className="border-[#0517B0] text-[#0517B0] hover:bg-blue-50"
								>
									{isUploading ? (
										"Mengunggah..."
									) : (
										<>
											<Upload className="w-4 h-4 mr-2" /> Unggah Foto Baru
										</>
									)}
								</Button>
								<input
									type="file"
									accept="image/*"
									className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
									onChange={handlePhotoUpload}
									disabled={isUploading || !student}
								/>
							</div>
						</div>
					</div>

					{/* DATA READ-ONLY */}
					<div className="mb-10">
						<div className="flex items-center gap-2 mb-4">
							<Lock className="w-4 h-4 text-slate-500" />
							<h3 className="text-sm font-bold text-slate-700 uppercase tracking-wider">
								Data Akademik (Terkunci)
							</h3>
						</div>
						<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									Nama Lengkap
								</Label>
								<p className="font-medium text-slate-800 text-sm truncate">
									{student?.name || "-"}
								</p>
							</div>
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									NIM
								</Label>
								<p className="font-medium text-slate-800 text-sm">
									{student?.nim || "-"}
								</p>
							</div>
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									Program & Angkatan
								</Label>
								<p className="font-medium text-slate-800 text-sm">
									{student?.program || "-"} ({student?.cohort})
								</p>
							</div>
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									Dosen PA
								</Label>
								<p className="font-medium text-slate-800 text-sm truncate">
									{student?.pa?.fullName || "Belum Ditentukan"}
								</p>
							</div>
						</div>
					</div>

					{/* DATA PENEMPATAN MAGANG (TERKUNCI) */}
					<div className="mb-10">
						<div className="flex items-center justify-between mb-4">
							<div className="flex items-center gap-2">
								<Building2 className="w-4 h-4 text-[#0517B0]" />
								<h3 className="text-sm font-bold text-slate-700 uppercase tracking-wider">
									Informasi Penempatan Magang Industri
								</h3>
							</div>
							{student?.internship?.agenReady ? (
								<Badge className="bg-emerald-100 text-emerald-800 border-0 text-xs font-semibold gap-1">
									<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />{" "}
									Penempatan Terverifikasi
								</Badge>
							) : (
								<Badge
									variant="outline"
									className="text-slate-500 bg-white text-xs font-medium gap-1"
								>
									<Clock className="w-3.5 h-3.5 text-amber-500" /> Proses
									Penempatan
								</Badge>
							)}
						</div>
						<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									Mitra Penempatan
								</Label>
								<p className="font-semibold text-slate-900 text-sm">
									{student?.internship?.mitraPenempatanNama ||
										student?.internship?.internshipCompany ||
										"-"}
								</p>
							</div>
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									Hotel / Perusahaan Magang
								</Label>
								<p className="font-medium text-slate-800 text-sm truncate">
									{student?.internship?.internshipCompany || "-"}
								</p>
							</div>
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									Kota & Negara Tujuan
								</Label>
								<p className="font-medium text-slate-800 text-sm">
									{student?.internship?.destinationCity || "-"} (
									{student?.internship?.agenNegaraTujuan ||
										student?.destinationCountry ||
										"-"}
									)
								</p>
							</div>
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									Departemen Peminatan
								</Label>
								<p className="font-bold text-blue-700 text-sm">
									{student?.internship?.agenPeminatan ||
										student?.subProgram ||
										"-"}
								</p>
							</div>
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									Durasi Magang
								</Label>
								<p className="font-medium text-slate-800 text-sm">
									{student?.internship?.internshipDuration ||
										"12 Bulan (1 Tahun)"}
								</p>
							</div>
							<div>
								<Label className="text-xs text-slate-500 font-semibold mb-1 block">
									Estimasi Keberangkatan
								</Label>
								<p className="font-medium text-slate-800 text-sm">
									{student?.internship?.estDepartureDate
										? new Date(
												student.internship.estDepartureDate,
											).toLocaleDateString("id-ID", {
												day: "numeric",
												month: "long",
												year: "numeric",
											})
										: "-"}
								</p>
							</div>
						</div>
					</div>

					{/* DATA EDITABLE: PRIBADI */}
					<div className="mb-10">
						<h3 className="text-sm font-bold text-[#0517B0] uppercase tracking-wider mb-4 pb-2 border-b border-slate-100">
							Informasi Pribadi
						</h3>
						<div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
							<div className="grid grid-cols-2 gap-4 md:col-span-2">
								<div className="space-y-2">
									<Label>Tempat Lahir</Label>
									<Input
										value={birthPlace}
										onChange={(e) => setBirthPlace(e.target.value)}
										placeholder="Kota kelahiran"
									/>
								</div>
								<div className="space-y-2">
									<Label>Tanggal Lahir</Label>
									<Input
										type="date"
										value={birthDate}
										onChange={(e) => setBirthDate(e.target.value)}
									/>
								</div>
							</div>
							<div className="space-y-2">
								<Label>Jenis Kelamin</Label>
								<Select
									value={gender}
									onValueChange={(val) => setGender(val || "")}
								>
									<SelectTrigger>
										<SelectValue placeholder="Pilih Jenis Kelamin" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Laki-laki">Laki-laki</SelectItem>
										<SelectItem value="Perempuan">Perempuan</SelectItem>
									</SelectContent>
								</Select>
							</div>
							<div className="space-y-2">
								<Label>Nomor Telepon / WhatsApp Aktif</Label>
								<Input
									value={phone}
									onKeyDown={preventNonPhoneKey}
									onChange={(e) => setPhone(filterPhone(e.target.value, 15))}
									placeholder="Contoh: 081234567890"
								/>
							</div>
							<div className="space-y-2">
								<Label>Asal Sekolah (SMA/SMK/Sederajat)</Label>
								<Input
									value={schoolOrigin}
									onChange={(e) => setSchoolOrigin(e.target.value)}
									placeholder="Nama sekolah asal"
								/>
							</div>
						</div>
					</div>

					{/* DATA EDITABLE: ORANG TUA */}
					<div className="mb-8">
						<h3 className="text-sm font-bold text-[#0517B0] uppercase tracking-wider mb-4 pb-2 border-b border-slate-100">
							Informasi Orang Tua / Wali
						</h3>
						<div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
							<div className="space-y-2">
								<Label>Nama Orang Tua / Wali</Label>
								<Input
									value={parentName}
									onChange={(e) => setParentName(e.target.value)}
									placeholder="Nama lengkap orang tua"
								/>
							</div>
							<div className="space-y-2">
								<Label>Nomor Telepon Orang Tua</Label>
								<Input
									value={parentPhone}
									onKeyDown={preventNonPhoneKey}
									onChange={(e) =>
										setParentPhone(filterPhone(e.target.value, 15))
									}
									placeholder="Nomor kontak orang tua darurat"
								/>
							</div>
							<div className="space-y-2">
								<Label>Pekerjaan Orang Tua</Label>
								<Input
									value={parentJob}
									onChange={(e) => setParentJob(e.target.value)}
									placeholder="Pekerjaan saat ini"
								/>
							</div>
							<div className="space-y-2">
								<Label>Estimasi Penghasilan per Bulan</Label>
								<Select
									value={parentIncome}
									onValueChange={(val) => setParentIncome(val || "")}
								>
									<SelectTrigger>
										<SelectValue placeholder="Pilih Kisaran Penghasilan" />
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
					</div>

					<div className="flex items-center justify-between p-4 bg-blue-50 border border-blue-100 rounded-lg">
						<div className="flex items-center gap-3">
							<AlertCircle className="w-5 h-5 text-blue-600 shrink-0" />
							<p className="text-sm text-blue-800">
								Pastikan semua data terisi dengan benar. Data ini akan digunakan
								untuk keperluan pemberkasan.
							</p>
						</div>
						<Button
							onClick={handleSave}
							disabled={isSubmitting}
							className="bg-[#0517B0] hover:bg-[#04128A] text-white whitespace-nowrap ml-4"
						>
							{isSubmitting ? (
								"Menyimpan..."
							) : (
								<>
									<Save className="w-4 h-4 mr-2" /> Simpan Data
								</>
							)}
						</Button>
					</div>
				</CardContent>
			</Card>

			{/* Kartu Keamanan Akun & Ubah Kata Sandi */}
			<Card>
				<CardHeader>
					<CardTitle className="flex items-center gap-2">
						<Lock className="w-5 h-5 text-[#0517B0]" />
						Keamanan Akun &amp; Kata Sandi
					</CardTitle>
					<CardDescription>
						Perbarui kata sandi akun Anda secara berkala. Jika Anda masih
						menggunakan kata sandi bawaan (tanggal lahir), segera ganti demi
						keamanan akun.
					</CardDescription>
				</CardHeader>
				<CardContent>
					{user?.mustChangePassword && (
						<div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
							<AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
							<span>
								<strong>Wajib Ganti Kata Sandi:</strong> Akun Anda masih memakai
								kata sandi awal. Silakan buat kata sandi baru yang kuat.
							</span>
						</div>
					)}
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							const check = evaluatePasswordStrength(pwdForm.newPassword, {
								username: user?.username,
								email: user?.email,
							});
							if (!check.valid) {
								toast.error(
									check.errorMessage ||
										"Kata sandi baru belum memenuhi standar keamanan",
								);
								return;
							}
							if (pwdForm.newPassword !== pwdForm.confirmNewPassword) {
								toast.error("Konfirmasi kata sandi tidak cocok");
								return;
							}
							try {
								setIsChangingPwd(true);
								const res = await api.auth["change-password"].post({
									currentPassword: pwdForm.currentPassword,
									newPassword: pwdForm.newPassword,
									confirmNewPassword: pwdForm.confirmNewPassword,
								});
								const resData = res.data as any;
								if (res.error || !resData?.success) {
									const errMsg =
										(res.error?.value as any)?.message ||
										resData?.message ||
										"Gagal mengubah kata sandi";
									toast.error(errMsg);
									return;
								}
								toast.success("Kata sandi berhasil diperbarui!");
								setPwdForm({
									currentPassword: "",
									newPassword: "",
									confirmNewPassword: "",
								});
								updateUser({
									mustChangePassword: false,
									passwordChangedAt: new Date().toISOString(),
								});
							} catch {
								toast.error("Terjadi kesalahan saat mengubah kata sandi");
							} finally {
								setIsChangingPwd(false);
							}
						}}
						className="space-y-4 max-w-lg"
					>
						<div className="space-y-2">
							<Label>Kata Sandi Saat Ini *</Label>
							<Input
								type="password"
								required
								value={pwdForm.currentPassword}
								onChange={(e) =>
									setPwdForm((prev) => ({
										...prev,
										currentPassword: e.target.value,
									}))
								}
								placeholder="Masukkan kata sandi saat ini"
							/>
						</div>
						<div className="space-y-2">
							<Label>Kata Sandi Baru *</Label>
							<Input
								type="password"
								required
								value={pwdForm.newPassword}
								onChange={(e) =>
									setPwdForm((prev) => ({
										...prev,
										newPassword: e.target.value,
									}))
								}
								placeholder="Minimal 8 karakter (A-Z, a-z, 0-9)"
							/>
							<PasswordStrengthChecklist
								password={pwdForm.newPassword}
								username={user?.username}
								email={user?.email}
							/>
						</div>
						<div className="space-y-2">
							<Label>Konfirmasi Kata Sandi Baru *</Label>
							<Input
								type="password"
								required
								value={pwdForm.confirmNewPassword}
								onChange={(e) =>
									setPwdForm((prev) => ({
										...prev,
										confirmNewPassword: e.target.value,
									}))
								}
								placeholder="Ketik ulang kata sandi baru"
							/>
						</div>
						<Button
							type="submit"
							disabled={isChangingPwd}
							className="bg-[#0517B0] hover:bg-[#04128A] text-white"
						>
							{isChangingPwd ? "Memperbarui..." : "Perbarui Kata Sandi"}
						</Button>
					</form>
				</CardContent>
			</Card>
		</div>
	);
}
