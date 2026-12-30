"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { useRealtime } from "@/hooks/useRealtime";
import { useStudentDetail } from "@/hooks/useStudentsList";
import { api } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";
import { formatDeviceDateTime } from "@/utils/format";
import {
	calculateFinanceChecklist,
	type FinanceCheckKey,
} from "@/utils/panel-logic";
import { FinanceAccSummary } from "./finance/FinanceAccSummary";
import { TabFeeSharing } from "./finance/TabFeeSharing";
import { TabKeuangan } from "./finance/TabKeuangan";

interface FinancePanelProps {
	studentId: number;
	onUpdate: () => void;
}

export function FinancePanel({ studentId, onUpdate }: FinancePanelProps) {
	const queryClient = useQueryClient();
	const { user } = useAuthStore();
	const { data: studentDetail } = useStudentDetail(studentId);
	const isFinanceAdmin = hasRole(user, "finance", "superadmin");
	const canEdit = isFinanceAdmin;

	const [finState, setFinState] = useState<any>(null);
	const [pmbState, setPmbState] = useState<any>(null);
	const [customFields, setCustomFields] = useState<any[]>([]);
	const [student, setStudent] = useState<any>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [isAccSaving, setIsAccSaving] = useState(false);
	const fetchData = async (silent = false) => {
		try {
			if (!silent && !finState) {
				setIsLoading(true);
			}
			const { data, error } =
				await api.finance.student[studentId.toString()].get();
			if (!error && data?.success) {
				setFinState(data?.data?.finance);
				setStudent(data?.data?.student);
				setPmbState({
					rumahJuang: data?.data?.rumahJuangAktif,
					pmbDp: (data?.data as any)?.pmbDp,
					totalDp:
						(data?.data as any)?.pmbDp ??
						(data?.data as any)?.paymentPlan?.totalDp,
					pendaftaranDp:
						(data?.data as any)?.pmbDp ??
						(data?.data as any)?.paymentPlan?.pendaftaranDp,
					paymentPlan: (data?.data as any)?.paymentPlan,
				});
				setCustomFields(data?.data?.customFields || []);
			}
		} catch (err) {
			console.error("Failed to fetch finance data", err);
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchData();
	}, [studentId]);

	// Perubahan biaya & DP dari PMB langsung tampil
	useRealtime(() => fetchData(true), {
		studentId,
		topics: ["pmb", "finance", "student"],
	});

	const refreshData = () => {
		fetchData(true);
	};

	const {
		completedCount,
		totalChecks,
		isFinanceReady,
		items: financeChecklistItems,
	} = calculateFinanceChecklist(finState);

	// Tandai pos tagihan yang tidak berlaku bagi mahasiswa ini (dilewati saat ACC)
	const [naSavingKey, setNaSavingKey] = useState<string | null>(null);
	const [showChecklist, setShowChecklist] = useState(false);
	const isAcc = Boolean(finState?.isAcc);
	const handleToggleNotApplicable = async (
		key: FinanceCheckKey,
		notApplicable: boolean,
	) => {
		if (notApplicable) {
			const note = window.prompt(
				"Alasan pos ini tidak berlaku bagi mahasiswa ini:",
				"",
			);
			if (note === null) return;
			if (!note.trim()) {
				toast.error("Alasan wajib diisi");
				return;
			}
			setNaSavingKey(key);
			const { error } = await api.students[studentId.toString()].finance[
				"tidak-berlaku"
			].put({ key, notApplicable: true, note: note.trim() });
			setNaSavingKey(null);
			if (error) {
				toast.error("Gagal menandai pos tidak berlaku");
				return;
			}
			toast.success("Pos ditandai tidak berlaku");
		} else {
			setNaSavingKey(key);
			const { error } = await api.students[studentId.toString()].finance[
				"tidak-berlaku"
			].put({ key, notApplicable: false });
			setNaSavingKey(null);
			if (error) {
				toast.error("Gagal membatalkan penandaan");
				return;
			}
			toast.success("Pos kembali dihitung sebagai tagihan");
		}
		refreshData();
	};

	const handleAcc = async () => {
		setIsAccSaving(true);
		try {
			const res = await api.students[studentId.toString()].finance.acc.post();
			if (res.data?.success) {
				toast.success("Panel Keuangan berhasil disetujui (ACC)!");
				fetchData();
				onUpdate();
				queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
				queryClient.invalidateQueries({ queryKey: ["students-list"] });
				queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
			} else {
				toast.error(
					(res.data as any)?.message || "Gagal memberikan ACC Keuangan",
				);
			}
		} catch (err) {
			toast.error("Terjadi kesalahan sistem saat memberikan ACC Keuangan");
		} finally {
			setIsAccSaving(false);
		}
	};

	const handleCancelAcc = async () => {
		setIsAccSaving(true);
		try {
			const res = await api.students[studentId.toString()].finance.acc.delete();
			if (res.data?.success) {
				toast.success("Status ACC Keuangan berhasil dibatalkan");
				fetchData();
				onUpdate();
				queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
				queryClient.invalidateQueries({ queryKey: ["students-list"] });
				queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
			} else {
				toast.error(
					(res.data as any)?.message || "Gagal membatalkan ACC Keuangan",
				);
			}
		} catch (err) {
			toast.error("Terjadi kesalahan sistem saat membatalkan ACC Keuangan");
		} finally {
			setIsAccSaving(false);
		}
	};

	const accButton = (extraClass = "") => (
		<Button
			onClick={handleAcc}
			disabled={!isFinanceReady || isAccSaving}
			title={
				!isFinanceReady
					? "Semua tagihan yang berlaku harus lunas sebelum ACC"
					: undefined
			}
			className={`h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold ${extraClass}`}
		>
			{isAccSaving ? "Memproses..." : "Beri ACC Keuangan"}
		</Button>
	);

	if (isLoading) {
		return (
			<div className="flex justify-center p-10">
				<Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
			</div>
		);
	}

	return (
		<TooltipProvider>
			<div className="space-y-6">
				<FinanceAccSummary
					items={financeChecklistItems}
					completedCount={completedCount}
					totalChecks={totalChecks}
					isAcc={isAcc}
					isReady={isFinanceReady}
					accByName={finState?.accBy?.fullName}
					accAt={finState?.accAt}
					showChecklist={showChecklist}
					onToggleChecklist={() => setShowChecklist(!showChecklist)}
					canEdit={canEdit}
					naSavingKey={naSavingKey}
					onToggleNotApplicable={handleToggleNotApplicable}
				>
					{canEdit &&
						(isAcc ? (
							<AlertDialog>
								<AlertDialogTrigger
									render={
										<Button
											variant="outline"
											disabled={isAccSaving}
											className="h-11 border-slate-200 bg-white text-slate-700 text-sm font-semibold"
										/>
									}
								>
									Batalkan ACC
								</AlertDialogTrigger>
								<AlertDialogContent>
									<AlertDialogHeader>
										<AlertDialogTitle>
											Konfirmasi Pembatalan ACC Keuangan
										</AlertDialogTitle>
										<AlertDialogDescription>
											Apakah Anda yakin ingin membatalkan status ACC untuk panel
											Keuangan mahasiswa ini? Status Keuangan akan kembali ke
											tahap berproses.
										</AlertDialogDescription>
									</AlertDialogHeader>
									<div className="flex justify-end gap-2">
										<AlertDialogCancel>Batal</AlertDialogCancel>
										<AlertDialogAction onClick={handleCancelAcc}>
											Ya, batalkan ACC
										</AlertDialogAction>
									</div>
								</AlertDialogContent>
							</AlertDialog>
						) : (
							<div className="hidden sm:block">{accButton()}</div>
						))}
				</FinanceAccSummary>

				<Tabs defaultValue="keuangan" className="w-full space-y-4">
					<TabsList className="grid h-auto w-full grid-cols-2 rounded-xl border border-slate-200/80 bg-slate-100/90 p-1">
						<TabsTrigger
							value="keuangan"
							className="data-[state=active]:bg-white data-[state=active]:text-[#0517B0] data-[state=active]:font-bold min-h-11 whitespace-normal rounded-lg px-2 py-2 text-sm transition-all sm:min-h-9"
						>
							Keuangan Mahasiswa
						</TabsTrigger>
						<TabsTrigger
							value="fee-sharing"
							className="data-[state=active]:bg-white data-[state=active]:text-[#0517B0] data-[state=active]:font-bold min-h-11 whitespace-normal rounded-lg px-2 py-2 text-sm transition-all sm:min-h-9"
						>
							Distribusi Fee
						</TabsTrigger>
					</TabsList>

					<TabsContent value="keuangan">
						<TabKeuangan
							studentId={studentId}
							finState={finState}
							pmbState={pmbState}
							internshipState={studentDetail?.internship ?? null}
							customFields={customFields}
							canEdit={canEdit}
							destinationCountry={student?.destinationCountry}
							onUpdate={refreshData}
						/>
					</TabsContent>

					<TabsContent value="fee-sharing">
						<TabFeeSharing studentId={studentId} canEdit={canEdit} />
					</TabsContent>
				</Tabs>

				{canEdit && !isAcc && (
					<div className="sm:hidden sticky bottom-0 z-20 -mx-4 border-t border-slate-200 bg-white px-4 py-3">
						{accButton("w-full")}
					</div>
				)}
			</div>
		</TooltipProvider>
	);
}
