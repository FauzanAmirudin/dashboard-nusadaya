"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
	AlertCircle,
	Building,
	FileText,
	GraduationCap,
	HeartPulse,
	Home,
	Languages,
	Loader2,
	Plane,
	ShieldCheck,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FilePreviewDialog } from "@/components/panels/finance/FilePreviewDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRealtime } from "@/hooks/useRealtime";
import { API_URL, authFetch, getToken } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";
import { openDocumentReview } from "@/utils/document-review";
import { getFinancePaymentStatus } from "@/utils/panel-logic";
import {
	formatRupiah,
	type StageItemProps,
	TahapPembayaran,
} from "./TahapPembayaran";

interface Promises {
	janjiTahap2: string;
	janjiTahap2Nominal: number;
	janjiTahap2Notes: string;
	janjiTahap3: string;
	janjiTahap3Nominal: number;
	janjiTahap3Notes: string;
}

/** Total biaya, DP, dan janji bayar dari data { paymentPlan, finance } */
function readScheme(source: any) {
	const plan = source?.paymentPlan;
	const finance = source?.finance;
	const total =
		plan?.totalBiaya > 0
			? plan.totalBiaya
			: finance?.totalBiayaPendidikan > 0
				? finance.totalBiayaPendidikan
				: 0;
	const dp =
		plan?.totalDp > 0
			? plan.totalDp
			: plan?.pendaftaranDp > 0
				? plan.pendaftaranDp
				: Number(finance?.registrasiNominal) || 0;
	const day = (value: unknown) => (value ? String(value).slice(0, 10) : "");
	const promises: Promises = {
		janjiTahap2: day(plan?.janjiTahap2),
		janjiTahap2Nominal: plan?.janjiTahap2Nominal || 0,
		janjiTahap2Notes: plan?.janjiTahap2Notes || "",
		janjiTahap3: day(plan?.janjiTahap3),
		janjiTahap3Nominal: plan?.janjiTahap3Nominal || 0,
		janjiTahap3Notes: plan?.janjiTahap3Notes || "",
	};
	return {
		total: Number(total),
		dp: Number(dp),
		promises,
		updatedAt: (plan?.updatedAt
			? new Date(plan.updatedAt).toISOString()
			: undefined) as string | undefined,
	};
}

interface TabSkemaKeuanganProps {
	studentId: number;
	pmbData: any;
	canEdit: boolean;
	onUpdate: () => void;
}

