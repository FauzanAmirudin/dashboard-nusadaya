"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MahasiswaHeader } from "@/components/mahasiswa/MahasiswaHeader";
import { MahasiswaBottomNav } from "@/components/mahasiswa/MahasiswaNav";
import { useAuthStore } from "@/store";

export default function MahasiswaLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const { user, isAuthenticated, hasHydrated } = useAuthStore();
	const router = useRouter();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
		if (!hasHydrated) return;

		if (!isAuthenticated) {
			router.push("/login");
		} else if (user?.mustChangePassword) {
			router.replace("/ganti-sandi");
		} else if (user?.role !== "mahasiswa") {
			router.push("/dashboard");
		}
	}, [user, router, hasHydrated, isAuthenticated]);

	if (
		!mounted ||
		!hasHydrated ||
		!isAuthenticated ||
		user?.mustChangePassword ||
		user?.role !== "mahasiswa"
	) {
		return (
			<div className="h-screen bg-[#F8FAFF] flex items-center justify-center">
				Memuat portal...
			</div>
		);
	}

	return (
		<div className="min-h-screen bg-[#F8FAFF]">
			<MahasiswaHeader />
			<main
				data-portal-mhs
				className="mx-auto w-full max-w-5xl px-4 pt-6 pb-32 sm:px-6 sm:py-8 print:p-0"
			>
				{children}
			</main>
			<MahasiswaBottomNav />
		</div>
	);
}
