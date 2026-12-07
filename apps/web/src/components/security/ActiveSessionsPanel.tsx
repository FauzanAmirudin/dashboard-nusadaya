"use client";

import {
	Clock,
	Globe,
	Laptop,
	Loader2,
	LogOut,
	RefreshCw,
	ShieldCheck,
	Smartphone,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { authFetch } from "@/lib/eden";
import { useAuthStore } from "@/store";

export interface ActiveSessionItem {
	sessionId: string;
	userId: number;
	username: string;
	role: string;
	roles: string[];
	ip: string;
	userAgent: string;
	deviceLabel: string;
	browser: string;
	os: string;
	createdAt: string;
	lastActivity: string;
	remainingIdleSeconds: number;
	expiresAt: string;
	isCurrent: boolean;
}

interface ActiveSessionsPanelProps {
	mode: "self" | "admin";
	targetUserId?: number;
	targetUserName?: string;
	onSessionsChanged?: () => void;
	compact?: boolean;
}

function formatDateTime(iso: string): string {
	try {
		return new Date(iso).toLocaleString("id-ID", {
			day: "2-digit",
			month: "short",
			year: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		});
	} catch {
		return "-";
	}
}

function formatRemainingIdle(seconds: number): string {
	const mins = Math.floor(seconds / 60);
	const secs = seconds % 60;
	if (mins > 0) return `${mins} mnt ${secs} dtk`;
	return `${secs} dtk`;
}

export function ActiveSessionsPanel({
	mode,
	targetUserId,
	targetUserName,
	onSessionsChanged,
	compact = false,
}: ActiveSessionsPanelProps) {
	const { logout } = useAuthStore();
	const [sessions, setSessions] = useState<ActiveSessionItem[]>([]);
	const [loading, setLoading] = useState(true);
	const [revokingId, setRevokingId] = useState<string | null>(null);
	const [revokingBulk, setRevokingBulk] = useState(false);

	const fetchSessions = useCallback(async () => {
		if (mode === "admin" && !targetUserId) return;
		try {
			setLoading(true);
			const endpoint =
				mode === "self"
					? "/auth/sessions"
					: `/manage-users/${targetUserId}/sessions`;
			const res = await authFetch(endpoint);
			const json = (await res.json()) as any;
			if (!res.ok || !json?.success) {
				toast.error(json?.message || "Gagal memuat daftar sesi aktif");
				return;
			}
			setSessions(Array.isArray(json.data) ? json.data : []);
		} catch {
			toast.error("Gagal terhubung ke server untuk memuat sesi aktif");
		} finally {
			setLoading(false);
		}
	}, [mode, targetUserId]);

	useEffect(() => {
		fetchSessions();
	}, [fetchSessions]);

	const handleRevokeSingle = async (item: ActiveSessionItem) => {
		try {
			setRevokingId(item.sessionId);
			const endpoint =
				mode === "self"
					? `/auth/sessions/${encodeURIComponent(item.sessionId)}`
					: `/manage-users/${targetUserId}/sessions/${encodeURIComponent(item.sessionId)}`;
			const res = await authFetch(endpoint, { method: "DELETE" });
			const json = (await res.json()) as any;
			if (!res.ok || !json?.success) {
				toast.error(json?.message || "Gagal memutuskan sesi perangkat");
				return;
			}

			if (mode === "self" && json.revokedCurrent) {
				logout();
				window.location.href = "/login?reason=revoked";
				return;
			}

			toast.success(json?.message || "Sesi perangkat berhasil diputuskan");
			await fetchSessions();
			onSessionsChanged?.();
		} catch {
			toast.error("Terjadi kesalahan saat memutuskan sesi");
		} finally {
			setRevokingId(null);
		}
	};

	const handleRevokeBulk = async () => {
		try {
			setRevokingBulk(true);
			const endpoint =
				mode === "self"
					? "/auth/sessions/revoke-others"
					: `/manage-users/${targetUserId}/sessions`;
			const method = mode === "self" ? "POST" : "DELETE";
			const res = await authFetch(endpoint, { method });
			const json = (await res.json()) as any;
			if (!res.ok || !json?.success) {
				toast.error(json?.message || "Gagal memutuskan sesi aktif");
				return;
			}
			toast.success(json?.message || "Sesi berhasil diputuskan");
			await fetchSessions();
			onSessionsChanged?.();
		} catch {
			toast.error("Terjadi kesalahan saat memutus sesi");
		} finally {
			setRevokingBulk(false);
		}
	};

	const otherCount =
		mode === "self"
			? sessions.filter((s) => !s.isCurrent).length
			: sessions.length;

	const content = (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="text-xs text-slate-500">
					{mode === "self" ? (
						<span>
							Total perangkat terhubung saat ini:{" "}
							<strong className="text-slate-800">{sessions.length}</strong>
						</span>
					) : (
						<span>
							Sesi aktif milik{" "}
							<strong className="text-slate-800">
								{targetUserName || "pengguna"}
							</strong>
							: <strong className="text-slate-800">{sessions.length}</strong>
						</span>
					)}
				</div>

				<div className="flex items-center gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={fetchSessions}
						disabled={loading}
						className="h-8 text-xs gap-1.5"
					>
						<RefreshCw
							className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
						/>
						Muat Ulang
					</Button>
					{otherCount > 0 && (
						<Button
							type="button"
							variant="destructive"
							size="sm"
							onClick={handleRevokeBulk}
							disabled={revokingBulk || loading}
							className="h-8 text-xs gap-1.5"
						>
							{revokingBulk ? (
								<Loader2 className="w-3.5 h-3.5 animate-spin" />
							) : (
								<LogOut className="w-3.5 h-3.5" />
							)}
							{mode === "self"
								? "Logout Semua Perangkat Lain"
								: "Force Logout Semua"}
						</Button>
					)}
				</div>
			</div>

			{loading ? (
				<div className="py-8 flex flex-col items-center justify-center gap-2 text-slate-500">
					<Loader2 className="w-5 h-5 animate-spin text-[#0517B0]" />
					<span className="text-xs">Memeriksa sesi login aktif...</span>
				</div>
			) : sessions.length === 0 ? (
				<div className="p-6 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
					Tidak ada sesi login yang sedang aktif.
				</div>
			) : (
				<div className="space-y-2.5">
					{sessions.map((item) => {
						const isMobile = /Android|iOS/i.test(item.os);
						return (
							<div
								key={item.sessionId}
								className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
							>
								<div className="flex items-start gap-3 min-w-0">
									<div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[#0517B0] shrink-0">
										{isMobile ? (
											<Smartphone className="w-4 h-4" />
										) : (
											<Laptop className="w-4 h-4" />
										)}
									</div>
									<div className="space-y-1 min-w-0">
										<div className="flex flex-wrap items-center gap-2">
											<span className="text-xs sm:text-sm font-semibold text-slate-900">
												{item.deviceLabel}
											</span>
											{item.isCurrent && (
												<Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
													<ShieldCheck className="w-3 h-3 mr-1" />
													Sesi Ini
												</Badge>
											)}
										</div>
										<div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
											<span className="inline-flex items-center gap-1 font-mono">
												<Globe className="w-3 h-3 text-slate-400" />
												IP: {item.ip}
											</span>
											<span className="inline-flex items-center gap-1">
												<Clock className="w-3 h-3 text-slate-400" />
												Login: {formatDateTime(item.createdAt)}
											</span>
											<span>
												Aktivitas terakhir: {formatDateTime(item.lastActivity)}
											</span>
											<span className="text-amber-700 font-medium">
												Sisa idle:{" "}
												{formatRemainingIdle(item.remainingIdleSeconds)}
											</span>
										</div>
									</div>
								</div>

								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={revokingId === item.sessionId}
									onClick={() => handleRevokeSingle(item)}
									className="h-8 text-xs border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 shrink-0 gap-1.5"
								>
									{revokingId === item.sessionId ? (
										<Loader2 className="w-3.5 h-3.5 animate-spin" />
									) : (
										<LogOut className="w-3.5 h-3.5" />
									)}
									{item.isCurrent ? "Logout Sesi Ini" : "Putuskan Sesi"}
								</Button>
							</div>
						);
					})}
				</div>
			)}
		</div>
	);

	if (compact) {
		return content;
	}

	return (
		<Card className="border-slate-200/80 shadow-sm bg-white">
			<CardHeader className="border-b border-slate-100 pb-4">
				<CardTitle className="text-base font-bold text-slate-900">
					Sesi Login &amp; Perangkat Aktif
				</CardTitle>
				<CardDescription className="text-xs text-slate-500">
					Pantau perangkat yang sedang masuk ke akun Anda dan putuskan sesi yang
					tidak dikenal.
				</CardDescription>
			</CardHeader>
			<CardContent className="pt-5">{content}</CardContent>
		</Card>
	);
}