export function TabSkemaKeuangan({
	studentId,
	pmbData,
	canEdit,
	onUpdate,
}: TabSkemaKeuanganProps) {
	const queryClient = useQueryClient();
	const { user } = useAuthStore();
	const [isSaving, setIsSaving] = useState(false);
	const [isEditing, setIsEditing] = useState(false);
	const [inputWarning, setInputWarning] = useState<string | null>(null);

	const [financeDetail, setFinanceDetail] = useState<any>(null);

	// Nilai server: hasil ambil terbaru menang atas data bawaan dari panel induk
	const server = readScheme(financeDetail ?? pmbData);

	const [totalBiaya, setTotalBiaya] = useState<number>(server.total);
	const [pendaftaranDp, setPendaftaranDp] = useState<number>(server.dp);
	const [promises, setPromises] = useState<Promises>(server.promises);
	/** Keadaan saat tombol Edit ditekan: dasar untuk mengirim yang berubah saja */
	const baseRef = useRef(server);
	const promiseKey = JSON.stringify(server.promises);

	useEffect(() => {
		if (isEditing) return;
		setTotalBiaya(server.total);
		setPendaftaranDp(server.dp);
		setPromises(JSON.parse(promiseKey));
	}, [isEditing, server.total, server.dp, promiseKey]);
	const [dpWarning, setDpWarning] = useState<string | null>(null);
	const [programDefaults, setProgramDefaults] = useState<any[]>([]);
	const [previewModal, setPreviewModal] = useState<{
		open: boolean;
		fileUrl: string | null;
		title: string;
	}>({ open: false, fileUrl: null, title: "" });

	const fetchProgramDefaults = async () => {
		try {
			const res = await fetch(`${API_URL}/settings/program-fee-defaults`, {
				headers: { Authorization: `Bearer ${getToken()}` },
			});
			if (res.ok) {
				const json = await res.json();
				if (json.success) setProgramDefaults(json.data || []);
			}
		} catch (e) {
			console.error("Failed to fetch program defaults", e);
		}
	};

	const fetchFinanceData = async () => {
		try {
			const res = await authFetch(`/finance/student/${studentId}`, {
				cache: "no-store",
			});
			if (res.ok) {
				const json = await res.json();
				if (json.success && json.data) {
					setFinanceDetail(json.data);
				}
			}
		} catch (error) {
			console.error("Failed to fetch finance tracking data", error);
		}
	};

	useEffect(() => {
		fetchFinanceData();
		fetchProgramDefaults();
	}, [studentId]);

	useRealtime(fetchFinanceData, { studentId });

	const handleTotalBiayaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const rawValue = e.target.value;
		// Hanya ambil digit angka 0-9
		const digitsOnly = rawValue.replace(/[^0-9]/g, "");

		if (digitsOnly.length > 9) {
			toast.warning("Maksimal 9 digit angka (maks. Rp 999.999.999)");
			setInputWarning("Input dibatasi maksimal 9 digit (maks. Rp 999.999.999)");
			const trimmed = digitsOnly.slice(0, 9);
			setTotalBiaya(Number(trimmed) || 0);
			return;
		}

		if (rawValue !== digitsOnly && /[^0-9]/.test(rawValue)) {
			toast.warning("Hanya angka (bilangan bulat) yang diperbolehkan");
			setInputWarning("Hanya menerima input angka bilangan bulat (integer)");
		} else {
			setInputWarning(null);
		}

		if (digitsOnly === "") {
			setTotalBiaya(0);
		} else {
			setTotalBiaya(parseInt(digitsOnly, 10) || 0);
		}
	};
	const handleDpChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const rawValue = e.target.value;
		const digitsOnly = rawValue.replace(/[^0-9]/g, "");

		if (digitsOnly.length > 9) {
			toast.warning("Maksimal 9 digit angka (maks. Rp 999.999.999)");
			setDpWarning("Input dibatasi maksimal 9 digit (maks. Rp 999.999.999)");
			const trimmed = digitsOnly.slice(0, 9);
			setPendaftaranDp(Number(trimmed) || 0);
			return;
		}

		if (rawValue !== digitsOnly && /[^0-9]/.test(rawValue)) {
			toast.warning("Hanya angka (bilangan bulat) yang diperbolehkan");
			setDpWarning("Hanya menerima input angka bilangan bulat (integer)");
		} else {
			setDpWarning(null);
		}

		if (digitsOnly === "") {
			setPendaftaranDp(0);
		} else {
			setPendaftaranDp(parseInt(digitsOnly, 10) || 0);
		}
	};

	const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (
			e.key === "-" ||
			e.key === "+" ||
			e.key === "e" ||
			e.key === "E" ||
			e.key === "." ||
			e.key === ","
		) {
			e.preventDefault();
			toast.warning(
				"Hanya angka (integer) tanpa titik/koma/minus yang diperbolehkan",
			);
			setInputWarning(
				"Hanya angka bilangan bulat tanpa minus, titik, atau koma",
			);
		}
	};

	const handleSaveTotalBiaya = async () => {
		if (!canEdit) return;
		if (!Number.isInteger(Number(totalBiaya)) || totalBiaya < 0) {
			toast.error(
				"Total Biaya Pendidikan harus berupa bilangan bulat (integer)",
			);
			return;
		}
		if (totalBiaya > 999_999_999) {
			toast.error("Total Biaya Pendidikan maksimal 9 digit (Rp 999.999.999)");
			return;
		}
		if (!Number.isInteger(Number(pendaftaranDp)) || pendaftaranDp < 0) {
			toast.error(
				"Nominal DP Pendaftaran harus berupa bilangan bulat (integer)",
			);
			return;
		}
		if (pendaftaranDp > 999_999_999) {
			toast.error("Nominal DP Pendaftaran maksimal 9 digit (Rp 999.999.999)");
			return;
		}
		if (totalBiaya > 0 && pendaftaranDp > totalBiaya) {
			toast.error(
				`Nominal DP Pendaftaran (${formatRupiah(pendaftaranDp)}) tidak boleh melebihi Total Biaya Pendidikan (${formatRupiah(totalBiaya)}).`,
				{ duration: 5000 },
			);
			return;
		}
		const base = baseRef.current;
		const changes: Record<string, unknown> = {};
		const total = Math.max(0, Math.floor(Number(totalBiaya)) || 0);
		const dp = Math.max(0, Math.floor(Number(pendaftaranDp)) || 0);
		if (total !== base.total) changes.totalBiaya = total;
		if (dp !== base.dp) {
			changes.pendaftaranDp = dp;
			changes.totalDp = dp;
		}
		for (const key of Object.keys(promises) as (keyof Promises)[]) {
			if (promises[key] !== base.promises[key]) changes[key] = promises[key];
		}
		if (Object.keys(changes).length === 0) {
			setIsEditing(false);
			return;
		}

		setIsSaving(true);
		try {
			const res = await authFetch(`/students/${studentId}/pmb/payment-plan`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					...changes,
					...(base.updatedAt ? { expectedUpdatedAt: base.updatedAt } : {}),
				}),
			});
			if (res.ok) {
				toast.success(
					"Total Biaya & DP Pendaftaran berhasil disimpan & tersinkronisasi ke Panel Finance",
				);
				setIsEditing(false);
				setInputWarning(null);
				fetchFinanceData();
				onUpdate();
				queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
				queryClient.invalidateQueries({ queryKey: ["students-list"] });
				queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
			} else {
				const json = await res.json().catch(() => null);
				toast.error(json?.message || "Gagal menyimpan Total Biaya Pendidikan", {
					duration: 6000,
				});
				// Data di server sudah berbeda: tutup form dan tampilkan yang terbaru
				if (res.status === 409) {
					setIsEditing(false);
					fetchFinanceData();
					onUpdate();
				}
			}
		} catch (error) {
			toast.error("Terjadi kesalahan jaringan");
		} finally {
			setIsSaving(false);
		}
	};

	const handleCancelEdit = () => {
		setInputWarning(null);
		setDpWarning(null);
		setIsEditing(false);
	};

	const latest = financeDetail ?? pmbData;
	const dpPaid = Boolean(
		latest?.finance?.registrasiStatus || latest?.paymentPlan?.statusDp,
	);
	const dpLocked = dpPaid && !hasRole(user, "finance", "superadmin");

	const financeState = financeDetail?.finance || {};
	const customFields = financeDetail?.customFields || [];
	// Gunakan pmbData dari parent sebagai Single Source of Truth agar reaktif saat diubah di Tab Data Tambahan
	const rumahJuangAktif =
		pmbData?.rumahJuang ?? financeDetail?.rumahJuangAktif ?? false;

	const isDanaTalangan = financeState?.metodePembayaran === "dana_talangan";
	const isDanaMandiri = financeState?.metodePembayaran === "mandiri";
	const { kontrakDitalangi } = getFinancePaymentStatus(financeState);

	// DP bisa dicicil di antrean Finance
	const dpPayments: {
		nominal: number;
		paidDate: string;
		proofUrl: string | null;
	}[] = financeDetail?.dpPayments ?? [];
	const dpMasuk = dpPayments.reduce((sum, p) => sum + p.nominal, 0);
	const dpNominal =
		financeState?.termin1?.nominal ?? (financeState?.registrasiNominal || 0);
	const dpLunas = Boolean(
		financeState?.termin1?.status ?? financeState?.registrasiStatus,
	);

	const renderStage = (stage: StageItemProps) => (
		<TahapPembayaran studentId={studentId} {...stage} />
	);

	const renderTambahan = (
		_icon: React.ReactNode,
		title: string,
		nominal: number,
		isPaid: boolean,
	) => (
		<div
			className={`flex items-center justify-between gap-3 rounded-lg border p-4 ${isPaid ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200 bg-white"}`}
		>
			<div className="min-w-0">
				<h4 className="text-sm font-semibold text-slate-900">{title}</h4>
				<p className="mt-0.5 font-mono text-sm font-bold text-slate-700">
					{formatRupiah(nominal)}
				</p>
			</div>
			<span
				className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${isPaid ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}
			>
				{isPaid ? "Lunas" : "Belum lunas"}
			</span>
		</div>
	);

	return (
		<div className="w-full space-y-6">
			{/* 1. Biaya & DP pendaftaran (diisi PMB) */}
			<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
					<div className="min-w-0">
						<h3 className="text-sm sm:text-base font-bold text-slate-900">
							Biaya pendidikan & DP pendaftaran
						</h3>
						<p className="text-xs text-slate-500 mt-0.5">
							Diisi PMB, otomatis tersambung ke Panel Finance.
						</p>
					</div>
					{canEdit && (
						<div className="flex items-center gap-2">
							{!isEditing ? (
								<Button
									onClick={() => {
										baseRef.current = server;
										setIsEditing(true);
									}}
									variant="outline"
									className="h-10 border-blue-200 text-[#0517B0] hover:bg-blue-50 text-sm font-semibold"
								>
									Edit biaya
								</Button>
							) : (
								<>
									<Button
										variant="outline"
										onClick={handleCancelEdit}
										disabled={isSaving}
										className="h-10 text-sm"
									>
										Batal
									</Button>
									<Button
										onClick={handleSaveTotalBiaya}
										disabled={isSaving}
										className="h-10 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold gap-1.5"
									>
										{isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
										Simpan
									</Button>
								</>
							)}
						</div>
					)}
				</div>
				<div className="grid gap-6 p-4 sm:p-6 md:grid-cols-2">
					{/* Total biaya */}
					<div className="space-y-2">
						{(() => {
							const currentSubProgram = pmbData?.subProgram || "";
							const defaultFeeObj = programDefaults.find(
								(p) =>
									p.subProgram?.toLowerCase() ===
									currentSubProgram.toLowerCase(),
							);
							const defaultTotalBiaya = defaultFeeObj?.defaultTotalBiaya ?? 0;
							const hasMismatch =
								totalBiaya > 0 &&
								defaultTotalBiaya > 0 &&
								totalBiaya !== defaultTotalBiaya;

							return (
								<>
									<div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
										<Label className="text-xs font-bold text-slate-800 block">
											Total Biaya Pendidikan Keseluruhan (Rp) *
										</Label>
										{defaultTotalBiaya > 0 && (
											<Badge
												variant="outline"
												className="text-[10px] bg-blue-50 text-blue-700 border-blue-200"
											>
												Pagu Default: {formatRupiah(defaultTotalBiaya)}
											</Badge>
										)}
									</div>

									<div className="relative">
										<span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
											Rp
										</span>
										<Input
											type="text"
											inputMode="numeric"
											pattern="[0-9]*"
											maxLength={9}
											disabled={!isEditing || !canEdit}
											value={totalBiaya === 0 || !totalBiaya ? "" : totalBiaya}
											onKeyDown={handleKeyDown}
											onChange={handleTotalBiayaChange}
											className={`pl-9 font-bold text-base bg-white h-11 border-slate-300 focus:border-[#0517B0] disabled:bg-slate-100 disabled:text-slate-700 ${
												inputWarning
													? "border-amber-400 ring-1 ring-amber-300"
													: ""
											}`}
											placeholder="Belum diinputkan (Contoh: 25000000)"
										/>
									</div>

									{hasMismatch && (
										<div className="flex items-center justify-between text-xs font-medium text-amber-800 bg-amber-50 p-2 rounded-lg border border-amber-200 mt-2">
											<div className="flex items-center gap-1.5">
												<AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
												<span>
													Nilai berbeda dari pagu standar program (
													{formatRupiah(defaultTotalBiaya)})
												</span>
											</div>
											{isEditing && (
												<Button
													type="button"
													variant="ghost"
													size="sm"
													onClick={() => setTotalBiaya(defaultTotalBiaya)}
													className="h-6 text-[11px] text-amber-900 underline hover:bg-amber-100 font-semibold"
												>
													Gunakan Standar
												</Button>
											)}
										</div>
									)}
								</>
							);
						})()}
						{inputWarning && (
							<div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200 mt-1.5 animate-in fade-in">
								<AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
								<span>{inputWarning}</span>
							</div>
						)}
						<p className="text-xs text-slate-500">
							Terbilang:{" "}
							{totalBiaya > 0
								? formatRupiah(totalBiaya)
								: "Belum ada biaya terinput"}
						</p>
					</div>

					{/* DP pendaftaran */}
					<div className="space-y-2">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<Label className="text-xs font-bold text-slate-800">
								Nominal DP pendaftaran (Rp)
							</Label>
							{financeState?.registrasiStatus ||
							pmbData?.paymentPlan?.statusDp ? (
								<span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
									Lunas
								</span>
							) : (
								<span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
									Menunggu verifikasi Finance
								</span>
							)}
						</div>
						<div className="relative">
							<span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
								Rp
							</span>
							<Input
								type="text"
								inputMode="numeric"
								pattern="[0-9]*"
								maxLength={9}
								disabled={!isEditing || !canEdit || dpLocked}
								value={
									pendaftaranDp === 0 || !pendaftaranDp ? "" : pendaftaranDp
								}
								onKeyDown={handleKeyDown}
								onChange={handleDpChange}
								className={`pl-9 font-bold text-base bg-white h-11 border-slate-300 focus:border-[#0517B0] disabled:bg-slate-100 disabled:text-slate-700 ${
									dpWarning ? "border-amber-400 ring-1 ring-amber-300" : ""
								}`}
								placeholder="Nominal DP (Contoh: 3000000)"
							/>
						</div>

						{dpLocked && (
							<p className="text-xs text-slate-500">
								DP sudah diverifikasi lunas. Perubahan nominal hanya oleh
								Finance.
							</p>
						)}

						{dpWarning && (
							<div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200 mt-1.5 animate-in fade-in">
								<AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
								<span>{dpWarning}</span>
							</div>
						)}

						{totalBiaya > 0 && pendaftaranDp > totalBiaya && (
							<div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 bg-rose-50 p-2 rounded-lg border border-rose-200 mt-1.5 animate-in fade-in">
								<AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
								<span>
									Peringatan: DP Pendaftaran ({formatRupiah(pendaftaranDp)})
									melebihi Total Biaya ({formatRupiah(totalBiaya)})
								</span>
							</div>
						)}
						<p className="text-xs text-slate-500">
							Terbilang:{" "}
							{pendaftaranDp > 0
								? formatRupiah(pendaftaranDp)
								: "Belum ada DP ditentukan"}
						</p>
					</div>
				</div>
			</section>

			{/* Janji pembayaran bertahap */}
			<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
				<div className="border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
					<h3 className="text-sm sm:text-base font-bold text-slate-900">
						Janji pembayaran tahap 2 & 3
					</h3>
					<p className="text-xs text-slate-500 mt-0.5">
						Disimpan bersama tombol Simpan pada bagian biaya di atas.
					</p>
				</div>
				<div className="grid gap-6 p-4 sm:p-6 md:grid-cols-2">
					{([2, 3] as const).map((stage) => {
						const dateKey = `janjiTahap${stage}` as const;
						const nominalKey = `janjiTahap${stage}Nominal` as const;
						const notesKey = `janjiTahap${stage}Notes` as const;
						const locked = !isEditing || !canEdit;
						return (
							<div key={stage} className="space-y-2">
								<h4 className="text-sm font-bold text-slate-700">
									Tahap {stage}
								</h4>
								<Label className="text-xs text-slate-600" htmlFor={dateKey}>
									Tanggal janji bayar
								</Label>
								<Input
									id={dateKey}
									type="date"
									disabled={locked}
									value={promises[dateKey]}
									onChange={(e) =>
										setPromises((p) => ({ ...p, [dateKey]: e.target.value }))
									}
								/>
								<Label className="text-xs text-slate-600" htmlFor={nominalKey}>
									Nominal (Rp)
								</Label>
								<Input
									id={nominalKey}
									type="text"
									inputMode="numeric"
									maxLength={9}
									disabled={locked}
									value={promises[nominalKey] || ""}
									onChange={(e) => {
										const digits = e.target.value.replace(/[^0-9]/g, "");
										setPromises((p) => ({
											...p,
											[nominalKey]: Number(digits.slice(0, 9)) || 0,
										}));
									}}
								/>
								<Label className="text-xs text-slate-600" htmlFor={notesKey}>
									Catatan
								</Label>
								<Input
									id={notesKey}
									disabled={locked}
									value={promises[notesKey]}
									onChange={(e) =>
										setPromises((p) => ({ ...p, [notesKey]: e.target.value }))
									}
								/>
							</div>
						);
					})}
				</div>
			</section>

			{/* 2. Rincian pembayaran (hanya baca, dari Finance) */}
			<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
					<div className="min-w-0">
						<h3 className="text-sm sm:text-base font-bold text-slate-900">
							Rincian pembayaran
						</h3>
						<p className="text-xs text-slate-500 mt-0.5">
							Data dari Panel Finance (hanya baca).
						</p>
					</div>
				</div>
				<div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-2">
					<div className="space-y-3">
						<h4 className="text-sm font-bold text-slate-700">
							Registrasi awal
						</h4>
						{renderStage({
							title: "1. Registrasi Awal (DP Masuk)",
							nominal: dpNominal,
							desc: "Pendaftaran masuk awal & syarat clearance NIM",
							status: dpLunas || (dpMasuk > 0 ? "SEBAGIAN" : false),
							progress: {
								paid: dpMasuk,
								total: dpNominal,
								percentage:
									dpNominal > 0 ? Math.round((dpMasuk / dpNominal) * 100) : 0,
							},
							subDetails: dpPayments.map((p, i) => ({
								label: `Pembayaran ke-${i + 1}`,
								nominal: p.nominal,
								paidDate: p.paidDate,
								buktiBayarUrl: p.proofUrl,
							})),
							paidDate:
								financeState?.termin1?.paidDate ??
								financeState?.registrasiPaidDate,
							buktiBayarUrl:
								financeState?.termin1?.buktiBayarUrl ??
								financeState?.registrasiBuktiBayarUrl,
						})}
					</div>

					<div className="space-y-3">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h4 className="text-sm font-bold text-slate-700">
								Pembayaran lanjutan
							</h4>
							<span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-[#0517B0]">
								{financeState?.metodePembayaran === "mandiri"
									? "Dana Mandiri"
									: financeState?.metodePembayaran === "dana_talangan"
										? financeState?.talanganTipe === "1_tahap"
											? "Dana Talangan (1 Tahap)"
											: "Dana Talangan (2 Tahap)"
										: "Belum ditentukan"}
							</span>
						</div>
						<div className="space-y-3">
							{!financeState?.metodePembayaran ? (
								<div className="text-sm text-slate-600 text-center py-6 rounded-lg bg-slate-50 border border-dashed border-slate-300">
									Metode pembayaran lanjutan belum dipilih oleh Finance.
								</div>
							) : (
								<>
									{/* 2. Cicilan Biaya Pendidikan Semester 1 */}
									{(() => {
										const t2 = financeState?.termin2;
										const sem1Installments =
											t2?.installments ||
											financeDetail?.semesters?.find(
												(s: any) => s.semesterNumber === 1,
											)?.installments ||
											[];
										const sem1PaidList = sem1Installments
											.filter(
												(i: any) =>
													i.status === "LUNAS" ||
													(i.nominalPaid && i.nominalPaid > 0),
											)
											.map((i: any) => ({
												label: i.installmentMonth
													? `Cicilan ${i.installmentMonth}`
													: `Cicilan Ke-${i.installmentNumber}`,
												nominal: i.nominalPaid || 0,
												paidDate: i.paymentDate,
												buktiBayarUrl: i.buktiBayarUrl,
											}));

										const totalPaid =
											t2?.totalPaid ??
											sem1PaidList.reduce(
												(sum: number, i: any) => sum + i.nominal,
												0,
											);
										const nominal =
											t2?.nominal ??
											(financeState?.mandiriSemesterNominal || 0);
										const percentage =
											nominal > 0 ? Math.round((totalPaid / nominal) * 100) : 0;
										const statusString =
											t2?.statusString ??
											(financeState?.mandiriSemesterStatus
												? "LUNAS"
												: totalPaid > 0
													? "SEBAGIAN"
													: "BELUM_BAYAR");

										return renderStage({
											title:
												isDanaTalangan && financeState?.t1SemesterStatus
													? "2. Cicilan Biaya Pendidikan Semester 1 (Ditalangi)"
													: "2. Cicilan Biaya Pendidikan Semester 1",
											nominal,
											desc: "Biaya perkuliahan berjalan (cicilan bulanan)",
											status: statusString,
											statusBadgeLabel:
												statusString === "SEBAGIAN"
													? `Sebagian (${percentage}%)`
													: undefined,
											buktiBayarUrl:
												t2?.buktiBayarUrl ??
												financeState?.mandiriSemesterBuktiBayarUrl,
											progress: {
												paid: totalPaid,
												total: nominal,
												percentage,
											},
											subDetails: sem1PaidList,
										});
									})()}

									{/* 3. Kontrak Magang / Suhan (bila dibayar sendiri) */}
									{!kontrakDitalangi &&
										(() => {
											const t3 = financeState?.termin3;
											const isKontrak = Boolean(
												t3?.kontrakStatus ??
													financeState?.kontrakMagangStatus ??
													financeState?.mandiriInterviewStatus,
											);
											const isSuhan = Boolean(
												t3?.suhanStatus ?? financeState?.suhanStatus,
											);
											const isAllPaid = Boolean(
												t3?.isLunas ?? (isKontrak && isSuhan),
											);

											let statusStr: "LUNAS" | "SEBAGIAN" | "BELUM_BAYAR" =
												"BELUM_BAYAR";
											let badgeLabel: string | undefined;
											if (isAllPaid) {
												statusStr = "LUNAS";
											} else if (isKontrak && !isSuhan) {
												statusStr = "SEBAGIAN";
												badgeLabel = "Kontrak Siap";
											} else if (isSuhan && !isKontrak) {
												statusStr = "SEBAGIAN";
												badgeLabel = "Suhan Siap";
											}

											return renderStage({
												title: "3. Kontrak Magang / Suhan",
												nominal:
													t3?.nominal ??
													(financeState?.mandiriInterviewNominal || 0),
												desc: "Biaya turun kontrak kerja & izin Suhan",
												status: statusStr,
												statusBadgeLabel: badgeLabel,
												buktiBayarUrl:
													t3?.kontrakBuktiBayarUrl ??
													t3?.buktiBayarUrl ??
													financeState?.kontrakMagangBuktiBayarUrl ??
													financeState?.mandiriInterviewBuktiBayarUrl,
												secondaryBuktiUrl:
													t3?.suhanBuktiBayarUrl ??
													financeState?.suhanBuktiBayarUrl,
												secondaryBuktiLabel: "Bukti Suhan",
											});
										})()}

									{/* 4. Penempatan Magang / Keberangkatan */}
									{isDanaMandiri &&
										(() => {
											const t4 = financeState?.termin4;
											const isPaid = Boolean(
												t4?.status ?? financeState?.mandiriKeberangkatanStatus,
											);
											return renderStage({
												title: "4. Penempatan Magang / Keberangkatan",
												nominal:
													t4?.nominal ??
													(financeState?.mandiriKeberangkatanNominal || 0),
												desc: "Tahap akhir penempatan & visa magang",
												status: isPaid ? "LUNAS" : "BELUM_BAYAR",
												buktiBayarUrl:
													t4?.buktiBayarUrl ??
													financeState?.mandiriKeberangkatanBuktiBayarUrl,
												paidDate:
													t4?.paidDate ??
													financeState?.mandiriKeberangkatanPaidDate,
											});
										})()}
									{isDanaTalangan &&
										(() => {
											const isTalanganSatuTahap =
												financeState?.talanganTipe === "1_tahap";
											if (isTalanganSatuTahap) {
												const t2Status = Boolean(
													financeState?.t2KeberangkatanStatus,
												);
												const t2Nominal =
													financeState?.talanganTotalPengajuan ||
													financeState?.t2KeberangkatanNominal ||
													0;
												return renderStage({
													title:
														"Talangan 1 Tahap — Penempatan Magang / Keberangkatan",
													nominal: t2Nominal,
													desc: "Talangan penuh visa & penempatan keberangkatan magang (100% plafon)",
													status: t2Status ? "LUNAS" : "BELUM_BAYAR",
													buktiBayarUrl:
														financeState?.t2KeberangkatanBuktiBayarUrl,
												});
											}

											const semesterDitalangi = Boolean(
												financeState?.t1SemesterStatus,
											);
											const t1Status = Boolean(financeState?.t1InterviewStatus);
											const t2Status = Boolean(
												financeState?.t2KeberangkatanStatus,
											);

											return (
												<>
													{renderStage({
														title: semesterDitalangi
															? "Talangan Tahap 1 — Kontrak Magang/Suhan & Semester 1"
															: "Talangan Tahap 1 — Kontrak Magang/Suhan",
														nominal:
															(financeState.t1InterviewNominal || 0) +
															(semesterDitalangi
																? financeState.t1SemesterNominalTotal || 0
																: 0),
														desc: "Talangan kontrak kerja magang",
														status: t1Status ? "LUNAS" : "BELUM_BAYAR",
														buktiBayarUrl:
															financeState?.t1InterviewBuktiBayarUrl,
													})}
													{renderStage({
														title:
															"Talangan Tahap 2 — Penempatan Magang / Keberangkatan",
														nominal: financeState.t2KeberangkatanNominal || 0,
														desc: "Talangan visa & tiket keberangkatan magang",
														status: t2Status ? "LUNAS" : "BELUM_BAYAR",
														buktiBayarUrl:
															financeState?.t2KeberangkatanBuktiBayarUrl,
													})}
												</>
											);
										})()}
								</>
							)}
						</div>
					</div>
				</div>
			</section>

			{/* 3. Biaya tambahan (hanya baca) */}
			<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
					<div className="min-w-0">
						<h3 className="text-sm sm:text-base font-bold text-slate-900">
							Biaya tambahan
						</h3>
						<p className="text-xs text-slate-500 mt-0.5">
							Data dari Panel Finance (hanya baca).
						</p>
					</div>
				</div>
				<div className="p-4 sm:p-6">
					<div className="grid grid-cols-1 gap-3 md:grid-cols-2">
						{/* Biaya Tambahan Tetap */}
						{isDanaTalangan &&
							renderTambahan(
								<Building className="w-5 h-5" />,
								"Administrasi Dana Talangan",
								financeState?.adminTalaganNominal || 0,
								!!financeState?.adminTalaganStatus,
							)}

						{renderTambahan(
							<Languages className="w-5 h-5" />,
							"Sertifikasi Bahasa",
							financeState?.toeicNominal || 0,
							!!financeState?.toeicStatus,
						)}

						{renderTambahan(
							<Plane className="w-5 h-5" />,
							"Passport",
							financeState?.pasporNominal || 0,
							!!financeState?.pasporStatus,
						)}

						{rumahJuangAktif &&
							renderTambahan(
								<Home className="w-5 h-5" />,
								"Rumah Juang",
								financeState?.rumahJuangNominal || 0,
								!!financeState?.rumahJuangStatus,
							)}

						{/* Custom Fields (Biaya Tambahan Dinamis) */}
						{customFields
							.filter((cf: any) => cf.fieldType === "biaya_tambahan")
							.map((cf: any, i: number) => (
								<div key={cf.id || i}>
									{renderTambahan(
										<FileText className="w-5 h-5" />,
										cf.label,
										cf.nominal || 0,
										!!cf.status,
									)}
								</div>
							))}
					</div>
					{!isDanaTalangan && !rumahJuangAktif && customFields.length === 0 && (
						<p className="text-xs text-slate-500 mt-3">
							Hanya biaya Sertifikasi Bahasa dan Passport yang aktif.
						</p>
					)}
				</div>
			</section>

			{/* Modal Pratinjau Bukti Pembayaran */}
			<FilePreviewDialog
				open={previewModal.open}
				onOpenChange={(open) => setPreviewModal((prev) => ({ ...prev, open }))}
				fileUrl={previewModal.fileUrl}
				title={previewModal.title}
			/>
		</div>
	);
}
