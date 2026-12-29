"use client";

import {
	Check,
	KeyRound,
	Loader2,
	MonitorCheck,
	Plus,
	RotateCcw,
	Search,
	Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ActiveSessionsPanel } from "@/components/security/ActiveSessionsPanel";
import { PasswordStrengthChecklist } from "@/components/security/PasswordStrengthChecklist";
import { AvatarPersonFallback } from "@/components/ui/AvatarPersonFallback";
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
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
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
import { API_URL, api, authFetch, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { hasRole, useAuthStore } from "@/store";
import {
	evaluatePasswordStrength,
	filterAlphaNumeric,
	filterPhone,
	isValidEmail,
	preventNonPhoneKey,
} from "@/utils/form-validators";

type UserData = {
	id: number;
	username: string;
	fullName: string;
	role: string;
	roles?: string[];
	email: string | null;
	phone: string | null;
	profilePhotoUrl: string | null;
	activeSessionCount?: number;
	mustChangePassword?: boolean;
	passwordChangedAt?: string | Date | null;
	createdAt: string | Date;
	nim?: string | null; // hanya akun mahasiswa
};

/** Akun mahasiswa: hanya username, email, WA, dan password yang boleh diubah. */
const STUDENT_ROLE = "mahasiswa";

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

export default function UsersManagementPage() {
	const { user, hasHydrated } = useAuthStore();
	const [users, setUsers] = useState<UserData[]>([]);
	const [loading, setLoading] = useState(true);
	const [searchQuery, setSearchQuery] = useState("");
	const [selectedRole, setSelectedRole] = useState("all");
	const [view, setView] = useState<"staf" | "mahasiswa">("staf");

	// Dialog States
	const [isAddOpen, setIsAddOpen] = useState(false);
	const [isEditOpen, setIsEditOpen] = useState(false);
	const [editingUser, setEditingUser] = useState<UserData | null>(null);

	// Alert Dialog
	const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
	const [userToDelete, setUserToDelete] = useState<number | null>(null);
	const [sessionModalUser, setSessionModalUser] = useState<UserData | null>(
		null,
	);
	const [resetPwdUser, setResetPwdUser] = useState<UserData | null>(null);
	const [resetPwdForm, setResetPwdForm] = useState({
		newPassword: "",
		confirmNewPassword: "",
		mustChangePassword: true,
	});
	const [isResettingPwd, setIsResettingPwd] = useState(false);

	// Form States
	const [formData, setFormData] = useState({
		fullName: "",
		username: "",
		email: "",
		phone: "",
		role: "",
		roles: [] as string[],
		password: "",
		confirmPassword: "",
		profilePhotoUrl: "",
		mustChangePassword: false,
	});
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [uploadingPhoto, setUploadingPhoto] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const fetchUsers = async () => {
		try {
			setLoading(true);
			const { data, error } = await api["manage-users"].get();
			if (error) {
				const errMsg =
					(error as any)?.value?.message ||
					(error as any)?.message ||
					"Gagal mengambil data pengguna";
				console.error("Gagal mengambil data pengguna:", errMsg, error);
				toast.error(errMsg);
				return;
			}
			if (data?.success && "data" in data && data.data) {
				setUsers(data.data as unknown as UserData[]);
			}
		} catch (err: any) {
			console.error("Gagal mengambil data pengguna:", err);
			toast.error(err?.message || "Gagal mengambil data pengguna");
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		if (hasHydrated) {
			fetchUsers();
		}
	}, [hasHydrated]);

	const filteredUsers = users.filter((u) => {
		const isStudent = u.role === STUDENT_ROLE;
		if (isStudent !== (view === "mahasiswa")) return false;
		const q = searchQuery.toLowerCase();
		const matchesSearch =
			u.fullName.toLowerCase().includes(q) ||
			u.username.toLowerCase().includes(q) ||
			(u.nim ?? "").toLowerCase().includes(q);
		const uRoles = u.roles && u.roles.length > 0 ? u.roles : [u.role];
		const matchesRole =
			isStudent || selectedRole === "all" || uRoles.includes(selectedRole);
		return matchesSearch && matchesRole;
	});
	const studentCount = users.filter((u) => u.role === STUDENT_ROLE).length;
	const isStudentEdit = isEditOpen && editingUser?.role === STUDENT_ROLE;

	const isSuperadmin = hasRole(user, "superadmin");
	const isAkademik = hasRole(user, "akademik");

	// Helper to determine allowed roles for current user
	const getAllowedRoles = () => {
		if (isSuperadmin) {
			return Object.keys(ROLE_LABELS);
		} else if (isAkademik) {
			return ["pa", "dosen"];
		}
		return [];
	};

	const allowedRoles = getAllowedRoles();

	const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (!file) return;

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
				setFormData((prev) => ({ ...prev, profilePhotoUrl: json.url }));
				toast.success("Foto berhasil diunggah");
			}
		} catch (err) {
			console.error(err);
			toast.error("Gagal mengunggah foto profil");
		} finally {
			setUploadingPhoto(false);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	};

	const toggleRole = (r: string) => {
		if (r === "superadmin") {
			// Superadmin is exclusive
			setFormData((prev) => ({
				...prev,
				role: "superadmin",
				roles: ["superadmin"],
			}));
			return;
		}

		setFormData((prev) => {
			const currentRoles = prev.roles.filter((role) => role !== "superadmin");
			const exists = currentRoles.includes(r);
			const newRoles = exists
				? currentRoles.filter((role) => role !== r)
				: [...currentRoles, r];
			const newPrimaryRole = newRoles.includes(prev.role)
				? prev.role
				: newRoles[0] || "";
			return {
				...prev,
				role: newPrimaryRole,
				roles: newRoles,
			};
		});
	};

	const handleAddSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		const effectiveRoles =
			formData.roles.length > 0
				? formData.roles
				: formData.role
					? [formData.role]
					: [];

		if (effectiveRoles.length === 0) {
			toast.error("Pilih minimal satu peran / role");
			return;
		}

		if (formData.username.length < 3) {
			toast.error("Username minimal 3 karakter");
			return;
		}

		if (formData.email && !isValidEmail(formData.email)) {
			toast.error("Format email tidak valid (contoh: user@example.com)");
			return;
		}

		if (formData.phone && formData.phone.length < 8) {
			toast.error("Nomor WhatsApp minimal 8 digit");
			return;
		}

		const pwdCheck = evaluatePasswordStrength(formData.password, {
			username: formData.username,
			email: formData.email,
		});
		if (!pwdCheck.valid) {
			toast.error(
				pwdCheck.errorMessage || "Kata sandi belum memenuhi standar keamanan",
			);
			return;
		}

		if (formData.password !== formData.confirmPassword) {
			toast.error("Password tidak cocok");
			return;
		}

		const primaryRole = formData.role || effectiveRoles[0];

		try {
			setIsSubmitting(true);
			const { error } = await api["manage-users"].post({
				username: formData.username,
				password: formData.password,
				fullName: formData.fullName,
				role: primaryRole,
				roles: effectiveRoles,
				email: formData.email || undefined,
				phone: formData.phone || undefined,
				profilePhotoUrl: formData.profilePhotoUrl || undefined,
				mustChangePassword: formData.mustChangePassword,
			} as any);

			if (error) {
				const errMsg =
					(error.value as any)?.message || "Gagal menambahkan pengguna";
				throw new Error(errMsg);
			}

			toast.success("Pengguna berhasil ditambahkan");
			setIsAddOpen(false);
			resetForm();
			fetchUsers();
		} catch (err: any) {
			toast.error(err.message);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleEditSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!editingUser) return;
		const effectiveRoles =
			formData.roles.length > 0
				? formData.roles
				: formData.role
					? [formData.role]
					: [];

		if (effectiveRoles.length === 0) {
			toast.error("Pilih minimal satu peran / role");
			return;
		}

		if (formData.username.length < 3) {
			toast.error("Username minimal 3 karakter");
			return;
		}

		if (formData.email && !isValidEmail(formData.email)) {
			toast.error("Format email tidak valid (contoh: user@example.com)");
			return;
		}

		if (formData.phone && formData.phone.length < 8) {
			toast.error("Nomor WhatsApp minimal 8 digit");
			return;
		}

		if (formData.password) {
			const pwdCheck = evaluatePasswordStrength(formData.password, {
				username: formData.username,
				email: formData.email,
			});
			if (!pwdCheck.valid) {
				toast.error(
					pwdCheck.errorMessage || "Kata sandi belum memenuhi standar keamanan",
				);
				return;
			}
			if (formData.password !== formData.confirmPassword) {
				toast.error("Password tidak cocok");
				return;
			}
		}

		const primaryRole = formData.role || effectiveRoles[0];

		try {
			setIsSubmitting(true);

			// Only send fields that are present
			const payload: any = {
				fullName: formData.fullName,
				username: formData.username,
				role: primaryRole,
				roles: effectiveRoles,
				email: formData.email || undefined,
				phone: formData.phone || undefined,
				profilePhotoUrl: formData.profilePhotoUrl || undefined,
				mustChangePassword: formData.mustChangePassword,
			};

			if (formData.password) {
				payload.password = formData.password;
			}

			const { error } =
				await api["manage-users"][editingUser.id.toString()].patch(payload);

			if (error) {
				const errMsg =
					(error.value as any)?.message || "Gagal memperbarui pengguna";
				throw new Error(errMsg);
			}

			toast.success("Data pengguna berhasil diperbarui");
			setIsEditOpen(false);
			setEditingUser(null);
			resetForm();
			fetchUsers();
		} catch (err: any) {
			toast.error(err.message);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleDelete = async () => {
		if (!userToDelete) return;

		try {
			const { error } =
				await api["manage-users"][userToDelete.toString()].delete();

			if (error) {
				const errMsg =
					(error.value as any)?.message || "Gagal menghapus pengguna";
				throw new Error(errMsg);
			}

			toast.success("Pengguna berhasil dihapus");
			setDeleteConfirmOpen(false);
			setUserToDelete(null);
			fetchUsers();
		} catch (err: any) {
			toast.error(err.message);
		}
	};

	const openEditDialog = (u: UserData) => {
		setEditingUser(u);
		const uRoles = u.roles && u.roles.length > 0 ? u.roles : [u.role];
		setFormData({
			fullName: u.fullName,
			username: u.username,
			email: u.email || "",
			phone: u.phone || "",
			role: u.role || uRoles[0] || "",
			roles: uRoles,
			profilePhotoUrl: u.profilePhotoUrl || "",
			password: "",
			confirmPassword: "",
			mustChangePassword: Boolean(u.mustChangePassword),
		});
		setIsEditOpen(true);
	};

	const resetForm = () => {
		setFormData({
			fullName: "",
			username: "",
			email: "",
			phone: "",
			role: "",
			roles: [],
			password: "",
			confirmPassword: "",
			profilePhotoUrl: "",
			mustChangePassword: false,
		});
	};

	const handleAdminResetPassword = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!resetPwdUser) return;
		const pwdCheck = evaluatePasswordStrength(resetPwdForm.newPassword, {
			username: resetPwdUser.username,
			email: resetPwdUser.email,
		});
		if (!pwdCheck.valid) {
			toast.error(
				pwdCheck.errorMessage || "Kata sandi belum memenuhi standar keamanan",
			);
			return;
		}
		if (resetPwdForm.newPassword !== resetPwdForm.confirmNewPassword) {
			toast.error("Konfirmasi kata sandi tidak cocok");
			return;
		}
		try {
			setIsResettingPwd(true);
			const res = await authFetch(
				`/manage-users/${resetPwdUser.id}/reset-password`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						newPassword: resetPwdForm.newPassword,
						mustChangePassword: resetPwdForm.mustChangePassword,
					}),
				},
			);
			const json = (await res.json()) as any;
			if (!res.ok || !json?.success) {
				throw new Error(json?.message || "Gagal mereset kata sandi");
			}
			toast.success(json.message || "Kata sandi berhasil direset");
			setResetPwdUser(null);
			setResetPwdForm({
				newPassword: "",
				confirmNewPassword: "",
				mustChangePassword: true,
			});
			fetchUsers();
		} catch (err: any) {
			toast.error(err?.message || "Gagal mereset kata sandi");
		} finally {
			setIsResettingPwd(false);
		}
	};

	const rolesOf = (u: UserData) =>
		u.roles && u.roles.length > 0 ? u.roles : [u.role];
	const roleText = (u: UserData) =>
		rolesOf(u)
			.map((r) => ROLE_LABELS[r] || r)
			.join(", ");
	const hasFilter = searchQuery.trim() !== "" || selectedRole !== "all";
	const canDelete = (u: UserData) =>
		u.id !== user?.id && u.role !== STUDENT_ROLE;
	/** Keterangan di bawah nama; NIM tidak ditulis dua kali bila sama dengan username. */
	const subtitle = (u: UserData) => {
		if (view === "mahasiswa") {
			if (!u.nim) return `@${u.username}`;
			return u.nim === u.username
				? `NIM ${u.nim}`
				: `@${u.username} · NIM ${u.nim}`;
		}
		return `@${u.username}`;
	};
	/** Tombol Ubah/Hapus; dipakai di kolom Aksi (sm ke atas) dan di bawah nama (HP). */
	const renderActions = (u: UserData) => (
		<>
			{hasRole(user, "superadmin") && u.role !== STUDENT_ROLE && (
				<>
					<Button
						variant="outline"
						title="Kelola sesi login aktif"
						aria-label={`Kelola sesi login ${u.fullName}`}
						className="h-11 cursor-pointer gap-1.5 px-3 sm:h-8"
						onClick={() => setSessionModalUser(u)}
					>
						<MonitorCheck aria-hidden className="size-4" />
						<span>{u.activeSessionCount ?? 0}</span>
					</Button>
					<Button
						variant="outline"
						title="Reset kata sandi staf"
						aria-label={`Reset kata sandi ${u.fullName}`}
						className="h-11 cursor-pointer px-3 sm:h-8"
						onClick={() => {
							setResetPwdUser(u);
							setResetPwdForm({
								newPassword: "",
								confirmNewPassword: "",
								mustChangePassword: true,
							});
						}}
					>
						<KeyRound aria-hidden className="size-4" />
					</Button>
				</>
			)}
			<Button
				variant="outline"
				className="h-11 cursor-pointer px-4 sm:h-8"
				onClick={() => openEditDialog(u)}
			>
				Ubah
			</Button>
			{canDelete(u) && (
				<Button
					variant="outline"
					className="h-11 cursor-pointer px-4 text-rose-600 hover:text-rose-700 sm:h-8"
					onClick={() => {
						setUserToDelete(u.id);
						setDeleteConfirmOpen(true);
					}}
				>
					Hapus
				</Button>
			)}
		</>
	);
	const inputClass = "h-11 sm:h-9";

	return (
		<div className="space-y-6 pb-12">
			<header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
				<div className="min-w-0">
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
						Pengelolaan Pengguna
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Kelola akun staf dan hak aksesnya.
					</p>
				</div>
				<Button
					onClick={() => {
						resetForm();
						setIsAddOpen(true);
					}}
					className="h-11 w-full cursor-pointer bg-[#0517B0] px-4 text-white hover:bg-[#0517B0]/90 sm:h-9 sm:w-auto"
				>
					<Plus aria-hidden className="size-4" />
					Tambah pengguna
				</Button>
			</header>

			<section
				aria-label="Daftar pengguna"
				className="overflow-hidden rounded-xl border border-slate-200 bg-white"
			>
				<div className="flex flex-col gap-2 border-b border-slate-100 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:p-6">
					{studentCount > 0 && (
						<fieldset className="m-0 flex min-w-0 gap-1 rounded-lg border-0 bg-slate-100 p-1">
							<legend className="sr-only">Jenis akun</legend>
							{(
								[
									["staf", "Staf"],
									["mahasiswa", "Mahasiswa"],
								] as const
							).map(([key, label]) => (
								<button
									key={key}
									type="button"
									aria-pressed={view === key}
									onClick={() => setView(key)}
									className={cn(
										"min-h-11 flex-1 cursor-pointer rounded-md px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 sm:min-h-8 sm:flex-none",
										view === key
											? "bg-white text-slate-900 shadow-xs"
											: "text-slate-600 hover:text-slate-900",
									)}
								>
									{label}
								</button>
							))}
						</fieldset>
					)}
					<div className="relative w-full sm:w-72">
						<Search
							aria-hidden
							className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
						/>
						<Input
							aria-label={
								view === "mahasiswa"
									? "Cari nama, username, atau NIM"
									: "Cari nama atau username"
							}
							placeholder={
								view === "mahasiswa"
									? "Cari nama, username, atau NIM"
									: "Cari nama atau username"
							}
							className={cn(inputClass, "pl-9 text-sm")}
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
						/>
					</div>
					{view === "staf" && (
						<Select
							value={selectedRole}
							onValueChange={(val) => setSelectedRole(val || "all")}
						>
							<SelectTrigger
								aria-label="Filter peran"
								className={cn(
									inputClass,
									"w-full text-sm sm:w-auto sm:min-w-44",
								)}
							>
								<SelectValue placeholder="Semua peran">
									{selectedRole === "all"
										? "Semua peran"
										: ROLE_LABELS[selectedRole] || selectedRole}
								</SelectValue>
							</SelectTrigger>
							<SelectContent className="w-auto min-w-(--anchor-width)">
								<SelectItem value="all">Semua peran</SelectItem>
								{allowedRoles.map((r) => (
									<SelectItem key={r} value={r}>
										{ROLE_LABELS[r]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					)}
					{hasFilter && (
						<Button
							variant="outline"
							onClick={() => {
								setSearchQuery("");
								setSelectedRole("all");
							}}
							className="h-11 cursor-pointer px-4 text-sm sm:h-9"
						>
							<RotateCcw aria-hidden className="size-4" />
							Reset
						</Button>
					)}
					{!loading && (
						<p className="text-sm text-slate-500 sm:ml-auto">
							{filteredUsers.length} pengguna
						</p>
					)}
				</div>

				{loading ? (
					<p className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-500">
						<Loader2 aria-hidden className="size-4 animate-spin" />
						Memuat pengguna…
					</p>
				) : filteredUsers.length === 0 ? (
					<p className="px-4 py-12 text-center text-sm text-slate-500">
						Tidak ada pengguna yang cocok dengan pencarian.
					</p>
				) : (
					<Table>
						<TableHeader className="hidden bg-slate-50 md:table-header-group">
							<TableRow>
								<TableHead className="px-4 sm:px-6">Nama</TableHead>
								<TableHead className="hidden lg:table-cell">Kontak</TableHead>
								{view === "staf" && <TableHead>Peran</TableHead>}
								<TableHead className="w-px px-4 text-right sm:px-6">
									<span className="sr-only">Aksi</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{filteredUsers.map((u) => (
								<TableRow key={u.id}>
									<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
										<p
											className="truncate font-medium text-slate-900"
											title={u.fullName}
										>
											{u.fullName}
										</p>
										<p className="mt-0.5 truncate text-sm text-slate-500">
											{subtitle(u)}
											{view === "staf" && (
												<span className="md:hidden"> · {roleText(u)}</span>
											)}
										</p>
										<div
											className={cn(
												"mt-3 grid gap-2 sm:hidden",
												canDelete(u) ? "grid-cols-2" : "grid-cols-1",
											)}
										>
											{renderActions(u)}
										</div>
									</TableCell>
									<TableCell className="hidden py-3 whitespace-normal text-sm text-slate-600 lg:table-cell">
										{u.email || u.phone ? (
											<>
												{u.email && <p>{u.email}</p>}
												{u.phone && <p className="text-slate-500">{u.phone}</p>}
											</>
										) : (
											<span className="text-slate-400">—</span>
										)}
									</TableCell>
									{view === "staf" && (
										<TableCell className="hidden py-3 whitespace-normal text-sm text-slate-700 md:table-cell">
											{roleText(u)}
										</TableCell>
									)}
									<TableCell className="hidden w-px px-4 py-3 sm:table-cell sm:px-6">
										<div className="flex items-center justify-end gap-2">
											{renderActions(u)}
										</div>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</section>

			{/* Form Tambah/Edit Pengguna */}
			<Dialog
				open={isAddOpen || isEditOpen}
				onOpenChange={(open) => {
					if (!open) {
						setIsAddOpen(false);
						setIsEditOpen(false);
						setEditingUser(null);
						resetForm();
					}
				}}
			>
				<DialogContent className="max-h-[90vh] w-full overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle className="text-lg font-semibold text-slate-900">
							{isAddOpen
								? "Tambah pengguna"
								: isStudentEdit
									? "Ubah akun mahasiswa"
									: "Ubah pengguna"}
						</DialogTitle>
					</DialogHeader>

					<form
						onSubmit={isAddOpen ? handleAddSubmit : handleEditSubmit}
						className="mt-2 space-y-6"
					>
						<div className="flex items-center gap-4">
							<Avatar className="size-14 border border-slate-200">
								<AvatarImage src={formData.profilePhotoUrl || undefined} />
								<AvatarPersonFallback />
							</Avatar>
							<input
								type="file"
								ref={fileInputRef}
								className="hidden"
								accept="image/*"
								onChange={handlePhotoUpload}
							/>
							<Button
								type="button"
								variant="outline"
								onClick={() => fileInputRef.current?.click()}
								disabled={uploadingPhoto}
								className="h-11 cursor-pointer px-4 sm:h-9"
							>
								{uploadingPhoto ? (
									<Loader2 aria-hidden className="size-4 animate-spin" />
								) : (
									<Upload aria-hidden className="size-4" />
								)}
								Unggah foto
							</Button>
						</div>

						<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor="user-fullname">Nama lengkap *</Label>
								<Input
									id="user-fullname"
									required
									readOnly={isStudentEdit}
									aria-describedby={
										isStudentEdit ? "user-fullname-hint" : undefined
									}
									className={inputClass}
									placeholder="Cth: Dr. Budi Santoso"
									value={formData.fullName}
									onChange={(e) =>
										setFormData({ ...formData, fullName: e.target.value })
									}
								/>
								{isStudentEdit && (
									<p id="user-fullname-hint" className="text-sm text-slate-500">
										Nama mengikuti data mahasiswa.
										{editingUser?.nim && ` NIM ${editingUser.nim}.`}
									</p>
								)}
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="user-username">Username *</Label>
								<Input
									id="user-username"
									required
									className={inputClass}
									placeholder="Cth: budi123"
									value={formData.username}
									onChange={(e) =>
										setFormData({
											...formData,
											username: filterAlphaNumeric(
												e.target.value,
												30,
												true,
												"Username hanya boleh berisi huruf, angka, dan underscore",
											),
										})
									}
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="user-email">Email</Label>
								<Input
									id="user-email"
									type="email"
									className={inputClass}
									placeholder="budi@example.com"
									value={formData.email}
									onChange={(e) =>
										setFormData({ ...formData, email: e.target.value })
									}
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="user-phone">No WhatsApp</Label>
								<Input
									id="user-phone"
									placeholder="081234567890"
									className={inputClass}
									value={formData.phone}
									onKeyDown={preventNonPhoneKey}
									onChange={(e) =>
										setFormData({
											...formData,
											phone: filterPhone(e.target.value, 15),
										})
									}
								/>
							</div>

							{!isStudentEdit && (
								<fieldset className="m-0 min-w-0 space-y-3 border-0 p-0 md:col-span-2">
									<div className="flex items-baseline justify-between gap-4">
										<legend className="text-sm font-medium text-slate-900">
											Peran *
										</legend>
										<span className="text-sm text-slate-500">
											{formData.roles.length} dipilih
										</span>
									</div>
									<p className="text-sm text-slate-500">
										Pilih satu atau beberapa peran. Menu yang tampil mengikuti
										gabungan peran ini.
									</p>

									<div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
										{allowedRoles.map((r) => {
											const isChecked =
												formData.roles.includes(r) ||
												(formData.roles.length === 0 && formData.role === r);
											return (
												<button
													type="button"
													key={r}
													aria-pressed={isChecked}
													onClick={() => toggleRole(r)}
													className={cn(
														"flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-10",
														isChecked
															? "border-slate-900 text-slate-900"
															: "border-slate-200 text-slate-700 hover:bg-slate-50",
													)}
												>
													<span
														aria-hidden
														className={cn(
															"flex size-4 shrink-0 items-center justify-center rounded",
															isChecked
																? "bg-slate-900 text-white"
																: "border border-slate-300 bg-white",
														)}
													>
														{isChecked && (
															<Check className="size-3 stroke-[3]" />
														)}
													</span>
													<span className="truncate">
														{ROLE_LABELS[r] || r}
													</span>
												</button>
											);
										})}
									</div>

									{formData.roles.length > 1 && (
										<div className="flex flex-col gap-1.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
											<Label htmlFor="user-primary-role">
												Peran utama (tampilan awal)
											</Label>
											<Select
												value={formData.role || formData.roles[0] || ""}
												onValueChange={(val) =>
													setFormData({ ...formData, role: val || "" })
												}
											>
												<SelectTrigger
													id="user-primary-role"
													className={cn(
														inputClass,
														"w-full text-sm sm:w-auto sm:min-w-52",
													)}
												>
													<SelectValue placeholder="Pilih peran utama">
														{(() => {
															const v = formData.role || formData.roles[0];
															return v
																? ROLE_LABELS[v] || v
																: "Pilih peran utama";
														})()}
													</SelectValue>
												</SelectTrigger>
												<SelectContent className="w-auto min-w-(--anchor-width)">
													{formData.roles.map((r) => (
														<SelectItem key={r} value={r}>
															{ROLE_LABELS[r] || r}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
									)}
								</fieldset>
							)}

							<div className="space-y-1.5 md:col-span-2">
								<Label htmlFor="user-password">
									Password{isAddOpen && " *"}
								</Label>
								<Input
									id="user-password"
									type="password"
									className={inputClass}
									required={isAddOpen}
									placeholder="Minimal 8 karakter (A-Z, a-z, 0-9)"
									aria-describedby={
										isEditOpen ? "user-password-hint" : undefined
									}
									value={formData.password}
									onChange={(e) =>
										setFormData({ ...formData, password: e.target.value })
									}
								/>
								<PasswordStrengthChecklist
									password={formData.password}
									username={formData.username}
									email={formData.email}
								/>
								{isEditOpen && (
									<p id="user-password-hint" className="text-sm text-slate-500">
										Kosongkan jika tidak diubah.
									</p>
								)}
							</div>
							<div className="space-y-1.5 md:col-span-2">
								<Label htmlFor="user-confirm-password">
									Konfirmasi password
								</Label>
								<Input
									id="user-confirm-password"
									type="password"
									className={inputClass}
									required={isAddOpen || formData.password.length > 0}
									value={formData.confirmPassword}
									onChange={(e) =>
										setFormData({
											...formData,
											confirmPassword: e.target.value,
										})
									}
								/>
							</div>
							<div className="md:col-span-2 flex items-center gap-2.5 pt-1">
								<input
									id="mustChangePasswordUser"
									type="checkbox"
									checked={formData.mustChangePassword}
									onChange={(e) =>
										setFormData({
											...formData,
											mustChangePassword: e.target.checked,
										})
									}
									className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
								/>
								<Label
									htmlFor="mustChangePasswordUser"
									className="text-xs font-medium text-slate-700 cursor-pointer"
								>
									Wajibkan pengguna mengganti kata sandi saat login berikutnya
								</Label>
							</div>
						</div>

						<div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 sm:flex sm:justify-end">
							<Button
								type="button"
								variant="outline"
								className="h-11 cursor-pointer sm:h-9"
								onClick={() => {
									setIsAddOpen(false);
									setIsEditOpen(false);
								}}
							>
								Batal
							</Button>
							<Button
								type="submit"
								disabled={isSubmitting}
								className="h-11 cursor-pointer bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90 sm:h-9"
							>
								{isSubmitting && (
									<Loader2 aria-hidden className="size-4 animate-spin" />
								)}
								Simpan
							</Button>
						</div>
					</form>
				</DialogContent>
			</Dialog>

			{/* Modal Manajemen Sesi Staf (Superadmin) */}
			<Dialog
				open={Boolean(sessionModalUser)}
				onOpenChange={(open) => {
					if (!open) setSessionModalUser(null);
				}}
			>
				<DialogContent className="w-full sm:max-w-2xl max-h-[85vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
							<MonitorCheck className="w-5 h-5 text-[#0517B0]" />
							Kelola Sesi Login: {sessionModalUser?.fullName}
						</DialogTitle>
					</DialogHeader>
					{sessionModalUser && (
						<div className="pt-2">
							<ActiveSessionsPanel
								mode="admin"
								targetUserId={sessionModalUser.id}
								targetUserName={sessionModalUser.fullName}
								onSessionsChanged={fetchUsers}
								compact
							/>
						</div>
					)}
				</DialogContent>
			</Dialog>

			{/* Modal Reset Kata Sandi Staf (Superadmin) */}
			<Dialog
				open={Boolean(resetPwdUser)}
				onOpenChange={(open) => {
					if (!open) setResetPwdUser(null);
				}}
			>
				<DialogContent className="w-full sm:max-w-md">
					<DialogHeader>
						<DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
							<KeyRound className="w-5 h-5 text-amber-600" />
							Reset Kata Sandi: {resetPwdUser?.fullName}
						</DialogTitle>
					</DialogHeader>
					<form onSubmit={handleAdminResetPassword} className="space-y-4 pt-2">
						<div className="space-y-2">
							<Label>Kata Sandi Baru *</Label>
							<Input
								type="password"
								required
								placeholder="Minimal 8 karakter (A-Z, a-z, 0-9)"
								value={resetPwdForm.newPassword}
								onChange={(e) =>
									setResetPwdForm((prev) => ({
										...prev,
										newPassword: e.target.value,
									}))
								}
							/>
							<PasswordStrengthChecklist
								password={resetPwdForm.newPassword}
								username={resetPwdUser?.username}
								email={resetPwdUser?.email}
							/>
						</div>
						<div className="space-y-2">
							<Label>Konfirmasi Kata Sandi Baru *</Label>
							<Input
								type="password"
								required
								placeholder="Ketik ulang kata sandi baru"
								value={resetPwdForm.confirmNewPassword}
								onChange={(e) =>
									setResetPwdForm((prev) => ({
										...prev,
										confirmNewPassword: e.target.value,
									}))
								}
							/>
						</div>
						<div className="flex items-center gap-2.5">
							<input
								id="forcePwdChangeReset"
								type="checkbox"
								checked={resetPwdForm.mustChangePassword}
								onChange={(e) =>
									setResetPwdForm((prev) => ({
										...prev,
										mustChangePassword: e.target.checked,
									}))
								}
								className="h-4 w-4 rounded border-slate-300 text-indigo-600"
							/>
							<Label
								htmlFor="forcePwdChangeReset"
								className="text-xs text-slate-700 cursor-pointer"
							>
								Wajibkan staf mengganti kata sandi saat login berikutnya (semua
								sesi aktif akan langsung diputuskan)
							</Label>
						</div>
						<div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
							<Button
								type="button"
								variant="ghost"
								onClick={() => setResetPwdUser(null)}
							>
								Batal
							</Button>
							<Button
								type="submit"
								disabled={isResettingPwd}
								className="bg-amber-600 hover:bg-amber-700 text-white"
							>
								{isResettingPwd && (
									<Loader2 className="w-4 h-4 mr-2 animate-spin" />
								)}
								Reset Kata Sandi
							</Button>
						</div>
					</form>
				</DialogContent>
			</Dialog>

			{/* Dialog Hapus */}
			<AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Hapus Pengguna?</AlertDialogTitle>
						<AlertDialogDescription>
							Apakah Anda yakin ingin menghapus pengguna ini? Tindakan ini tidak
							dapat dibatalkan dan semua data terkait pengguna ini (termasuk
							riwayat yang diinput) berisiko kehilangan referensi pembuatnya.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel onClick={() => setUserToDelete(null)}>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDelete}
							className="bg-rose-600 hover:bg-rose-700"
						>
							Ya, Hapus
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
