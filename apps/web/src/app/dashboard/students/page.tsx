"use client";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { StudentsTableSkeleton } from "@/components/ui/StudentsTableSkeleton";
import { useStudentsList } from "@/hooks/useStudentsList";
import { useAuthStore } from "@/store";

import { DivisionStudentsView } from "./_components/DivisionStudentsView";
import { SuperadminStudentsView } from "./_components/SuperadminStudentsView";
import type { StudentData } from "./_components/shared";

export default function StudentsPage() {
	const router = useRouter();
	const { isAuthenticated, hasHydrated, user } = useAuthStore();

	const {
		data: studentsResult,
		isLoading,
		isError,
		refetch,
	} = useStudentsList({
		all: true,
	});

	const data = (studentsResult?.data || []) as unknown as StudentData[];

	useEffect(() => {
		if (!hasHydrated) return;
		if (!isAuthenticated) {
			router.push("/login");
		}
	}, [isAuthenticated, hasHydrated, router]);

	// Wait for auth hydration AND data loading before rendering
	if (!hasHydrated || isLoading) {
		return (
			<div className="space-y-6">
				<div className="space-y-1">
					<div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
					<div className="h-4 w-96 bg-slate-100 rounded animate-pulse" />
				</div>
				<StudentsTableSkeleton rows={8} />
			</div>
		);
	}

	if (isError) {
		return (
			<div className="flex flex-col items-center justify-center min-h-[350px] text-center p-6 bg-white rounded-xl border border-slate-200 shadow-xs max-w-md mx-auto my-12">
				<div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
					<ShieldAlert className="w-6 h-6" />
				</div>
				<h3 className="text-base font-bold text-slate-800 mb-1">
					Gagal Memuat Data Mahasiswa
				</h3>
				<p className="text-xs text-slate-500 mb-4">
					Tidak dapat terhubung ke server backend atau sesi login kedaluwarsa.
				</p>
				<Button
					onClick={() => refetch()}
					className="bg-[#0517B0] hover:bg-blue-800 text-white font-bold text-xs h-9 px-4 gap-1.5"
				>
					<RefreshCw className="w-3.5 h-3.5" />
					Coba Lagi
				</Button>
			</div>
		);
	}

	const role = user?.role || "superadmin";

	if (role === "superadmin" || role === "director" || role === "direktur") {
		return <SuperadminStudentsView data={data} user={user} />;
	}

	// Division-specific view for PMB, CRM, Akademik, Finance, Magang, PA, Evaluasi, Dosen
	return <DivisionStudentsView data={data} user={user} role={role} />;
}
