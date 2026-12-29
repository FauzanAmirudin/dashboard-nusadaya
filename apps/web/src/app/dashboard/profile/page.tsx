"use client";

import { Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ActiveSessionsPanel } from "@/components/security/ActiveSessionsPanel";
import { PasswordStrengthChecklist } from "@/components/security/PasswordStrengthChecklist";
import { AvatarPersonFallback } from "@/components/ui/AvatarPersonFallback";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { API_URL, api, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { getUserRoles, useAuthStore } from "@/store";
import { evaluatePasswordStrength } from "@/utils/form-validators";

const ROLE_LABELS: Record<string, string> = {
	superadmin: "Super Admin",
	pmb: "Admin PMB",
	akademik: "Admin Akademik",
	finance: "Admin Finance",
	crm: "Admin CRM",
	pa: "Pembimbing Akademik (PA)",
	dosen: "Dosen Pengajar",
	evaluator: "Tim Evaluasi",
	magang: "Tim Magang",
};

export default function ProfilePage() {
	const { user, hasHydrated, updateUser } = useAuthStore();
	const [activeTab, setActiveTab] = useState("info");
	const [isLoading, setIsLoading] = useState(true);

	// Profile Form State
	const [profileForm, setProfileForm] = useState({
		fullName: "",
		username: "",
		email: "",
		phone: "",
		profilePhotoUrl: "",
		role: "",
		roles: [] as string[],
		createdAt: "",
		mustChangePassword: false,
		passwordChangedAt: "",
	});
	const [isSavingProfile, setIsSavingProfile] = useState(false);
	const [uploadingPhoto, setUploadingPhoto] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);

	// Email Change Protection State (T7.2)
	const [isEmailChangeModalOpen, setIsEmailChangeModalOpen] = useState(false);
	const [emailVerifyPassword, setEmailVerifyPassword] = useState("");

	// Password Form State
	const [passwordForm, setPasswordForm] = useState({
		currentPassword: "",
		newPassword: "",
		confirmNewPassword: "",
	});
	const [showCurrentPassword, setShowCurrentPassword] = useState(false);
	const [showNewPassword, setShowNewPassword] = useState(false);
	const [showConfirmPassword, setShowConfirmPassword] = useState(false);
	const [isSavingPassword, setIsSavingPassword] = useState(false);

	// Fetch full profile data from API
	const fetchProfileData = async () => {
		try {
			setIsLoading(true);
			const { data, error } = await api.auth.profile.get();
			if (error) {
				const errMsg =
					(error as any)?.value?.message ||
					(error as any)?.message ||
					"Gagal memuat profil";
				toast.error(errMsg);
				return;
			}
			const resData = data as any;
			if (resData?.success && resData?.data) {
				const u = resData.data;
				setProfileForm({
					fullName: u.fullName || "",
					username: u.username || "",
					email: u.email || "",
					phone: u.phone || "",
					profilePhotoUrl: u.profilePhotoUrl || "",
					role: u.role || "",
					roles: u.roles || (u.role ? [u.role] : []),
					createdAt: u.createdAt
						? new Date(u.createdAt).toLocaleDateString("id-ID", {
								day: "numeric",
								month: "long",
								year: "numeric",
							})
						: "-",
					mustChangePassword: Boolean(u.mustChangePassword),
					passwordChangedAt: u.passwordChangedAt
						? new Date(u.passwordChangedAt).toLocaleString("id-ID", {
								day: "numeric",
								month: "long",
								year: "numeric",
								hour: "2-digit",
								minute: "2-digit",
							})
						: "",
				});
				if (u.mustChangePassword) {
					setActiveTab("security");
				}
				// Sync Zustand store
				updateUser({
					fullName: u.fullName,
					username: u.username,
					email: u.email,
					phone: u.phone,
					profilePhotoUrl: u.profilePhotoUrl,
					role: u.role,
					roles: u.roles,
					mustChangePassword: Boolean(u.mustChangePassword),
					passwordChangedAt: u.passwordChangedAt || null,
				});
			}
		} catch (err: any) {
			console.error("Failed to load profile:", err);
			toast.error("Gagal memuat data profil");
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		if (hasHydrated) {
			fetchProfileData();
		}
	}, [hasHydrated]);

	// Handle Photo Upload
	const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (!file) return;

		// Client side validation
		if (!file.type.startsWith("image/")) {
			toast.error("File harus berupa gambar (JPG/PNG/WEBP)");
			return;
		}
		if (file.size > 5 * 1024 * 1024) {
			toast.error("Ukuran file maksimal 5MB");
			return;
		}

		try {
			setUploadingPhoto(true);
			const formDataPayload = new FormData();
			formDataPayload.append("file", file);

			const res = await fetch(`${API_URL}/files/upload`, {
				method: "POST",
				headers: { Authorization: `Bearer ${getToken()}` },
				body: formDataPayload,
			});

			if (!res.ok) throw new Error("Gagal mengunggah foto");
			const json = await res.json();

			if (json.success && json.url) {
				setProfileForm((prev) => ({ ...prev, profilePhotoUrl: json.url }));
				toast.success(
					"Foto profil berhasil diunggah. Klik 'Simpan Perubahan' untuk menerapkan.",
				);
			}
		} catch (err) {
			console.error(err);
			toast.error("Gagal mengunggah foto profil");
		} finally {
			setUploadingPhoto(false);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	};

	// Eksekusi update profile ke backend
	const executeProfileUpdate = async (currentPassword?: string) => {
		try {
			setIsSavingProfile(true);
			const { data, error } = await api.auth.profile.put({
				fullName: profileForm.fullName.trim(),
				username: profileForm.username.trim(),
				email: profileForm.email.trim() || undefined,
				phone: profileForm.phone.trim() || undefined,
				profilePhotoUrl: profileForm.profilePhotoUrl || undefined,
				currentPassword,
			});

			if (error) {
				const errMsg =
					(error as any)?.value?.message ||
					(error as any)?.message ||
					"Gagal memperbarui profil";
				toast.error(errMsg);
				return false;
			}

			const resData = data as any;
			if (resData?.success && resData?.data) {
				toast.success("Profil berhasil diperbarui!");
				updateUser({
					fullName: resData.data.fullName,
					username: resData.data.username,
					email: resData.data.email || undefined,
					phone: resData.data.phone || undefined,
					profilePhotoUrl: resData.data.profilePhotoUrl || undefined,
					role: resData.data.role,
					roles: resData.data.roles,
				});
				setIsEmailChangeModalOpen(false);
				setEmailVerifyPassword("");
				return true;
			}
			return false;
		} catch (err: any) {
			console.error("Save profile error:", err);
			toast.error(err?.message || "Gagal memperbarui data profil.");
			return false;
		} finally {
			setIsSavingProfile(false);
		}
	};

	// Handle Save Profile
	const handleSaveProfile = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!profileForm.fullName.trim()) {
			toast.error("Nama lengkap wajib diisi.");
			return;
		}
		if (!profileForm.username.trim()) {
			toast.error("Username wajib diisi.");
			return;
		}

		// Jika alamat email diubah, minta verifikasi password saat ini (T7.2)
		const isEmailChanged =
			profileForm.email.trim().toLowerCase() !==
			(user?.email || "").trim().toLowerCase();
		if (isEmailChanged) {
			setEmailVerifyPassword("");
			setIsEmailChangeModalOpen(true);
			return;
		}

		await executeProfileUpdate();
	};

	// Handle Change Password
	const handleChangePassword = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!passwordForm.currentPassword) {
			toast.error("Password saat ini wajib diisi.");
			return;
		}
		if (!passwordForm.newPassword) {
			toast.error("Password baru wajib diisi.");
			return;
		}
		const strength = evaluatePasswordStrength(passwordForm.newPassword, {
			username: profileForm.username,
			email: profileForm.email,
		});
		if (!strength.valid) {
			toast.error(
				strength.errorMessage ||
					"Password baru belum memenuhi standar keamanan.",
			);
			return;
		}
		if (passwordForm.newPassword === passwordForm.currentPassword) {
			toast.error(
				"Kata sandi baru tidak boleh sama dengan kata sandi saat ini.",
			);
			return;
		}
		if (passwordForm.newPassword !== passwordForm.confirmNewPassword) {
			toast.error("Konfirmasi password baru tidak cocok.");
			return;
		}

		try {
			setIsSavingPassword(true);
			const { data, error } = await api.auth["change-password"].post({
				currentPassword: passwordForm.currentPassword,
				newPassword: passwordForm.newPassword,
				confirmNewPassword: passwordForm.confirmNewPassword,
			});

			if (error) {
				const errMsg =
					(error as any)?.value?.message ||
					(error as any)?.message ||
					"Gagal memperbarui password";
				toast.error(errMsg);
				return;
			}

			if (data?.success) {
				const changedAt =
					(data as any).passwordChangedAt || new Date().toISOString();
				toast.success(
					(data as any).message ||
						"Password berhasil diubah! Seluruh sesi di perangkat lain telah dicabut.",
				);
				setProfileForm((prev) => ({
					...prev,
					mustChangePassword: false,
					passwordChangedAt: new Date(changedAt).toLocaleString("id-ID", {
						day: "numeric",
						month: "long",
						year: "numeric",
						hour: "2-digit",
						minute: "2-digit",
					}),
				}));
				updateUser({
					mustChangePassword: false,
					passwordChangedAt: changedAt,
				});
				setPasswordForm({
					currentPassword: "",
					newPassword: "",
					confirmNewPassword: "",
				});
			}
		} catch (err: any) {
			console.error("Change password error:", err);
			toast.error(err?.message || "Gagal memperbarui kata sandi.");
		} finally {
			setIsSavingPassword(false);
		}
	};

	const userRoles = getUserRoles(user);
	if (isLoading) {
		return (
			<div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
				<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
				<p className="text-sm font-medium text-slate-500">
					Memuat profil pengguna...
				</p>
			</div>
		);
	}

	const fieldClass = "h-11 text-sm sm:h-10";
	const labelClass = "text-sm font-medium text-slate-700";
	const primaryClass =
		"h-11 w-full cursor-pointer bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90 sm:h-10 sm:w-auto";
	const eyeButtonClass =
		"absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-md text-slate-400 outline-none hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-slate-400";
	const roleText = userRoles.map((r) => ROLE_LABELS[r] || r).join(", ");

	return (
		<div className="space-y-6 pb-12">
			<header>
				<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
					Profil Saya
				</h1>
				<p className="mt-1 text-sm text-slate-500">
					Data diri dan kata sandi akun Anda.
				</p>
			</header>

			{/* Ringkasan akun & foto profil */}
			<section
				aria-label="Ringkasan akun"
				className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6"
			>
				<div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
					<Avatar className="size-12 shrink-0 border border-slate-200 bg-slate-100 sm:size-16">
						<AvatarImage
							src={
								profileForm.profilePhotoUrl
									? `${API_URL}${profileForm.profilePhotoUrl}`
									: ""
							}
							alt={profileForm.fullName}
							className="object-cover"
						/>
						<AvatarPersonFallback />
					</Avatar>
					<div className="min-w-0">
						<h2 className="text-lg font-semibold break-words text-slate-900 sm:truncate">
							{profileForm.fullName || "Pengguna"}
						</h2>
						<p className="mt-0.5 text-sm text-slate-500">
							@{profileForm.username || "username"}
							{roleText && (
								<>
									<span className="hidden sm:inline"> · </span>
									<span className="block sm:inline">{roleText}</span>
								</>
							)}
						</p>
						{profileForm.createdAt && (
							<p className="mt-0.5 hidden text-sm text-slate-400 sm:block">
								Terdaftar sejak {profileForm.createdAt}
							</p>
						)}
					</div>
				</div>

				<div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
					<input
						type="file"
						ref={fileInputRef}
						onChange={handlePhotoUpload}
						accept="image/*"
						className="hidden"
					/>
					<Button
						type="button"
						variant="outline"
						onClick={() => fileInputRef.current?.click()}
						disabled={uploadingPhoto}
						className={cn(
							"h-11 cursor-pointer px-4 sm:h-9",
							!profileForm.profilePhotoUrl && "col-span-2",
						)}
					>
						{uploadingPhoto && (
							<Loader2 aria-hidden className="size-4 animate-spin" />
						)}
						Ganti foto
					</Button>
					{profileForm.profilePhotoUrl && (
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setProfileForm((prev) => ({
									...prev,
									profilePhotoUrl: "",
								}));
								toast.info(
									"Foto profil dihapus. Klik 'Simpan Perubahan' untuk menerapkan.",
								);
							}}
							className="h-11 cursor-pointer px-4 text-rose-600 hover:text-rose-700 sm:h-9"
						>
							Hapus foto
						</Button>
					)}
				</div>
			</section>

			<Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
				<div className="overflow-x-auto border-b border-slate-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
					<TabsList variant="line" className="h-auto w-max gap-6 p-0">
						<TabsTrigger
							value="info"
							className="h-11 flex-none rounded-none px-0 text-slate-500 hover:text-slate-900 after:bg-slate-900 data-active:text-slate-900 group-data-horizontal/tabs:after:bottom-0"
						>
							Data pribadi
						</TabsTrigger>
						<TabsTrigger
							value="security"
							className="h-11 flex-none rounded-none px-0 text-slate-500 hover:text-slate-900 after:bg-slate-900 data-active:text-slate-900 group-data-horizontal/tabs:after:bottom-0"
						>
							Kata sandi
						</TabsTrigger>
					</TabsList>
				</div>

				{/* TAB 1: DATA PRIBADI */}
				<TabsContent value="info" className="mt-4 focus-visible:outline-none">
					<section className="rounded-xl border border-slate-200 bg-white">
						<form onSubmit={handleSaveProfile}>
							<div className="grid grid-cols-1 gap-4 p-4 sm:p-6 md:grid-cols-2">
								<div className="space-y-1.5">
									<Label htmlFor="profile-fullname" className={labelClass}>
										Nama lengkap *
									</Label>
									<Input
										id="profile-fullname"
										value={profileForm.fullName}
										onChange={(e) =>
											setProfileForm((prev) => ({
												...prev,
												fullName: e.target.value,
											}))
										}
										placeholder="Nama lengkap Anda"
										className={fieldClass}
										required
									/>
								</div>

								<div className="space-y-1.5">
									<Label htmlFor="profile-username" className={labelClass}>
										Username *
									</Label>
									<div className="relative">
										<span
											aria-hidden
											className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-slate-400"
										>
											@
										</span>
										<Input
											id="profile-username"
											value={profileForm.username}
											onChange={(e) =>
												setProfileForm((prev) => ({
													...prev,
													username: e.target.value
														.toLowerCase()
														.replace(/[^a-z0-9_.-]/g, ""),
												}))
											}
											placeholder="username_anda"
											className={cn(fieldClass, "pl-6.5")}
											required
										/>
									</div>
								</div>

								<div className="space-y-1.5">
									<Label htmlFor="profile-email" className={labelClass}>
										Email
									</Label>
									<Input
										id="profile-email"
										type="email"
										value={profileForm.email}
										onChange={(e) =>
											setProfileForm((prev) => ({
												...prev,
												email: e.target.value,
											}))
										}
										placeholder="nama@nusadaya.ac.id"
										className={fieldClass}
									/>
								</div>

								<div className="space-y-1.5">
									<Label htmlFor="profile-phone" className={labelClass}>
										No WhatsApp
									</Label>
									<Input
										id="profile-phone"
										type="tel"
										value={profileForm.phone}
										onChange={(e) =>
											setProfileForm((prev) => ({
												...prev,
												phone: e.target.value.replace(/[^0-9+]/g, ""),
											}))
										}
										placeholder="08123456789"
										className={fieldClass}
									/>
								</div>
							</div>

							<div className="flex border-t border-slate-100 p-4 sm:justify-end sm:px-6">
								<Button
									type="submit"
									disabled={isSavingProfile}
									className={primaryClass}
								>
									{isSavingProfile && (
										<Loader2 aria-hidden className="size-4 animate-spin" />
									)}
									{isSavingProfile ? "Menyimpan…" : "Simpan perubahan"}
								</Button>
							</div>
						</form>
					</section>
				</TabsContent>

				{/* TAB 2: KATA SANDI */}
				<TabsContent
					value="security"
					className="mt-4 focus-visible:outline-none"
				>
					<section className="rounded-xl border border-slate-200 bg-white">
						<form onSubmit={handleChangePassword}>
							<div className="max-w-xl space-y-4 p-4 sm:p-6">
								{profileForm.mustChangePassword && (
									<p
										role="alert"
										className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
									>
										<strong>Wajib ganti kata sandi.</strong> Akun Anda masih
										memakai kata sandi awal/sementara.
									</p>
								)}
								<p className="text-sm text-slate-500">
									Minimal 8 karakter berisi huruf besar, huruf kecil, dan angka.
									{profileForm.passwordChangedAt &&
										` Terakhir diubah: ${profileForm.passwordChangedAt}.`}
								</p>

								<div className="space-y-1.5">
									<div className="flex items-center justify-between gap-4">
										<Label
											htmlFor="profile-current-password"
											className={labelClass}
										>
											Kata sandi saat ini *
										</Label>
										<Link
											href={`/lupa-sandi?akun=${encodeURIComponent(profileForm.username)}`}
											className="-my-3 inline-flex min-h-11 items-center text-sm font-medium text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 hover:decoration-slate-900"
										>
											Lupa kata sandi?
										</Link>
									</div>
									<div className="relative">
										<Input
											id="profile-current-password"
											type={showCurrentPassword ? "text" : "password"}
											value={passwordForm.currentPassword}
											onChange={(e) =>
												setPasswordForm((prev) => ({
													...prev,
													currentPassword: e.target.value,
												}))
											}
											placeholder="Kata sandi saat ini"
											className={cn(fieldClass, "pr-11")}
											required
										/>
										<button
											type="button"
											aria-label={
												showCurrentPassword
													? "Sembunyikan kata sandi"
													: "Tampilkan kata sandi"
											}
											onClick={() => setShowCurrentPassword((prev) => !prev)}
											className={eyeButtonClass}
										>
											{showCurrentPassword ? (
												<EyeOff aria-hidden className="size-4" />
											) : (
												<Eye aria-hidden className="size-4" />
											)}
										</button>
									</div>
								</div>

								<div className="space-y-1.5">
									<Label htmlFor="profile-new-password" className={labelClass}>
										Kata sandi baru *
									</Label>
									<div className="relative">
										<Input
											id="profile-new-password"
											type={showNewPassword ? "text" : "password"}
											value={passwordForm.newPassword}
											onChange={(e) =>
												setPasswordForm((prev) => ({
													...prev,
													newPassword: e.target.value,
												}))
											}
											placeholder="Minimal 8 karakter (A-Z, a-z, 0-9)"
											className={cn(fieldClass, "pr-11")}
											required
										/>
										<button
											type="button"
											aria-label={
												showNewPassword
													? "Sembunyikan kata sandi"
													: "Tampilkan kata sandi"
											}
											onClick={() => setShowNewPassword((prev) => !prev)}
											className={eyeButtonClass}
										>
											{showNewPassword ? (
												<EyeOff aria-hidden className="size-4" />
											) : (
												<Eye aria-hidden className="size-4" />
											)}
										</button>
									</div>
									<PasswordStrengthChecklist
										password={passwordForm.newPassword}
										username={profileForm.username}
										email={profileForm.email}
									/>
								</div>

								<div className="space-y-1.5">
									<Label
										htmlFor="profile-confirm-password"
										className={labelClass}
									>
										Ulangi kata sandi baru *
									</Label>
									<div className="relative">
										<Input
											id="profile-confirm-password"
											type={showConfirmPassword ? "text" : "password"}
											value={passwordForm.confirmNewPassword}
											onChange={(e) =>
												setPasswordForm((prev) => ({
													...prev,
													confirmNewPassword: e.target.value,
												}))
											}
											placeholder="Ketik ulang kata sandi baru"
											className={cn(fieldClass, "pr-11")}
											required
										/>
										<button
											type="button"
											aria-label={
												showConfirmPassword
													? "Sembunyikan kata sandi"
													: "Tampilkan kata sandi"
											}
											onClick={() => setShowConfirmPassword((prev) => !prev)}
											className={eyeButtonClass}
										>
											{showConfirmPassword ? (
												<EyeOff aria-hidden className="size-4" />
											) : (
												<Eye aria-hidden className="size-4" />
											)}
										</button>
									</div>
									{passwordForm.confirmNewPassword &&
										passwordForm.newPassword !==
											passwordForm.confirmNewPassword && (
											<p className="text-sm text-rose-600">
												Kata sandi tidak cocok.
											</p>
										)}
								</div>
								<div className="flex pt-2 sm:justify-end">
									<Button
										type="submit"
										disabled={
											isSavingPassword ||
											!passwordForm.currentPassword ||
											!passwordForm.newPassword ||
											passwordForm.newPassword !==
												passwordForm.confirmNewPassword ||
											!evaluatePasswordStrength(passwordForm.newPassword, {
												username: profileForm.username,
												email: profileForm.email,
											}).valid
										}
										className={primaryClass}
									>
										{isSavingPassword && (
											<Loader2 aria-hidden className="size-4 animate-spin" />
										)}
										{isSavingPassword ? "Memperbarui…" : "Perbarui kata sandi"}
									</Button>
								</div>
							</div>
						</form>
					</section>
					<div className="mt-4">
						<ActiveSessionsPanel mode="self" />
					</div>
				</TabsContent>
			</Tabs>

			{/* Modal Konfirmasi Kata Sandi untuk Perubahan Email (T7.2) */}
			<Dialog
				open={isEmailChangeModalOpen}
				onOpenChange={setIsEmailChangeModalOpen}
			>
				<DialogContent className="max-w-md">
					<DialogHeader>
						<DialogTitle className="text-lg font-semibold text-slate-900">
							Konfirmasi perubahan email
						</DialogTitle>
						<DialogDescription className="text-sm text-slate-500">
							Email dipakai untuk kode OTP saat login. Masukkan kata sandi saat
							ini untuk melanjutkan.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-4 py-2">
						<p className="text-sm text-slate-600">
							Email baru:{" "}
							<span className="font-medium break-all text-slate-900">
								{profileForm.email.trim() || "(dikosongkan)"}
							</span>
						</p>
						<div className="space-y-1.5">
							<Label htmlFor="profile-email-verify" className={labelClass}>
								Kata sandi saat ini *
							</Label>
							<Input
								id="profile-email-verify"
								type="password"
								value={emailVerifyPassword}
								onChange={(e) => setEmailVerifyPassword(e.target.value)}
								placeholder="Kata sandi saat ini"
								className={fieldClass}
								autoFocus
								onKeyDown={(e) => {
									if (e.key === "Enter" && emailVerifyPassword) {
										executeProfileUpdate(emailVerifyPassword);
									}
								}}
							/>
						</div>
					</div>
					<DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
						<Button
							type="button"
							variant="outline"
							onClick={() => setIsEmailChangeModalOpen(false)}
							className="h-11 cursor-pointer sm:h-9"
						>
							Batal
						</Button>
						<Button
							type="button"
							disabled={!emailVerifyPassword || isSavingProfile}
							onClick={() => executeProfileUpdate(emailVerifyPassword)}
							className="h-11 cursor-pointer bg-[#0517B0] text-white hover:bg-[#0517B0]/90 sm:h-9"
						>
							{isSavingProfile && (
								<Loader2 aria-hidden className="size-4 animate-spin" />
							)}
							Verifikasi & terapkan
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
