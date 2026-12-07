"use client";

import {
	BookOpen,
	Briefcase,
	CalendarDays,
	CheckCircle,
	CheckCircle2,
	Clock,
	CreditCard,
	FileDown,
	Loader2,
	PhoneCall,
	Search,
	Zap,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AccPanelStatusCard } from "@/components/ui/AccPanelStatusCard";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PanelHeader } from "@/components/ui/PanelHeader";
import { PanelStatusBadge } from "@/components/ui/PanelStatusBadge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { useRealtime } from "@/hooks/useRealtime";
import { api, authFetch } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";
import { formatDeviceDateTime } from "@/utils/format";
import { calculateCrmChecklist, updateCrmField } from "@/utils/panel-logic";
import { CrmReportExportModal } from "./crm/CrmReportExportModal";
import { RumahJuangSection } from "./crm/RumahJuangSection";
import { TabHafalan } from "./crm/TabHafalan";
import { TabKehadiran } from "./crm/TabKehadiran";
import { TabMonitoring } from "./crm/TabMonitoring";
import { TabOds } from "./crm/TabOds";
import { TabPraMagang } from "./crm/TabPraMagang";
import { TabRegistrasiAwal } from "./crm/TabRegistrasiAwal";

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
	const [isAccSaving, setIsAccSaving] = useState(false);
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
	const { completedCount, totalChecks, isAllChecksDone } =
		calculateCrmChecklist(crm);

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

	return (
		<TooltipProvider>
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
				<PanelHeader
					icon={<PhoneCall className="w-5 h-5 text-[#0517B0]" />}
					title="CRM — Customer Relationship Management"
					subtitle="Dikelola oleh: Admin CRM & Superadmin"
					progressTag={
						<span className="text-xs font-bold text-slate-700 bg-slate-200/70 px-2.5 py-0.5 rounded-full border border-slate-300/40">
							Progres: {completedCount}/{totalChecks}
						</span>
					}
					actions={
						<Button
							type="button"
							onClick={() => setIsExportModalOpen(true)}
							className="bg-[#0517B0] hover:bg-blue-800 text-white font-bold text-xs h-9 px-3.5 gap-2 rounded-xl shadow-xs cursor-pointer transition-all"
							title="Eksport Rekap"
						>
							<FileDown className="w-4 h-4" />
							<span>Eksport Rekap</span>
						</Button>
					}
					badge={
						<PanelStatusBadge
							isAcc={crm?.isAcc}
							completed={completedCount}
							total={totalChecks}
							size="lg"
						/>
					}
				/>

				<Tabs defaultValue="registrasi-awal" className="w-full">
					<TabsList className="mb-6 grid w-full grid-cols-6 bg-slate-100 p-1 rounded-lg">
						<TabsTrigger
							value="registrasi-awal"
							className="data-[state=active]:bg-white data-[state=active]:text-slate-800 data-[state=active]:shadow-sm rounded-md py-2 transition-all flex items-center justify-center gap-2 font-bold"
						>
							<CreditCard className="w-4 h-4" /> Registrasi Awal
						</TabsTrigger>
						<TabsTrigger
							value="hafalan"
							className="data-[state=active]:bg-white data-[state=active]:text-slate-800 data-[state=active]:shadow-sm rounded-md py-2 transition-all flex items-center justify-center gap-2 font-bold"
						>
							<BookOpen className="w-4 h-4" /> Hafalan
						</TabsTrigger>
						<TabsTrigger
							value="kehadiran"
							className="data-[state=active]:bg-white data-[state=active]:text-slate-800 data-[state=active]:shadow-sm rounded-md py-2 transition-all flex items-center justify-center gap-2 font-bold"
						>
							<CalendarDays className="w-4 h-4" /> Kehadiran
						</TabsTrigger>
						<TabsTrigger
							value="ods"
							className="data-[state=active]:bg-white data-[state=active]:text-slate-800 data-[state=active]:shadow-sm rounded-md py-2 transition-all flex items-center justify-center gap-2 font-bold"
						>
							<Zap className="w-4 h-4" /> ODS
						</TabsTrigger>
						<TabsTrigger
							value="pramagang"
							className="data-[state=active]:bg-white data-[state=active]:text-slate-800 data-[state=active]:shadow-sm rounded-md py-2 transition-all flex items-center justify-center gap-2 font-bold"
						>
							<Briefcase className="w-4 h-4" /> Pra Magang
						</TabsTrigger>
						<TabsTrigger
							value="monitoring"
							className="data-[state=active]:bg-white data-[state=active]:text-slate-800 data-[state=active]:shadow-sm rounded-md py-2 transition-all flex items-center justify-center gap-2 font-bold"
						>
							<Search className="w-4 h-4" /> Monitoring
						</TabsTrigger>
					</TabsList>

					<TabsContent value="registrasi-awal" className="space-y-6">
						<TabRegistrasiAwal
							studentId={studentId}
							crmState={crmState}
							canEdit={canEdit}
							onUpdate={fetchCrmData}
							API_URL={API_URL}
						/>
						{/* Fasilitas Rumah Juang: dikelola CRM setelah DP diverifikasi Finance */}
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

				{/* Status ACC Panel CRM Card (Persistent across all tabs) */}
				<AccPanelStatusCard
					isAcc={Boolean(crm?.isAcc)}
					accByUser={crm?.accBy?.fullName || "Admin CRM"}
					accAt={crm?.accAt}
					isReadyForAcc={isAllChecksDone}
					title="ACC Divisi CRM"
					pendingTitle={
						!isAllChecksDone
							? `Menunggu Kelengkapan Checklist (${totalChecks - completedCount} item belum selesai)`
							: "ACC Panel CRM (Customer Relationship Management)"
					}
					pendingDescription={`Selesaikan semua ${totalChecks} indikator monitoring CRM sebelum memberikan persetujuan ACC.`}
					readyDescription={`Seluruh ${totalChecks} checklist CRM telah lengkap. Anda dapat memberikan persetujuan ACC resmi sekarang.`}
					canEdit={canEdit}
					isSaving={isAccSaving}
					onAcc={handleAcc}
					onCancelAcc={handleCancelAcc}
					cancelDialogTitle="Konfirmasi Pembatalan ACC CRM"
					cancelDialogDescription="Apakah Anda yakin ingin membatalkan status ACC untuk panel CRM mahasiswa ini? Status CRM akan kembali ke tahap berproses."
					disabledReason={`Harus menyelesaikan ${totalChecks}/${totalChecks} checklist CRM sebelum ACC`}
				/>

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
		</TooltipProvider>
	);
}
