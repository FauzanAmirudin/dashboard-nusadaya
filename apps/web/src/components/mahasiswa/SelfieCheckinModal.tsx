"use client";

import { Loader2 } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { API_URL, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";
import {
	calculateDistanceMeters,
	drawCheckinWatermark,
} from "./selfie-watermark";

export interface SelfieCheckinModalProps {
	isOpen: boolean;
	onClose: () => void;
	attendanceType: "kuliah" | "piket" | "ods";
	title?: string;
	subtitle?: string;
	sessionId?: number;
	scheduleId?: number;
	dutyScheduleId?: number;
	studentName?: string;
	studentNim?: string;
	onSuccess?: (data: any) => void;
}

type Step = "CAMERA" | "REVIEW" | "SUBMITTING" | "RESULT";

export function SelfieCheckinModal({
	isOpen,
	onClose,
	attendanceType,
	title,
	subtitle,
	sessionId,
	scheduleId,
	dutyScheduleId,
	studentName = "Mahasiswa",
	studentNim = "-",
	onSuccess,
}: SelfieCheckinModalProps) {
	const [step, setStep] = useState<Step>("CAMERA");
	const [cameraError, setCameraError] = useState<string | null>(null);
	const [gpsStatus, setGpsStatus] = useState<"loading" | "success" | "error">(
		"loading",
	);
	const [checkpoint, setCheckpoint] = useState<{
		latitude: number;
		longitude: number;
		radiusMeters: number;
		label: string;
		address: string;
	}>({
		latitude: -5.40145,
		longitude: 105.2114,
		radiusMeters: 150,
		label: "Kampus Nusadaya Academy Bandar Lampung",
		address:
			"Jl. Raden Imba Kusuma Ratu, Langkapura, Kec. Langkapura, Kota Bandar Lampung, Lampung 35116",
	});
	const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
	const [isWithinRadius, setIsWithinRadius] = useState<boolean | null>(null);
	const [coords, setCoords] = useState<{
		latitude: number;
		longitude: number;
		accuracy: number;
		sourceLabel?: string;
	} | null>(null);
	const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null);
	const [capturedImageBlob, setCapturedImageBlob] = useState<Blob | null>(null);
	const [capturedImageUrl, setCapturedImageUrl] = useState<string | null>(null);
	const [isShutterActive, setIsShutterActive] = useState(false);
	const [submissionResult, setSubmissionResult] = useState<any>(null);
	const [liveClock, setLiveClock] = useState("");

	const videoRef = useRef<HTMLVideoElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const activeCameraSessionRef = useRef<number>(0);

	// Clock timer WIB
	useEffect(() => {
		const update = () => {
			const now = new Date();
			const timeStr = new Intl.DateTimeFormat("id-ID", {
				timeZone: "Asia/Jakarta",
				hour: "2-digit",
				minute: "2-digit",
				second: "2-digit",
			}).format(now);
			setLiveClock(timeStr.replace(/\./g, ":"));
		};
		update();
		const interval = setInterval(update, 1000);
		return () => clearInterval(interval);
	}, []);

	// Reset state when modal opens
	useEffect(() => {
		if (isOpen) {
			setStep("CAMERA");
			setCameraError(null);
			setGpsStatus("loading");
			setCoords(null);
			setGpsErrorMsg(null);
			setCapturedImageBlob(null);
			setCapturedImageUrl(null);
			setSubmissionResult(null);

			startCamera();
			fetchGPS();
		} else {
			stopCamera();
		}
		return () => {
			stopCamera();
		};
	}, [isOpen]);

	// 1. Camera Initialization
	const stopCamera = () => {
		activeCameraSessionRef.current++;
		if (streamRef.current) {
			streamRef.current.getTracks().forEach((track) => track.stop());
			streamRef.current = null;
		}
		if (videoRef.current) {
			try {
				videoRef.current.pause();
			} catch {}
			videoRef.current.srcObject = null;
		}
	};

	const startCamera = async () => {
		const sessionId = ++activeCameraSessionRef.current;
		setCameraError(null);

		// Hentikan stream lama jika masih ada
		if (streamRef.current) {
			streamRef.current.getTracks().forEach((track) => track.stop());
			streamRef.current = null;
		}

		try {
			if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
				throw new Error(
					"Browser Anda tidak mendukung akses kamera. Silakan buka melalui Chrome atau Safari.",
				);
			}

			// Coba kamera depan (user facing mode)
			let stream: MediaStream;
			try {
				stream = await navigator.mediaDevices.getUserMedia({
					video: {
						facingMode: "user",
						width: { ideal: 1280 },
						height: { ideal: 720 },
					},
					audio: false,
				});
			} catch (frontErr) {
				// Fallback ke kamera default apapun jika facingMode 'user' ditolak
				stream = await navigator.mediaDevices.getUserMedia({
					video: true,
					audio: false,
				});
			}

			// Batalkan jika sesi sudah berganti (misal dialog ditutup atau stopCamera dipanggil)
			if (activeCameraSessionRef.current !== sessionId) {
				stream.getTracks().forEach((track) => track.stop());
				return;
			}

			streamRef.current = stream;

			if (videoRef.current) {
				const video = videoRef.current;
				video.srcObject = stream;

				const playPromise = video.play();
				if (playPromise !== undefined) {
					playPromise.catch((playErr: any) => {
						// AbortError dan NotAllowedError tidak boleh dianggap sebagai fatal camera error
						if (playErr?.name === "AbortError") {
							console.info(
								"[Camera] Play request dihentikan oleh transisi media/lifecycle (normal).",
							);
							return;
						}
						if (playErr?.name === "NotAllowedError") {
							console.warn(
								"[Camera] Autoplay dibatasi browser, menunggu interaksi pengguna.",
							);
							return;
						}
						console.warn("[Camera] Video playback warning:", playErr);
					});
				}
			}
		} catch (err: any) {
			// Jika sesi sudah tidak aktif atau AbortError, abaikan
			if (
				activeCameraSessionRef.current !== sessionId ||
				err?.name === "AbortError"
			) {
				return;
			}

			console.error("[Camera] Camera access error:", err);
			let errorMsg =
				"Izin akses kamera ditolak. Harap izinkan kamera di pengaturan browser Anda.";
			if (
				err?.name === "NotAllowedError" ||
				err?.name === "PermissionDeniedError"
			) {
				errorMsg =
					"Izin akses kamera diblokir oleh browser. Klik ikon kamera atau gembok di URL browser untuk mengizinkan kamera.";
			} else if (
				err?.name === "NotFoundError" ||
				err?.name === "DevicesNotFoundError"
			) {
				errorMsg =
					"Perangkat kamera (webcam) tidak ditemukan pada komputer/HP Anda.";
			} else if (
				err?.name === "NotReadableError" ||
				err?.name === "TrackStartError"
			) {
				errorMsg =
					"Kamera sedang dipakai oleh aplikasi lain (Zoom, Google Meet, OBS, atau tab browser lain). Tutup aplikasi tersebut lalu klik Coba Buka Kamera Lagi.";
			} else if (err?.message) {
				errorMsg = err.message;
			}

			setCameraError(errorMsg);
		}
	};

	// 1. Muat checkpoint aktif kampus
	const loadActiveCheckpoint = async () => {
		try {
			const token = getToken();
			const res = await fetch(
				`${API_URL}/attendance/checkpoint-config/active?type=${attendanceType || "kuliah"}`,
				{
					headers: token ? { Authorization: `Bearer ${token}` } : {},
				},
			);
			const json = await res.json();
			if (json?.success && json?.data?.latitude && json?.data?.longitude) {
				const cp = {
					latitude: Number(json.data.latitude),
					longitude: Number(json.data.longitude),
					radiusMeters: Number(json.data.radiusMeters || 150),
					label: json.data.label || "Kampus Nusadaya Academy Bandar Lampung",
					address:
						json.data.notes ||
						"Jl. Raden Imba Kusuma Ratu, Langkapura, Kec. Langkapura, Kota Bandar Lampung, Lampung 35116",
				};
				setCheckpoint(cp);
				return cp;
			}
		} catch (e) {
			console.info("[GPS] Checkpoint load info:", e);
		}
		return checkpoint;
	};

	// 2. Geolocation Request dari Perangkat Pengguna
	const fetchGPS = async () => {
		setGpsStatus("loading");
		setGpsErrorMsg(null);
		setDistanceMeters(null);
		setIsWithinRadius(null);

		const activeCp = (await loadActiveCheckpoint()) || checkpoint;

		// Cek ketersediaan navigator.geolocation
		if (typeof window === "undefined" || !navigator.geolocation) {
			setGpsStatus("error");
			setGpsErrorMsg(
				"Perangkat Anda tidak mendukung fitur Geolocation GPS. Harap buka melalui browser modern di smartphone/laptop Anda.",
			);
			return;
		}

		// Cek koneksi secure context (HTTPS / localhost)
		if (
			!window.isSecureContext &&
			window.location.hostname !== "localhost" &&
			window.location.hostname !== "127.0.0.1"
		) {
			setGpsStatus("error");
			setGpsErrorMsg(
				"Browser membatasi sensor GPS pada koneksi non-HTTPS. Akses sistem melalui HTTPS untuk membaca lokasi.",
			);
			return;
		}

		const queryPosition = (
			opts: PositionOptions,
		): Promise<GeolocationPosition> => {
			return new Promise((resolve, reject) => {
				navigator.geolocation.getCurrentPosition(resolve, reject, opts);
			});
		};

		// Cek permission jika didukung browser
		if (navigator.permissions && navigator.permissions.query) {
			try {
				const pStatus = await navigator.permissions.query({
					name: "geolocation",
				});
				if (pStatus.state === "denied") {
					setGpsStatus("error");
					setGpsErrorMsg(
						"Izin lokasi diblokir oleh browser. Klik ikon gembok/setelan situs di samping link URL browser untuk mengizinkan akses Lokasi perangkat Anda.",
					);
					return;
				}
			} catch {
				// Permissions query optional
			}
		}

		try {
			// Tier 1: Coba High Accuracy (Satelit GPS perangkat)
			let pos: GeolocationPosition;
			try {
				pos = await queryPosition({
					enableHighAccuracy: true,
					timeout: 8000,
					maximumAge: 10000,
				});
			} catch (tier1Err: any) {
				if (tier1Err?.code === 1) throw tier1Err;
				// Tier 2: Standard Network / Wi-Fi
				pos = await queryPosition({
					enableHighAccuracy: false,
					timeout: 10000,
					maximumAge: 30000,
				});
			}

			const lat = pos.coords.latitude;
			const lon = pos.coords.longitude;
			const acc = Math.round(pos.coords.accuracy || 15);
			const dist = calculateDistanceMeters(
				lat,
				lon,
				activeCp.latitude,
				activeCp.longitude,
			);
			const inside = dist <= activeCp.radiusMeters;

			setCoords({
				latitude: lat,
				longitude: lon,
				accuracy: acc,
				sourceLabel: "GPS Perangkat Aktif",
			});
			setDistanceMeters(dist);
			setIsWithinRadius(inside);
			setGpsStatus("success");
			setGpsErrorMsg(null);

			if (!inside) {
				toast.error(
					`Perangkat Anda berada di luar radius kampus (${dist} meter dari kampus, batas maksimal ${activeCp.radiusMeters} meter). Presensi hanya dapat dilakukan di dalam area kampus.`,
				);
			}
		} catch (err: any) {
			const errCode = err?.code;
			setGpsStatus("error");
			if (errCode === 1) {
				setGpsErrorMsg(
					"Izin lokasi ditolak oleh browser. Mohon izinkan akses lokasi pada pengaturan browser/perangkat Anda agar sistem dapat membaca posisi Anda.",
				);
			} else if (errCode === 2) {
				setGpsErrorMsg(
					"Sensor lokasi perangkat tidak dapat mendeteksi posisi Anda. Pastikan GPS/Location service pada smartphone/perangkat Anda sudah dinyalakan.",
				);
			} else if (errCode === 3) {
				setGpsErrorMsg(
					"Waktu pencarian sinyal GPS habis. Silakan coba klik Segarkan GPS di area yang tidak terhalang sinyal.",
				);
			} else {
				setGpsErrorMsg("Gagal membaca posisi GPS perangkat Anda.");
			}
		}
	};

	// 3. Capture Snapshot & Generate Watermark via HTML5 Canvas
	const handleCapture = () => {
		if (!videoRef.current || !coords) return;

		// Blokir jika perangkat berada di luar radius kampus
		if (isWithinRadius === false) {
			toast.error(
				`Presensi tidak dapat dilakukan: Posisi perangkat Anda di luar radius kampus (${distanceMeters}m dari kampus, batas maksimal ${checkpoint.radiusMeters}m).`,
			);
			return;
		}

		// Efek shutter flash
		setIsShutterActive(true);
		setTimeout(() => setIsShutterActive(false), 300);

		const video = videoRef.current;
		const canvas = document.createElement("canvas");
		const targetWidth = video.videoWidth || 1280;
		const targetHeight = video.videoHeight || 720;

		canvas.width = targetWidth;
		canvas.height = targetHeight;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		// 1. Gambar frame video langsung
		ctx.drawImage(video, 0, 0, targetWidth, targetHeight);

		// 2. Render watermark di sudut kiri bawah
		drawCheckinWatermark(ctx, {
			width: targetWidth,
			height: targetHeight,
			studentName,
			studentNim,
			coords,
			distanceMeters,
		});

		// 3. Export to Blob (image/jpeg quality 0.85)
		canvas.toBlob(
			(blob) => {
				if (blob) {
					setCapturedImageBlob(blob);
					const previewUrl = URL.createObjectURL(blob);
					setCapturedImageUrl(previewUrl);
					setStep("REVIEW");
					stopCamera();
				}
			},
			"image/jpeg",
			0.85,
		);
	};

	// 4. Retake Photo
	const handleRetake = () => {
		setCapturedImageBlob(null);
		setCapturedImageUrl(null);
		setStep("CAMERA");
		startCamera();
	};

	// 5. Submit Selfie & Location to Server
	const handleSubmit = async () => {
		if (!capturedImageBlob || !coords) return;

		// Validasi ketat geofencing: Blokir pengiriman jika di luar radius kampus
		if (isWithinRadius === false) {
			toast.error(
				`Presensi ditolak: Posisi perangkat Anda berada di luar radius kampus (${distanceMeters}m dari kampus, batas maksimal ${checkpoint.radiusMeters}m).`,
			);
			return;
		}

		setStep("SUBMITTING");
		const token = getToken();

		try {
			const formData = new FormData();
			formData.append("photo", capturedImageBlob, `selfie_${Date.now()}.jpg`);
			formData.append("latitude", coords.latitude.toString());
			formData.append("longitude", coords.longitude.toString());
			formData.append("accuracy", coords.accuracy.toString());
			formData.append("clientTimestamp", Date.now().toString());

			let endpoint = "";
			if (attendanceType === "kuliah") {
				endpoint = `${API_URL}/attendance/kuliah/selfie-checkin`;
				if (scheduleId) formData.append("scheduleId", scheduleId.toString());
			} else if (attendanceType === "piket") {
				endpoint = `${API_URL}/attendance/piket/selfie-checkin`;
				if (dutyScheduleId)
					formData.append("dutyScheduleId", dutyScheduleId.toString());
			} else if (attendanceType === "ods") {
				endpoint = `${API_URL}/attendance/ods/selfie-checkin`;
			}

			const res = await fetch(endpoint, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
				},
				body: formData,
			});

			const json = await res.json();

			if (res.ok && json.success) {
				toast.success(json.message);
				setSubmissionResult(json);
				setStep("RESULT");
				if (onSuccess) {
					onSuccess(json.data);
				}
			} else {
				setStep("REVIEW");
				toast.error(json.message || "Presensi gagal diproses");
			}
		} catch (err: any) {
			setStep("REVIEW");
			console.error("Submission error:", err);
			toast.error("Gagal mengirim presensi. Periksa koneksi internet Anda.");
		}
	};

	const gpsOk = gpsStatus === "success" && isWithinRadius;
	const gpsOut = gpsStatus === "success" && isWithinRadius === false;
	const statusText = gpsOk
		? `Lokasi sesuai, ${distanceMeters} m dari titik presensi`
		: gpsOut
			? `Di luar area presensi: ${distanceMeters} m (maks. ${checkpoint.radiusMeters} m)`
			: gpsStatus === "loading"
				? "Membaca lokasi perangkat..."
				: gpsErrorMsg || "Lokasi belum terdeteksi";
	const detailClass =
		"group border-t border-slate-200 [&_summary::-webkit-details-marker]:hidden";
	const summaryClass =
		"flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40";

	return (
		<Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
			<DialogContent
				className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border-slate-200 bg-white p-0"
				aria-describedby="selfie-checkin-desc"
			>
				<div className="flex items-start justify-between gap-3 border-b border-slate-100 py-4 pl-4 pr-14 sm:pl-6">
					<div className="min-w-0">
						<DialogTitle className="text-base font-bold text-slate-900">
							{title || "Presensi Selfie & Lokasi GPS"}
						</DialogTitle>
						<p
							id="selfie-checkin-desc"
							className="mt-0.5 text-sm text-slate-500 [overflow-wrap:anywhere]"
						>
							{subtitle ||
								"Arahkan wajah ke kamera dan pastikan GPS aktif di kampus"}
						</p>
					</div>
					<span className="shrink-0 pt-0.5 text-sm tabular-nums text-slate-500">
						{liveClock} WIB
					</span>
				</div>

				<div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
					{step === "CAMERA" && (
						<div className="space-y-4">
							{/* Video tetap ter-mount agar tidak memicu AbortError */}
							<div className="relative flex aspect-3/4 w-full items-center justify-center overflow-hidden rounded-xl bg-slate-900 sm:aspect-4/3">
								<video
									ref={videoRef}
									playsInline
									autoPlay
									muted
									className={cn(
										"h-full w-full -scale-x-100 transform object-cover",
										cameraError ? "invisible pointer-events-none" : "block",
									)}
								/>

								{cameraError && (
									<div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-white p-6 text-center">
										<h4 className="text-base font-semibold text-slate-900">
											Kamera tidak dapat diakses
										</h4>
										<p className="max-w-xs text-sm text-slate-600">
											{cameraError}
										</p>
										<Button
											type="button"
											onClick={() => startCamera()}
											variant="outline"
											className="h-11 rounded-xl text-sm"
										>
											Coba buka kamera lagi
										</Button>
									</div>
								)}

								{isShutterActive && !cameraError && (
									<div className="pointer-events-none absolute inset-0 bg-white opacity-80 transition-opacity duration-300" />
								)}

								{!cameraError && (
									<div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
										<div className="h-64 w-48 rounded-full border-2 border-dashed border-white/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] sm:h-72 sm:w-56" />
										<p className="mt-3 px-3 text-center text-sm font-medium text-white">
											Posisikan wajah di dalam lingkaran
										</p>
									</div>
								)}
							</div>

							<div className="flex items-start justify-between gap-3">
								<p
									role="status"
									className={cn(
										"min-w-0 text-sm [overflow-wrap:anywhere]",
										gpsOk
											? "text-st-selesai-fg"
											: gpsOut || gpsStatus === "error"
												? "text-st-bermasalah-fg"
												: "text-slate-600",
									)}
								>
									{statusText}
								</p>
								<Button
									type="button"
									variant="ghost"
									onClick={() => fetchGPS()}
									title="Segarkan posisi GPS perangkat"
									className="-my-2 -mr-2 h-11 shrink-0 px-3 text-sm text-[#0517B0]"
								>
									Segarkan
								</Button>
							</div>

							{gpsOut && (
								<p className="text-sm text-slate-600">
									Presensi hanya bisa dilakukan di lokasi penugasan. Dekati
									titik presensi lalu tekan Segarkan.
								</p>
							)}
							{gpsStatus === "error" && (
								<p className="text-sm text-slate-600">
									Pastikan GPS aktif dan izin lokasi di peramban sudah
									diberikan.
								</p>
							)}

							<details className={detailClass}>
								<summary className={summaryClass}>
									Detail lokasi
									<span aria-hidden="true" className="text-slate-400">
										▾
									</span>
								</summary>
								<div className="space-y-1 pb-3 text-sm text-slate-600">
									<p className="font-medium text-slate-800">
										{checkpoint.label}
									</p>
									<p>{checkpoint.address}</p>
									<p>Radius maksimal {checkpoint.radiusMeters} m</p>
									{coords && (
										<p>
											GPS perangkat: {coords.latitude.toFixed(4)},{" "}
											{coords.longitude.toFixed(4)} (±{coords.accuracy} m)
										</p>
									)}
								</div>
							</details>

							<Button
								onClick={handleCapture}
								disabled={
									!!cameraError ||
									gpsStatus !== "success" ||
									!coords ||
									isWithinRadius === false
								}
								className="h-12 w-full rounded-xl bg-primary text-base font-semibold text-white hover:bg-[#04128A] disabled:opacity-50"
							>
								{gpsOut
									? "Di luar area presensi"
									: gpsStatus === "loading"
										? "Membaca lokasi..."
										: "Ambil foto selfie"}
							</Button>
						</div>
					)}

					{step === "REVIEW" && capturedImageUrl && (
						<div className="space-y-4">
							<img
								src={capturedImageUrl}
								alt="Pratinjau selfie presensi"
								className="max-h-[380px] w-full rounded-xl border border-slate-200 bg-black object-cover"
							/>
							<p className="text-sm text-slate-600">
								Foto sudah diberi watermark: nama, lokasi, koordinat, dan waktu.
							</p>

							<details className={detailClass}>
								<summary className={summaryClass}>
									Data pada foto
									<span aria-hidden="true" className="text-slate-400">
										▾
									</span>
								</summary>
								<dl className="space-y-1 pb-3 text-sm text-slate-600 [overflow-wrap:anywhere]">
									<p>
										Mahasiswa: {studentName} ({studentNim})
									</p>
									<p>Lokasi: {checkpoint.label}</p>
									<p>
										GPS: {coords?.latitude.toFixed(6)},{" "}
										{coords?.longitude.toFixed(6)} (±{coords?.accuracy} m)
									</p>
									<p>
										Jarak: {distanceMeters} m (batas {checkpoint.radiusMeters}{" "}
										m)
									</p>
									<p>Waktu: {liveClock} WIB</p>
								</dl>
							</details>

							<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
								<Button
									type="button"
									onClick={handleSubmit}
									disabled={isWithinRadius === false}
									className="h-12 rounded-xl bg-primary text-base font-semibold text-white hover:bg-[#04128A] disabled:opacity-50 sm:order-2"
								>
									Kirim presensi
								</Button>
								<Button
									type="button"
									variant="outline"
									onClick={handleRetake}
									className="h-12 rounded-xl border-slate-300 text-sm font-medium text-slate-700 sm:order-1"
								>
									Ambil ulang
								</Button>
							</div>
						</div>
					)}

					{step === "SUBMITTING" && (
						<div className="space-y-2 py-16 text-center" role="status">
							<Loader2 className="mx-auto size-6 animate-spin text-slate-500 motion-reduce:animate-none" />
							<h4 className="text-base font-semibold text-slate-900">
								Mengirim presensi...
							</h4>
							<p className="mx-auto max-w-xs text-sm text-slate-500">
								Foto dan lokasi Anda sedang diperiksa.
							</p>
						</div>
					)}

					{step === "RESULT" && submissionResult && (
						<div className="space-y-4 py-4 text-center">
							<div className="space-y-1.5">
								<h3 className="text-lg font-semibold text-slate-900">
									Presensi terkirim
								</h3>
								<p className="mx-auto max-w-sm text-sm text-slate-600">
									{submissionResult.message}
								</p>
								{submissionResult.data?.distance !== undefined && (
									<p className="text-sm text-slate-500">
										Jarak ke titik {submissionResult.data.distance} m
										{submissionResult.data.isWithinRadius
											? ""
											: " (menunggu verifikasi)"}
									</p>
								)}
							</div>
							<Button
								onClick={onClose}
								className="h-12 w-full rounded-xl bg-primary text-base font-semibold text-white hover:bg-[#04128A]"
							>
								Selesai
							</Button>
						</div>
					)}
				</div>
			</DialogContent>
		</Dialog>
	);
}
