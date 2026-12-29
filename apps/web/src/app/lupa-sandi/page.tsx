"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/eden";
import { cn } from "@/lib/utils";

const inputClass =
	"h-12 bg-white border-slate-200 text-base sm:text-sm text-slate-900 focus-visible:ring-[#0517B0]/30 focus-visible:border-[#0517B0]";

/** Lupa kata sandi: kirim tautan reset ke email akun. */
function LupaSandiContent() {
	const searchParams = useSearchParams();
	const [identifier, setIdentifier] = useState(searchParams.get("akun") ?? "");
	const [sentMessage, setSentMessage] = useState("");
	const [error, setError] = useState("");
	const [isSending, setIsSending] = useState(false);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setError("");
		if (!identifier.trim()) {
			setError("Isi username atau email akun Anda.");
			return;
		}
		setIsSending(true);
		try {
			const { data, error: apiError } = await api.auth["forgot-password"].post({
				identifier: identifier.trim(),
			});
			const payload = (data ?? apiError?.value) as
				| { success?: boolean; message?: string }
				| undefined;
			if (apiError || !payload?.success) {
				setError(payload?.message || "Permintaan belum berhasil dikirim.");
				return;
			}
			setSentMessage(payload.message || "Tautan sudah dikirim ke email Anda.");
		} catch {
			setError("Terjadi kesalahan. Silakan coba lagi.");
		} finally {
			setIsSending(false);
		}
	};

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
						Lupa kata sandi
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Kami kirim tautan untuk membuat kata sandi baru ke email akun Anda.
					</p>
				</header>

				{sentMessage ? (
					<div className="space-y-5">
						<p role="status" className="text-sm text-slate-700">
							{sentMessage}
						</p>
						<p className="text-sm text-slate-500">
							Tautan berlaku 30 menit. Mahasiswa: hubungi Bagian Akademik.
						</p>
						<Link
							href="/login"
							className={cn(
								buttonVariants({ variant: "outline" }),
								"h-12 w-full cursor-pointer",
							)}
						>
							Kembali ke halaman masuk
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
								<AlertDescription className="text-sm">{error}</AlertDescription>
							</Alert>
						)}
						<form onSubmit={handleSubmit} className="space-y-5">
							<div className="space-y-2">
								<Label
									htmlFor="identifier"
									className="text-sm font-medium text-slate-700"
								>
									Username atau email
								</Label>
								<Input
									id="identifier"
									name="identifier"
									value={identifier}
									onChange={(e) => setIdentifier(e.target.value)}
									required
									autoComplete="username"
									aria-describedby="identifier-hint"
									className={inputClass}
								/>
								<p id="identifier-hint" className="text-xs text-slate-500">
									Mahasiswa: hubungi Bagian Akademik untuk reset kata sandi.
								</p>
							</div>
							<Button
								type="submit"
								disabled={isSending}
								className="h-12 w-full cursor-pointer bg-[#0517B0] font-semibold text-white hover:bg-[#0517B0]/90"
							>
								{isSending ? "Mengirim..." : "Kirim tautan"}
							</Button>
							<p className="text-center text-sm">
								<Link
									href="/login"
									className="inline-flex min-h-11 items-center font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-700"
								>
									Kembali ke halaman masuk
								</Link>
							</p>
						</form>
					</>
				)}
			</div>
		</main>
	);
}

export default function LupaSandiPage() {
	return (
		<Suspense fallback={null}>
			<LupaSandiContent />
		</Suspense>
	);
}
