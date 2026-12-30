"use client";

import { FileDown, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { useCrmRules } from "@/hooks/useCrmRules";
import { useRealtime } from "@/hooks/useRealtime";
import { api, authFetch } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";
import { calculateCrmChecklist, updateCrmField } from "@/utils/panel-logic";
import { CrmAccSummary } from "./crm/CrmAccSummary";
import { CrmReportExportModal } from "./crm/CrmReportExportModal";
import { RumahJuangSection } from "./crm/RumahJuangSection";
import { TabHafalan } from "./crm/TabHafalan";
import { TabKehadiran } from "./crm/TabKehadiran";
import { TabMonitoring } from "./crm/TabMonitoring";
import { TabOds } from "./crm/TabOds";
import { TabPraMagang } from "./crm/TabPraMagang";
import { TabRegistrasiAwal } from "./crm/TabRegistrasiAwal";

const CRM_TABS = [
	{ value: "registrasi-awal", label: "Registrasi Awal" },
	{ value: "hafalan", label: "Hafalan" },
	// Kehadiran & Pembiasaan tetap ada (keputusan C2); wajib-tidaknya untuk ACC
	// diatur superadmin di Pengaturan
	{ value: "kehadiran", label: "Kehadiran" },
	{ value: "ods", label: "ODS" },
	{ value: "pramagang", label: "Pra Magang" },
	{ value: "monitoring", label: "Monitoring" },
] as const;

interface CrmPanelProps {
	studentId: number;
	studentData?: any;
	onUpdate: () => void;
	onProgressChange?: (completed: number, total: number) => void;
}

export function CrmPanel({
	studentId,
	studentData,
	onUpdate,
	onProgressChange,
}: CrmPanelProps) {
	const { user, token } = useAuthStore();
	const isCrmAdmin = hasRole(user, "crm", "superadmin");
	const crmRules = useCrmRules();

	const [crmState, setCrmState] = useState<{
		crm: any;
		logs: any[];
		finance?: any;
		pmb?: any;
		pa?: any;
		hafalanSessions?: any[];
		vocabLogs?: any[];
	} | null>(null);

	const [paState, setPaState] = useState<{
		data?: any;
		pa?: any;
		vocabLogs?: any[];
		hafalanSessions?: any[];
	} | null>(null);

	const [kehadiranState, setKehadiranState] = useState<{
		academic: any;
		courses: any[];
		crm: any;
		summary?: any;
	} | null>(null);

	const [isLoading, setIsLoading] = useState(true);
	const [activeTab, setActiveTab] = useState<string>("registrasi-awal");
	const [isAccSaving, setIsAccSaving] = useState(false);
	// null = otomatis: terbuka bila belum ACC & belum lengkap
	const [checklistOpen, setChecklistOpen] = useState<boolean | null>(null);
	const [isExportModalOpen, setIsExportModalOpen] = useState(false);
	const [fetchedStudent, setFetchedStudent] = useState<any>(null);

	useEffect(() => {
		if (!studentData && studentId) {
			api.students[studentId.toString()]
				.get()
				.then((res: any) => {
					if (res.data?.success && res.data.data) {
						setFetchedStudent(res.data.data.student || res.data.data);
					}
				})
				.catch(() => null);
		}
	}, [studentId, studentData]);

	const currentStudent = studentData || fetchedStudent;
	// Waiting list: CRM boleh melihat, input baru terbuka setelah DP diverifikasi Finance
	const isWaitingPayment =
		currentStudent?.studentStatus === "menunggu_pembayaran";
	const canEdit = isCrmAdmin && !isWaitingPayment;

	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

	const handleUpdateCrmField = useCallback((field: string, value: any) => {
		setCrmState((prev: any) => updateCrmField(prev, field, value));
	}, []);

	const fetchCrmData = async () => {
		try {
			const res = await authFetch(
				`/students/${studentId}/crm?_t=${Date.now()}`,
				{ headers: { "Cache-Control": "no-cache" } },
			);
			if (res.ok) {
				const json = await res.json();
				if (json.success && json.data) {
					setCrmState(json.data);
				}
			}
		} catch (error) {
			console.error("Failed to fetch CRM data:", error);
		} finally {
			setIsLoading(false);
		}
	};

	const fetchPaData = async () => {
		try {
			const res = await authFetch(
				`/students/${studentId}/pa?_t=${Date.now()}`,
				{ headers: { "Cache-Control": "no-cache" } },
			);
			if (res.ok) {
				const json = await res.json();
				if (json.success && json.data) {
					setPaState({
						data: json.data.data,
						pa: json.data.data,
						vocabLogs: json.data.vocabLogs || [],
						hafalanSessions: json.data.hafalanSessions || [],
					});
				}
			}
		} catch (error) {
			console.error("Failed to fetch PA data:", error);
		}
	};

	const fetchKehadiranData = async () => {
		try {
			const res = await authFetch(`/students/${studentId}/crm/kehadiran`);
			if (res.ok) {
				const json = await res.json();
				if (json.success) {
					setKehadiranState(json.data);
				}
			}
		} catch (error) {
			console.error("Failed to fetch kehadiran data:", error);
		}
	};

	useEffect(() => {
		fetchCrmData();
		fetchPaData();
		fetchKehadiranData();
	}, [studentId, token]);

	// Perubahan dari staf lain (CRM, PA, presensi, nilai). Draf form ada di
	// state komponen masing-masing, dan ketikan yang berlangsung ditunda hook.
	useRealtime(
		() => {
			fetchCrmData();
			fetchPaData();
			fetchKehadiranData();
		},
		{
			studentId,
			topics: [
				"crm",
				"pa",
				"academic",
				"attendance",
				"courses",
				"student",
				"friend-contacts",
				"pmb",
				"finance",
			],
		},
	);

	// Real-time synchronization listener when PA data or Academic data updates
	useEffect(() => {
		const handleSyncEvent = (e: any) => {
			if (!e?.detail || e.detail.studentId === studentId) {
				fetchCrmData();
				fetchPaData();
				fetchKehadiranData();
			}
		};

		window.addEventListener("student-pa-hafalan-synced", handleSyncEvent);
		window.addEventListener("student-data-updated", handleSyncEvent);
		window.addEventListener("academic-data-updated", handleSyncEvent);
		window.addEventListener("attendance-updated", handleSyncEvent);
		window.addEventListener("student-crm-kehadiran-synced", handleSyncEvent);

		let channel: BroadcastChannel | null = null;
		try {
			channel = new BroadcastChannel("dashboard-realtime-sync");
			channel.onmessage = (msgEvent) => {
				const data = msgEvent.data;
				if (
					data &&
					(!data.studentId || data.studentId === studentId) &&
					[
						"academic-data-updated",
						"attendance-updated",
						"student-crm-kehadiran-synced",
						"student-pa-hafalan-synced",
					].includes(data.type)
				) {
					fetchCrmData();
					fetchKehadiranData();
				}
			};
		} catch {}

		return () => {
			window.removeEventListener("student-pa-hafalan-synced", handleSyncEvent);
			window.removeEventListener("student-data-updated", handleSyncEvent);
			window.removeEventListener("academic-data-updated", handleSyncEvent);
			window.removeEventListener("attendance-updated", handleSyncEvent);
			window.removeEventListener(
				"student-crm-kehadiran-synced",
				handleSyncEvent,
			);
			if (channel) {
				try {
					channel.close();
				} catch {}
			}
		};
	}, [studentId]);

	const crm = crmState?.crm;
	const { completedCount, totalChecks, isAllChecksDone, items } =
		calculateCrmChecklist(crm, crmRules);

	const onProgressChangeRef = useRef(onProgressChange);
	useEffect(() => {
		onProgressChangeRef.current = onProgressChange;
	}, [onProgressChange]);

	const lastProgressRef = useRef<{ completed: number; total: number } | null>(
		null,
	);

	useEffect(() => {
		if (crmState?.crm) {
			if (
				lastProgressRef.current?.completed === completedCount &&
				lastProgressRef.current?.total === totalChecks
			) {
				return;
			}
			lastProgressRef.current = {
				completed: completedCount,
				total: totalChecks,
			};
			onProgressChangeRef.current?.(completedCount, totalChecks);
			if (typeof window !== "undefined") {
				window.dispatchEvent(
					new CustomEvent("crm-progress-sync", {
						detail: {
							studentId,
							completed: completedCount,
							total: totalChecks,
						},
					}),
				);
			}
		}
	}, [completedCount, totalChecks, studentId, Boolean(crmState?.crm)]);

	if (isLoading) {
		return (
			<div className="flex justify-center items-center h-48 text-slate-400">
				<Loader2 className="w-8 h-8 animate-spin" />
			</div>
		);
	}

	const handleAcc = async () => {
		setIsAccSaving(true);
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/crm/acc`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
				},
			});
			const data = await res.json().catch(() => ({}));
			if (res.ok && data.success) {
				toast.success("Panel CRM berhasil disetujui (ACC)!");
				await fetchCrmData();
				onUpdate();
			} else {
				toast.error(data.message || "Gagal memberikan ACC CRM");
			}
		} catch (err: any) {
			toast.error(
				err?.message || "Terjadi kesalahan sistem saat memberikan ACC CRM",
			);
		} finally {
			setIsAccSaving(false);
		}
	};

	const handleCancelAcc = async () => {
		setIsAccSaving(true);
		try {
			let res = await fetch(`${API_URL}/students/${studentId}/crm/acc`, {
				method: "DELETE",
				headers: {
					Authorization: `Bearer ${token}`,
				},
			});
			let data = await res.json().catch(() => ({}));
			if (!res.ok) {
				res = await fetch(`${API_URL}/students/${studentId}/crm/cancel-acc`, {
					method: "POST",
					headers: {
						Authorization: `Bearer ${token}`,
					},
				});
				data = await res.json().catch(() => ({}));
			}
			if (res.ok && data.success) {
				toast.success("Status ACC CRM berhasil dibatalkan");
				await fetchCrmData();
				onUpdate();
			} else {
				toast.error(data.message || "Gagal membatalkan ACC CRM");
			}
		} catch (err: any) {
			toast.error(
				err?.message || "Terjadi kesalahan sistem saat membatalkan ACC CRM",
			);
		} finally {
			setIsAccSaving(false);
		}
	};

	const isAcc = Boolean(crm?.isAcc);
	const accButton = (extraClass = "") => (
		<Button
			onClick={handleAcc}
			disabled={!isAllChecksDone || isAccSaving}
			className={`h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold ${extraClass}`}
		>
			{isAccSaving ? "Memproses..." : "Beri ACC CRM"}
		</Button>
	);

	const showChecklist = checklistOpen ?? false;

	return (
		<div className="space-y-6">
			{isWaitingPayment && (
				<div
					role="status"
					className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
				>
					<span className="font-semibold">Menunggu pembayaran DP.</span> Data
					CRM bisa dilihat, dan dapat diisi setelah Finance memverifikasi
					pembayaran.
				</div>
			)}
			<CrmAccSummary
				tabs={CRM_TABS}
				items={items}
				completedCount={completedCount}
				totalChecks={totalChecks}
				isAcc={isAcc}
				isAllChecksDone={isAllChecksDone}
				accByName={crm?.accBy?.fullName}
				accAt={crm?.accAt}
				showChecklist={showChecklist}
				onToggleChecklist={() => setChecklistOpen(!showChecklist)}
				onOpenTab={setActiveTab}
			>
				<Button
					type="button"
					variant="outline"
					onClick={() => setIsExportModalOpen(true)}
					className="h-11 border-slate-200 bg-white text-slate-700 text-sm font-semibold gap-2"
				>
					<FileDown className="w-4 h-4" />
					Eksport Rekap
				</Button>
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
										Konfirmasi Pembatalan ACC CRM
									</AlertDialogTitle>
									<AlertDialogDescription>
										Apakah Anda yakin ingin membatalkan status ACC untuk panel
										CRM mahasiswa ini? Status CRM akan kembali ke tahap
										berproses.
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
			</CrmAccSummary>

			<Tabs
				value={activeTab}
				onValueChange={setActiveTab}
				className="w-full space-y-6"
			>
				<div className="overflow-x-auto">
					<TabsList className="inline-flex h-auto w-max gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
						{CRM_TABS.map((t) => (
							<TabsTrigger
								key={t.value}
								value={t.value}
								className="min-h-11 h-auto flex-none whitespace-nowrap rounded-lg border border-transparent px-4 sm:px-5 py-2 text-[13px] sm:text-[15px] font-semibold text-slate-600 hover:bg-white hover:text-slate-900 data-active:border-slate-200 data-active:bg-white data-active:text-[#0517B0] data-active:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
							>
								{t.label}
							</TabsTrigger>
						))}
					</TabsList>
				</div>

				<TabsContent value="registrasi-awal" className="space-y-6">
					<TabRegistrasiAwal
						studentId={studentId}
						crmState={crmState}
						canEdit={canEdit}
						onUpdate={fetchCrmData}
						API_URL={API_URL}
					/>
					{/* Rumah Juang: pilihan dari form PMB, CRM mengatur penempatan */}
					<RumahJuangSection
						studentId={studentId}
						studentStatus={currentStudent?.studentStatus}
						canEdit={canEdit}
					/>
				</TabsContent>

				<TabsContent value="hafalan" className="space-y-6">
					<TabHafalan
						studentId={studentId}
						paData={paState?.data || paState?.pa || crmState?.pa}
						hafalanSessions={
							paState?.hafalanSessions && paState.hafalanSessions.length > 0
								? paState.hafalanSessions
								: crmState?.hafalanSessions || []
						}
						vocabLogs={
							paState?.vocabLogs && paState.vocabLogs.length > 0
								? paState.vocabLogs
								: crmState?.vocabLogs || []
						}
						crmState={crmState}
						canEdit={canEdit}
						fetchCrmData={fetchCrmData}
						fetchPaData={fetchPaData}
						onUpdate={onUpdate}
						onUpdateField={handleUpdateCrmField}
					/>
				</TabsContent>

				<TabsContent value="kehadiran" className="space-y-6">
					<TabKehadiran
						studentId={studentId}
						crmState={crmState}
						kehadiranState={kehadiranState}
						canEdit={canEdit}
						fetchCrmData={fetchCrmData}
						fetchKehadiranData={fetchKehadiranData}
						onUpdate={onUpdate}
						onUpdateField={handleUpdateCrmField}
					/>
				</TabsContent>

				<TabsContent value="ods" className="space-y-6">
					<TabOds
						studentId={studentId}
						crmState={crmState}
						canEdit={canEdit}
						fetchCrmData={fetchCrmData}
						onUpdate={onUpdate}
						onUpdateField={handleUpdateCrmField}
					/>
				</TabsContent>

				<TabsContent value="pramagang" className="space-y-6">
					<TabPraMagang
						studentId={studentId}
						crmState={crmState}
						fetchCrmData={fetchCrmData}
						canEdit={canEdit}
						onUpdate={onUpdate}
						onUpdateField={handleUpdateCrmField}
					/>
				</TabsContent>

				<TabsContent value="monitoring" className="space-y-6">
					<TabMonitoring
						studentId={studentId}
						crmState={crmState}
						fetchCrmData={fetchCrmData}
						canEdit={canEdit}
						API_URL={API_URL}
						token={token as string}
						onUpdate={onUpdate}
						onUpdateField={handleUpdateCrmField}
					/>
				</TabsContent>
			</Tabs>

			{canEdit && !isAcc && (
				<div className="sm:hidden sticky bottom-0 z-20 -mx-4 border-t border-slate-200 bg-white px-4 py-3">
					{accButton("w-full")}
				</div>
			)}

			{/* Modal Ekspor Rekapitulasi PDF untuk Orang Tua / Wali */}
			<CrmReportExportModal
				open={isExportModalOpen}
				onOpenChange={setIsExportModalOpen}
				studentId={studentId}
				student={currentStudent}
				crm={crm}
				summary={kehadiranState?.summary}
				courses={kehadiranState?.courses}
				pa={paState?.data || paState?.pa || crmState?.pa}
				hafalanSessions={
					paState?.hafalanSessions && paState.hafalanSessions.length > 0
						? paState.hafalanSessions
						: crmState?.hafalanSessions || []
				}
				vocabLogs={
					paState?.vocabLogs && paState.vocabLogs.length > 0
						? paState.vocabLogs
						: crmState?.vocabLogs || []
				}
				counselingLogs={paState?.data?.counselingLogs || []}
			/>
		</div>
	);
}
