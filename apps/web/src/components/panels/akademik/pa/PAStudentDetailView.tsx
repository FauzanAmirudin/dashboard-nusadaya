"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { TabHafalan } from "@/components/panels/akademik/pa/tabs/TabHafalan";
import { TabKehadiran } from "@/components/panels/akademik/pa/tabs/TabKehadiran";
import { TabKonseling } from "@/components/panels/akademik/pa/tabs/TabKonseling";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Props {
	paId: number;
	studentId: number;
}

type ActiveTab = "kehadiran" | "konseling" | "hafalan";

const TABS: { id: ActiveTab; label: string }[] = [
	{ id: "kehadiran", label: "Kehadiran" },
	{ id: "konseling", label: "Konseling" },
	{ id: "hafalan", label: "Hafalan" },
];

// ── Component ─────────────────────────────────────────────────────────────────

export function PAStudentDetailView({ paId, studentId }: Props) {
	const searchParams = useSearchParams();
	const { user } = useAuthStore();
	const [activeTab, setActiveTab] = useState<ActiveTab>("kehadiran");

	const studentName = searchParams.get("name") ?? "Mahasiswa";
	const studentNim = searchParams.get("nim") ?? "";
	const studentProgram = searchParams.get("program") ?? "-";
	const studentCohort = searchParams.get("cohort") ?? "-";

	const canEdit =
		user?.role === "akademik" ||
		user?.role === "superadmin" ||
		user?.role === "pa";

	const meta = [
		studentNim || "NIM belum ada",
		studentProgram !== "-" ? studentProgram : null,
		studentCohort !== "-" ? `Angkatan ${studentCohort}` : null,
	].filter(Boolean);

	return (
		<div className="space-y-6 pb-12">
			<header className="space-y-3">
				<Link
					href={`/dashboard/akademik/pa/${paId}`}
					className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 sm:min-h-8"
				>
					<ArrowLeft className="h-4 w-4" aria-hidden="true" />
					Daftar mahasiswa bimbingan
				</Link>
				<div className="min-w-0">
					<h1 className="text-xl font-bold break-words text-slate-900 sm:text-2xl">
						{studentName}
					</h1>
					<p className="mt-1 text-sm text-slate-500">{meta.join(" · ")}</p>
				</div>
			</header>

			<div className="overflow-x-auto border-b border-slate-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
				<fieldset className="m-0 flex w-max min-w-0 gap-6 border-0 p-0">
					<legend className="sr-only">Bagian monitoring</legend>
					{TABS.map((tab) => {
						const isActive = activeTab === tab.id;
						return (
							<button
								key={tab.id}
								type="button"
								aria-pressed={isActive}
								onClick={() => setActiveTab(tab.id)}
								className={cn(
									"-mb-px h-11 border-b-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40",
									isActive
										? "border-slate-900 text-slate-900"
										: "border-transparent text-slate-500 hover:text-slate-900",
								)}
							>
								{tab.label}
							</button>
						);
					})}
				</fieldset>
			</div>

			{/* Tab Content Container */}
			<div>
				{activeTab === "kehadiran" && <TabKehadiran studentId={studentId} />}
				{activeTab === "konseling" && (
					<TabKonseling studentId={studentId} canEdit={canEdit} />
				)}
				{activeTab === "hafalan" && (
					<TabHafalan studentId={studentId} canEdit={canEdit} />
				)}
			</div>
		</div>
	);
}
