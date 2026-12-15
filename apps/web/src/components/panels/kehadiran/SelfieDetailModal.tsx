"use client";

import { Compass, MapPin, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DynamicMap } from "@/components/common/DynamicMap";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { API_URL, getFileUrl, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { hasRole, useAuthStore } from "@/store";

export interface SelfieRecordDetail {
	id: number;
	attendanceType: "baris_pagi" | "kuliah" | "piket" | "ods" | string;
	title?: string;
	student?: {
		id: number;
		name: string;
		nim: string;
		cohort?: number;
		rombel?: string;
	};
	status: string;
	selfieUrl?: string;
	latitude?: number;
	longitude?: number;
	gpsAccuracy?: number;
	locationName?: string;
	distanceFromCheckpoint?: number;
	isWithinRadius?: boolean;
	selfieTakenAt?: string;
	verificationStatus?:
		| "auto_approved"
		| "pending_review"
		| "approved"
		| "rejected"
		| string;
	rejectionReason?: string;
	verifier?: {
		fullName?: string;
	};
	session?: {
		sessionDate?: string;
		location?: string;
	};
}

export interface SelfieDetailModalProps {
	record: SelfieRecordDetail | null;
	isOpen?: boolean;
	onClose: () => void;
	onVerified?: () => void;
	onVerifySuccess?: () => void;
	/** Sembunyikan peta & data GPS (dipakai di panel PA). */
	hideLocation?: boolean;
}

export function SelfieDetailModal({
	record,
	isOpen = true,
	onClose,
	onVerified,
	onVerifySuccess,
	hideLocation = false,
}: SelfieDetailModalProps) {
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isRejectOpen, setIsRejectOpen] = useState(false);
	const [rejectionReason, setRejectionReason] = useState("");
	const [imgError, setImgError] = useState(false);
	const titleRef = useRef<HTMLHeadingElement>(null);
	const { user } = useAuthStore();
	// Sama dengan aturan server PATCH /attendance/selfie/:id/verify.
	const canVerify = !!user && hasRole(user, "akademik", "dosen", "superadmin");

	const resolvedPhotoUrl = record?.selfieUrl
		? getFileUrl(record.selfieUrl)
		: null;

	useEffect(() => {
		setImgError(false);
	}, [record?.selfieUrl]);

	if (!record) return null;

	const studentCoords =
		record.latitude && record.longitude
			? { latitude: record.latitude, longitude: record.longitude }
			: { latitude: -5.40145, longitude: 105.2114 };

	// Default Nusadaya Campus Bandar Lampung checkpoint
	const checkpointCoords = { latitude: -5.40145, longitude: 105.2114 };

	const handleAction = async (action: "approve" | "reject") => {
		if (action === "reject" && !rejectionReason.trim()) {
			toast.error("Alasan penolakan wajib diisi");
			return;
		}

		setIsSubmitting(true);
		try {
			const token = getToken();
			const res = await fetch(
				`${API_URL}/attendance/selfie/${record.id}/verify`,
				{
					method: "PATCH",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${token}`,
					},
					body: JSON.stringify({
						action,
						attendanceType: record.attendanceType,
						rejectionReason: action === "reject" ? rejectionReason : undefined,
					}),
				},
			);
			const json = await res.json();
			if (json.success) {
				toast.success(json.message);
				setIsRejectOpen(false);
				setRejectionReason("");
				if (onVerified) onVerified();
				if (onVerifySuccess) onVerifySuccess();
				onClose();
			} else {
				toast.error(json.message || "Gagal memproses verifikasi");
			}
		} catch (err) {
			console.error("Verification error:", err);
			toast.error("Kesalahan jaringan saat verifikasi");
		} finally {
			setIsSubmitting(false);
		}
	};

	const formattedTime = record.selfieTakenAt
		? new Intl.DateTimeFormat("id-ID", {
				timeZone: "Asia/Jakarta",
				day: "numeric",
				month: "short",
				year: "numeric",
				hour: "2-digit",
				minute: "2-digit",
				second: "2-digit",
			}).format(new Date(record.selfieTakenAt))
		: "-";

	const getVerificationBadge = () => {
		switch (record.verificationStatus) {
			case "approved":
				return { label: "Disetujui", className: "text-slate-600" };
			case "auto_approved":
				return { label: "Disetujui otomatis", className: "text-slate-600" };
			case "rejected":
				return { label: "Ditolak", className: "text-rose-700" };
			case "pending_review":
				return { label: "Perlu verifikasi", className: "text-amber-700" };
			default:
				return { label: "-", className: "text-slate-600" };
		}
	};

	const vBadge = getVerificationBadge();
	const isApproved =
		record.verificationStatus === "approved" ||
		record.verificationStatus === "auto_approved";
	const isRejected = record.verificationStatus === "rejected";
	// Tanggal di akhir judul ("Piket - 2026-11-09") sudah tampil di baris Waktu.
	const shortTitle = (record.title || "Presensi").replace(
		/\s+-\s+(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})?\s*$/,
		"",
	);

	return (
		<Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
			<DialogContent
				className={cn(
					"flex max-h-[90vh] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden rounded-xl border-slate-200 bg-white p-0",
					hideLocation ? "sm:max-w-lg" : "sm:max-w-4xl",
				)}
				aria-describedby="selfie-detail-desc"
				initialFocus={titleRef}
			>
				<div className="border-b border-slate-100 px-4 py-4 pr-12 sm:px-6">
					<DialogTitle
						ref={titleRef}
						tabIndex={-1}
						className="text-base font-semibold text-slate-900 outline-none"
					>
						Bukti presensi
					</DialogTitle>
					<p
						id="selfie-detail-desc"
						className="mt-0.5 truncate text-sm text-slate-500"
					>
						{shortTitle}
						{record.student?.name && ` · ${record.student.name}`}
						{record.student?.nim ? ` (${record.student.nim})` : ""}
					</p>
				</div>

				<div
					className={cn(
						"grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-4 sm:p-6",
						!hideLocation && "md:grid-cols-2",
					)}
				>
					<div className="space-y-3">
						<div className="flex h-56 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-950 sm:h-64">
							{resolvedPhotoUrl && !imgError ? (
								<a
									href={resolvedPhotoUrl}
									target="_blank"
									rel="noreferrer"
									title="Buka foto ukuran penuh"
									className="block h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
								>
									<img
										src={resolvedPhotoUrl}
										alt="Foto Selfie Presensi (klik untuk ukuran penuh)"
										onError={() => setImgError(true)}
										className="h-full w-full object-contain"
									/>
								</a>
							) : imgError ? (
								<div className="flex flex-col items-center gap-2 p-4 text-center">
									<span className="text-sm text-slate-300">
										Gagal memuat foto
									</span>
									{resolvedPhotoUrl && (
										<a
											href={resolvedPhotoUrl}
											target="_blank"
											rel="noreferrer"
											className="inline-flex min-h-11 items-center text-sm text-slate-200 underline underline-offset-4"
										>
											Buka foto langsung
										</a>
									)}
								</div>
							) : (
								<span className="text-sm text-slate-400">
									Foto tidak tersedia
								</span>
							)}
						</div>

						<dl className="space-y-1.5 text-sm">
							<div className="flex justify-between gap-3">
								<dt className="text-slate-500">Waktu</dt>
								<dd className="text-right font-medium text-slate-900 tabular-nums">
									{formattedTime} WIB
								</dd>
							</div>
							<div className="flex justify-between gap-3">
								<dt className="text-slate-500">Status</dt>
								<dd className="font-medium text-slate-900">
									{record.status
										? record.status.charAt(0).toUpperCase() +
											record.status.slice(1)
										: "-"}
								</dd>
							</div>
							<div className="flex justify-between gap-3">
								<dt className="text-slate-500">Verifikasi</dt>
								<dd className={cn("font-medium", vBadge.className)}>
									{vBadge.label}
								</dd>
							</div>
							{record.rejectionReason && (
								<div className="flex justify-between gap-3">
									<dt className="text-slate-500">Alasan ditolak</dt>
									<dd className="text-right text-rose-700 [overflow-wrap:anywhere]">
										{record.rejectionReason}
									</dd>
								</div>
							)}
						</dl>

						{hideLocation && record.isWithinRadius === false && (
							<p className="text-sm text-amber-700">Di luar radius kampus.</p>
						)}
					</div>

					{/* Right: Geolokasi & Peta Leaflet */}
					{!hideLocation && (
						<div className="space-y-2.5 flex flex-col">
							<div className="flex items-center justify-between">
								<h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
									Geolokasi GPS
								</h4>
								<span
									className={cn(
										"text-[11px] font-bold px-2 py-0.5 rounded-md",
										record.isWithinRadius
											? "text-emerald-700 bg-emerald-100"
											: "text-rose-700 bg-rose-100",
									)}
								>
									{record.isWithinRadius ? "Dalam Radius" : "Luar Radius"}
								</span>
							</div>

							{/* Map Container Compact & Proporsional */}
							<div className="h-[210px] sm:h-[220px] rounded-xl overflow-hidden border border-slate-200 shadow-xs relative">
								<DynamicMap
									studentCoords={studentCoords}
									checkpointCoords={checkpointCoords}
									radiusMeters={150}
									studentName={record.student?.name || "Mahasiswa"}
									checkpointLabel="Titik Kampus"
									className="w-full h-full"
									height="210px"
								/>
							</div>

							{/* Location Metrics Grid */}
							<div className="grid grid-cols-2 gap-2 text-xs">
								<div className="p-2.5 bg-blue-50/70 border border-blue-200/70 rounded-xl space-y-0.5">
									<span className="text-[10px] text-blue-700 font-semibold flex items-center gap-1">
										<Compass className="w-3.5 h-3.5" />
										Jarak Kampus
									</span>
									<p className="text-sm font-extrabold text-blue-950 font-mono">
										{record.distanceFromCheckpoint !== undefined &&
										record.distanceFromCheckpoint !== null
											? `${record.distanceFromCheckpoint} meter`
											: "Dalam radius"}
									</p>
								</div>

								<div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-xl space-y-0.5">
									<span className="text-[10px] text-slate-600 font-semibold flex items-center gap-1">
										<MapPin className="w-3.5 h-3.5 text-slate-400" />
										Akurasi GPS
									</span>
									<p className="text-sm font-extrabold text-slate-800 font-mono">
										±{record.gpsAccuracy || 10} m
									</p>
								</div>
							</div>

							{/* Reverse Geocode Address */}
							{record.locationName && (
								<div className="p-2 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] flex items-center gap-1.5 text-slate-700">
									<MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
									<p className="truncate text-slate-600">
										<strong className="text-slate-800">Alamat:</strong>{" "}
										{record.locationName}
									</p>
								</div>
							)}
						</div>
					)}
				</div>

				<div className="border-t border-slate-100 px-4 py-4 sm:px-6">
					{isRejectOpen ? (
						<div className="space-y-2">
							<Label
								htmlFor="selfie-reject-reason"
								className="text-sm font-medium text-slate-700"
							>
								Alasan penolakan
							</Label>
							<Input
								id="selfie-reject-reason"
								placeholder="Contoh: wajah tidak terlihat"
								value={rejectionReason}
								onChange={(e) => setRejectionReason(e.target.value)}
								className="h-11 bg-white text-base sm:h-9 sm:text-sm"
							/>
							<div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
								<Button
									variant="outline"
									onClick={() => setIsRejectOpen(false)}
									className="h-11 border-slate-200 px-4 sm:h-9"
								>
									Batal
								</Button>
								<Button
									disabled={isSubmitting || !rejectionReason.trim()}
									onClick={() => handleAction("reject")}
									className="h-11 gap-2 bg-rose-600 px-4 text-white hover:bg-rose-700 sm:h-9"
								>
									{isSubmitting && (
										<RefreshCw
											className="h-4 w-4 animate-spin"
											aria-hidden="true"
										/>
									)}
									Konfirmasi tolak
								</Button>
							</div>
						</div>
					) : (
						<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
							<div className="flex flex-col gap-2 sm:flex-row">
								<Button
									variant="outline"
									onClick={onClose}
									className="h-11 border-slate-200 px-4 sm:h-9"
								>
									Tutup
								</Button>
								{resolvedPhotoUrl && (
									<Button
										variant="outline"
										type="button"
										onClick={() => {
											const a = document.createElement("a");
											a.href = resolvedPhotoUrl;
											a.download = `bukti_selfie_${record.student?.nim || record.id}.jpg`;
											a.target = "_blank";
											a.click();
										}}
										className="h-11 border-slate-200 px-4 sm:h-9"
									>
										Unduh foto
									</Button>
								)}
							</div>
							<div className="flex flex-col gap-2 empty:hidden sm:flex-row">
								{canVerify && !isRejected && (
									<Button
										variant="outline"
										disabled={isSubmitting}
										onClick={() => setIsRejectOpen(true)}
										className="h-11 border-rose-200 px-4 text-rose-700 hover:bg-rose-50 sm:h-9"
									>
										Tolak Presensi
									</Button>
								)}
								{canVerify && !isApproved && (
									<Button
										disabled={isSubmitting}
										onClick={() => handleAction("approve")}
										className="h-11 gap-2 bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90 sm:h-9"
									>
										{isSubmitting && (
											<RefreshCw
												className="h-4 w-4 animate-spin"
												aria-hidden="true"
											/>
										)}
										Setujui
									</Button>
								)}
							</div>
						</div>
					)}
				</div>
			</DialogContent>
		</Dialog>
	);
}
