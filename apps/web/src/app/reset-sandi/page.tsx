"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PasswordStrengthChecklist } from "@/components/security/PasswordStrengthChecklist";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";
import { evaluatePasswordStrength } from "@/utils/form-validators";

const inputClass =
	"h-12 bg-white border-slate-200 text-base sm:text-sm text-slate-900 focus-visible:ring-[#0517B0]/30 focus-visible:border-[#0517B0]";

/** Buat kata sandi baru dari tautan email (token sekali pakai, 30 menit). */
function ResetSandiContent() {
	const router = useRouter();
	const searchParams = useSearchParams();
	const token = searchParams.get("token") ?? "";
	const { logout } = useAuthStore();

	const [newPassword, setNewPassword] = useState("");
	const [confirmNewPassword, setConfirmNewPassword] = useState("");
	const [error, setError] = useState("");
	const [isSaving, setIsSaving] = useState(false);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setError("");
		const strength = evaluatePasswordStrength(newPassword);
		if (!strength.valid) {
			setError(
				strength.errorMessage ?? "Kata sandi baru belum memenuhi syarat.",
			);
			return;
		}
		if (newPassword !== confirmNewPassword) {
			setError("Konfirmasi kata sandi baru tidak sama.");
			return;
		}
		setIsSaving(true);
		try {
			const { data, error: apiError } = await api.auth["reset-password"].post({
				token,
				newPassword,
			});
			const payload = (data ?? apiError?.value) as
				| { success?: boolean; message?: string }
				| undefined;
			if (apiError || !payload?.success) {
				setError(
					payload?.message ||
						"Tautan tidak berlaku atau sudah kedaluwarsa. Minta tautan baru.",
				);
				return;
			}
			// Semua sesi akun dicabut server; bersihkan sesi lokal lalu masuk ulang.
			logout();
			router.replace("/login?reason=password_reset");
		} catch {
			setError("Terjadi kesalahan. Silakan coba lagi.");
		} finally {
			setIsSaving(false);
		}
	};

	const invalidLink = token.length !== 64;

	return (
		<main className="flex min-h-dvh items-center justify-center bg-[#F8FAFF] px-4 py-10 sm:px-6">
			<div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 sm:max-w-md sm:p-8">
				<header className="mb-6 flex flex-col items-center text-center">
					<Image
						src="/icon.svg"
						alt="Logo OneData Nusadaya"
						width={56}
						height={56}
						className="mb-3 object-contain"
						priority
					/>
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
						Buat kata sandi baru
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Setelah disimpan, Anda perlu masuk lagi di semua perangkat.
					</p>
				</header>

				{invalidLink ? (
					<div className="space-y-5">
						<p role="alert" className="text-sm text-slate-700">
							Tautan tidak lengkap atau tidak berlaku.
						</p>
						<Link
							href="/lupa-sandi"
							className={cn(
								buttonVariants({ variant: "default" }),
								"h-12 w-full cursor-pointer bg-[#0517B0] font-semibold text-white hover:bg-[#0517B0]/90",
							)}
						>
							Minta tautan baru
						</Link>
					</div>
				) : (
					<>
						{error && (
							<Alert
								variant="destructive"
								role="alert"
								className="mb-5 border-rose-200 bg-rose-50 text-rose-800"
							>
								<AlertDescription className="text-sm">
									{error}{" "}
									<Link
										href="/lupa-sandi"
										className="font-medium underline underline-offset-4"
									>
										Minta tautan baru
									</Link>
								</AlertDescription>
							</Alert>
						)}
						<form onSubmit={handleSubmit} className="space-y-5">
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
								<PasswordStrengthChecklist password={newPassword} />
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
								className="h-12 w-full cursor-pointer bg-[#0517B0] font-semibold text-white hover:bg-[#0517B0]/90"
							>
								{isSaving ? "Menyimpan..." : "Simpan kata sandi baru"}
							</Button>
						</form>
					</>
				)}
			</div>
		</main>
	);
}

export default function ResetSandiPage() {
	return (
		<Suspense fallback={null}>
			<ResetSandiContent />
		</Suspense>
	);
}
