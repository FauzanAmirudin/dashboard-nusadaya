"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PasswordStrengthChecklist } from "@/components/security/PasswordStrengthChecklist";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { evaluatePasswordStrength } from "@/utils/form-validators";

const inputClass =
	"h-12 bg-white border-slate-200 text-base sm:text-sm text-slate-900 focus-visible:ring-[#0517B0]/30 focus-visible:border-[#0517B0]";

/**
 * AKD-017 · Wajib ganti kata sandi awal saat pertama kali masuk.
 * Semua menu lain terkunci (layar & server) sampai sandi diganti.
 */
export default function GantiSandiPage() {
	const router = useRouter();
	const { user, isAuthenticated, hasHydrated, logout } = useAuthStore();

	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmNewPassword, setConfirmNewPassword] = useState("");
	const [error, setError] = useState("");
	const [isSaving, setIsSaving] = useState(false);

	useEffect(() => {
		if (hasHydrated && !isAuthenticated) router.replace("/login");
	}, [hasHydrated, isAuthenticated, router]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setError("");

		// Aturan sama dengan server (validatePasswordStrength)
		const strength = evaluatePasswordStrength(newPassword, {
			username: user?.username,
			email: user?.email,
		});
		if (!strength.valid) {
			setError(
				strength.errorMessage ||
					"Kata sandi baru belum memenuhi standar keamanan.",
			);
			return;
		}
		if (newPassword === currentPassword) {
			setError("Kata sandi baru harus berbeda dari kata sandi awal.");
			return;
		}
		if (newPassword !== confirmNewPassword) {
			setError("Konfirmasi kata sandi baru tidak sama.");
			return;
		}

		setIsSaving(true);
		try {
			const { data, error: apiError } = await api.auth["change-password"].post({
				currentPassword,
				newPassword,
				confirmNewPassword,
			});
			const payload = (data ?? apiError?.value) as
				| { success?: boolean; message?: string }
				| undefined;
			if (apiError || !payload?.success) {
				setError(payload?.message || "Kata sandi belum berhasil diganti.");
				return;
			}
			// Server mencabut semua sesi setelah sandi diganti, jadi masuk ulang.
			logout();
			router.replace("/login?reason=password_changed");
		} catch {
			setError("Terjadi kesalahan. Silakan coba lagi.");
		} finally {
			setIsSaving(false);
		}
	};

	if (!hasHydrated || !isAuthenticated) {
		return (
			<div className="min-h-dvh bg-[#F8FAFF] flex items-center justify-center text-sm text-slate-500">
				Memuat...
			</div>
		);
	}

	return (
		<main className="min-h-dvh flex items-center justify-center bg-[#F8FAFF] px-4 py-10 sm:px-6">
			<div className="w-full max-w-sm sm:max-w-md rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
				<header className="mb-6 flex flex-col items-center text-center">
					<Image
						src="/icon.svg"
						alt="Logo OneData Nusadaya"
						width={56}
						height={56}
						className="mb-3 object-contain"
						priority
					/>
					<h1 className="text-xl sm:text-2xl font-bold text-slate-900">
						Ganti kata sandi
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						{user?.fullName ? `Halo, ${user.fullName}. ` : ""}Demi keamanan,
						ganti kata sandi awal sebelum memakai OneData.
					</p>
				</header>

				{error && (
					<Alert
						variant="destructive"
						role="alert"
						className="mb-5 border-rose-200 bg-rose-50 text-rose-800"
					>
						<AlertDescription className="text-sm">{error}</AlertDescription>
					</Alert>
				)}

				<form onSubmit={handleSubmit} className="space-y-5">
					<div className="space-y-2">
						<Label
							htmlFor="currentPassword"
							className="text-sm font-medium text-slate-700"
						>
							Kata sandi awal
						</Label>
						<Input
							id="currentPassword"
							name="currentPassword"
							type="password"
							value={currentPassword}
							onChange={(e) => setCurrentPassword(e.target.value)}
							required
							autoComplete="current-password"
							className={inputClass}
						/>
						<p className="text-xs text-slate-500">
							Untuk mahasiswa: tanggal lahir (DDMMYYYY), contoh 30012007.
						</p>
					</div>

					<div className="space-y-2">
						<Label
							htmlFor="newPassword"
							className="text-sm font-medium text-slate-700"
						>
							Kata sandi baru
						</Label>
						<Input
							id="newPassword"
							name="newPassword"
							type="password"
							value={newPassword}
							onChange={(e) => setNewPassword(e.target.value)}
							required
							minLength={8}
							autoComplete="new-password"
							className={inputClass}
						/>
						<PasswordStrengthChecklist
							password={newPassword}
							username={user?.username}
							email={user?.email}
						/>
					</div>

					<div className="space-y-2">
						<Label
							htmlFor="confirmNewPassword"
							className="text-sm font-medium text-slate-700"
						>
							Ulangi kata sandi baru
						</Label>
						<Input
							id="confirmNewPassword"
							name="confirmNewPassword"
							type="password"
							value={confirmNewPassword}
							onChange={(e) => setConfirmNewPassword(e.target.value)}
							required
							autoComplete="new-password"
							className={inputClass}
						/>
					</div>

					<Button
						type="submit"
						disabled={isSaving}
						className="w-full h-12 bg-[#0517B0] hover:bg-[#0517B0]/90 text-white font-semibold"
					>
						{isSaving ? "Menyimpan..." : "Simpan kata sandi baru"}
					</Button>
				</form>
			</div>
		</main>
	);
}
