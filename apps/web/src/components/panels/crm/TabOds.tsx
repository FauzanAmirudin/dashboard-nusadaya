"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { ODS_TOTAL } from "@/utils/panel-logic";
import { OdsTriDharma } from "./OdsTriDharma";

interface TabOdsProps {
	studentId: number;
	crmState: any;
	canEdit: boolean;
	fetchCrmData: () => void;
	onUpdate: () => void;
	onUpdateField?: (field: string, value: any) => void;
}

export function TabOds({
	studentId,
	crmState,
	canEdit,
	fetchCrmData,
	onUpdate,
	onUpdateField,
}: TabOdsProps) {
	const { token } = useAuthStore();
	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
	const crm = crmState?.crm;
	const [isLoading, setIsLoading] = useState(false);
	const [isEditing, setIsEditing] = useState(false);

	const defaultOds = Array(ODS_TOTAL).fill({
		date: "",
		industry: "",
		isDone: false,
	});
	const [odsData, setOdsData] = useState<any[]>(defaultOds);

	// Real-time tracking of uploaded reports per session (1..ODS_TOTAL)
	const [reportsCountMap, setReportsCountMap] = useState<
		Record<number, number>
	>(
		Object.fromEntries(
			Array.from({ length: ODS_TOTAL }, (_, i) => [
				i + 1,
				crm?.[`isOds${i + 1}Report`] ? 1 : 0,
			]),
		),
	);

	useEffect(() => {
		if (crm?.odsDetails) {
			try {
				let parsed = crm.odsDetails;
				if (typeof parsed === "string") {
					parsed = JSON.parse(parsed);
				}
				if (Array.isArray(parsed) && parsed.length > 0) {
					const populated = [...parsed];
					while (populated.length < ODS_TOTAL) {
						populated.push({ date: "", industry: "", isDone: false });
					}
					setOdsData(populated.slice(0, ODS_TOTAL));
				}
			} catch (e) {
				console.error("Failed to parse odsDetails", e);
			}
		}
	}, [crm]);

	const completedOdsCount = odsData.filter((o: any) =>
		Boolean(o.isDone),
	).length;
	const isAllOdsDone = completedOdsCount === ODS_TOTAL;

	const handleSaveOds = async () => {
		if (!canEdit) return;
		setIsLoading(true);
		try {
			for (let i = 0; i < ODS_TOTAL; i++) {
				const isDone = Boolean(odsData[i]?.isDone);
				onUpdateField?.(`isOds${i + 1}Report`, isDone);
			}
			onUpdateField?.("odsDetails", odsData);

			const { error } = await api.students[studentId.toString()].crm.patch({
				odsDetails: odsData,
			});
			if (error) throw new Error("Gagal menyimpan ODS");
			toast.success("Data Pelaksanaan ODS berhasil disimpan");
			setIsEditing(false);
			fetchCrmData();
			onUpdate();
		} catch (error) {
			toast.error("Terjadi kesalahan saat menyimpan ODS");
		} finally {
			setIsLoading(false);
		}
	};

	const handleQuickToggleDone = async (index: number, isChecked: boolean) => {
		if (!canEdit) return;
		const updated = [...odsData];
		updated[index] = { ...updated[index], isDone: isChecked };
		setOdsData(updated);

		const sessionNum = index + 1;
		onUpdateField?.(`isOds${sessionNum}Report`, isChecked);
		onUpdateField?.("odsDetails", updated);

		try {
			await api.students[studentId.toString()].crm.patch({
				odsDetails: updated,
			});
			fetchCrmData();
			onUpdate();
		} catch (e) {
			console.error("Gagal update status ODS", e);
		}
	};

	const handleUpdateField = (index: number, field: string, value: any) => {
		const newData = [...odsData];
		newData[index] = { ...newData[index], [field]: value };
		setOdsData(newData);
	};

	// Direct fetch of real CRM documents from database
	const fetchOdsDocsCount = useCallback(async () => {
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/crm/documents?_t=${Date.now()}`,
				{
					headers: {
						Authorization: `Bearer ${token}`,
					},
				},
			);
			if (res.ok) {
				const json = await res.json();
				if (json.success && Array.isArray(json.data)) {
					const docs = json.data;
					const newMap: Record<number, number> = {};
					for (let i = 1; i <= ODS_TOTAL; i++) {
						const count = docs.filter((d: any) => {
							if (
								d.documentKey === `ods_${i}_report` ||
								d.documentKey === `ods_${i}`
							)
								return true;
							if (i === 1 && d.documentKey === "ods_report") return true;
							return false;
						}).length;
						newMap[i] = count;
					}
					setReportsCountMap(newMap);
				}
			}
		} catch (err) {
			console.error("Failed to fetch ODS documents count:", err);
		}
	}, [studentId, token, API_URL]);

	useEffect(() => {
		fetchOdsDocsCount();
	}, [fetchOdsDocsCount]);

	// Update reportsCountMap if crmState changes from parent
	useEffect(() => {
		if (crm) {
			setReportsCountMap((prev) =>
				Object.fromEntries(
					Array.from({ length: ODS_TOTAL }, (_, i) => [
						i + 1,
						prev[i + 1] ?? (crm[`isOds${i + 1}Report`] ? 1 : 0),
					]),
				),
			);
		}
	}, [crm]);

	const handleDocsLoaded = (sessionNum: number, count: number) => {
		setReportsCountMap((prev) => {
			if (prev[sessionNum] === count) return prev;
			return { ...prev, [sessionNum]: count };
		});
	};

	const handleDocUploaded = (sessionNum: number) => {
		setReportsCountMap((prev) => ({
			...prev,
			[sessionNum]: (prev[sessionNum] || 0) + 1,
		}));
		fetchCrmData();
		onUpdate();
	};

	const handleDocDeleted = (sessionNum: number) => {
		const newCount = Math.max(0, (reportsCountMap[sessionNum] || 1) - 1);
		setReportsCountMap((prev) => ({
			...prev,
			[sessionNum]: newCount,
		}));
		fetchCrmData();
		onUpdate();
	};

	const progressPct = Math.round((completedOdsCount / ODS_TOTAL) * 100);

	return (
		<div className="space-y-6">
			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6">
					<div className="min-w-0 flex-1">
						<h3 className="text-base font-bold text-slate-900">
							Pelaksanaan One Day Service (ODS)
						</h3>
						<p
							className={`mt-0.5 text-sm ${isAllOdsDone ? "font-semibold text-emerald-700" : "text-slate-500"}`}
						>
							{completedOdsCount} dari {ODS_TOTAL} sesi selesai
						</p>
						<div
							role="progressbar"
							aria-label="Progres sesi ODS"
							aria-valuemin={0}
							aria-valuemax={ODS_TOTAL}
							aria-valuenow={completedOdsCount}
							className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-slate-100"
						>
							<div
								className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${isAllOdsDone ? "bg-emerald-500" : "bg-[#0517B0]"}`}
								style={{ width: `${progressPct}%` }}
							/>
						</div>
					</div>
					{canEdit && !isEditing && (
						<Button
							onClick={() => setIsEditing(true)}
							variant="outline"
							className="h-11 w-full shrink-0 border-slate-200 text-sm font-semibold text-slate-700 sm:w-auto"
						>
							Edit data sesi
						</Button>
					)}
				</div>

				{/* Kepala kolom satu kali (desktop); di ponsel label tampil per baris */}
				<div
					aria-hidden="true"
					className="hidden border-t border-slate-200 px-6 py-2 text-xs font-medium text-slate-500 md:grid md:grid-cols-[11rem_1fr_1fr] md:gap-4"
				>
					<span>Sesi</span>
					<span>Tanggal pelaksanaan</span>
					<span>Industri / tempat ODS</span>
				</div>

				<ul className="border-t border-slate-200 divide-y divide-slate-100 md:border-t-0">
					{odsData.map((ods, index) => {
						const isDone = Boolean(ods.isDone);
						const reportCount = reportsCountMap[index + 1] || 0;
						return (
							<li key={index} className="px-4 py-3 sm:px-6">
								<div className="grid gap-x-4 gap-y-2 md:grid-cols-[11rem_1fr_1fr] md:items-center">
									<div className="flex min-h-11 items-center gap-3">
										<Checkbox
											id={`ods-check-${index}`}
											checked={isDone}
											disabled={!canEdit || isLoading}
											onCheckedChange={(checked) => {
												if (isEditing) {
													handleUpdateField(index, "isDone", !!checked);
												} else {
													handleQuickToggleDone(index, !!checked);
												}
											}}
											className="size-5 data-[state=checked]:bg-[#0517B0] data-[state=checked]:border-[#0517B0] cursor-pointer"
										/>
										<label
											htmlFor={`ods-check-${index}`}
											className="cursor-pointer text-sm font-semibold text-slate-900"
										>
											Sesi ODS {index + 1}
										</label>
									</div>

									{isEditing ? (
										<>
											<div className="min-w-0">
												<Label className="mb-1 block text-xs text-slate-500 md:sr-only">
													Tanggal pelaksanaan
												</Label>
												<Input
													type="date"
													value={ods.date || ""}
													onChange={(e) =>
														handleUpdateField(index, "date", e.target.value)
													}
													disabled={!canEdit || isLoading}
													className="h-11 bg-white text-base sm:text-sm"
												/>
											</div>
											<div className="min-w-0">
												<Label className="mb-1 block text-xs text-slate-500 md:sr-only">
													Industri / tempat ODS
												</Label>
												<Input
													type="text"
													placeholder="Contoh: Hotel Mulia Senayan"
													value={ods.industry || ""}
													onChange={(e) =>
														handleUpdateField(index, "industry", e.target.value)
													}
													disabled={!canEdit || isLoading}
													className="h-11 bg-white text-base sm:text-sm"
												/>
											</div>
										</>
									) : (
										<p className="flex flex-col pl-8 text-sm text-slate-800 [overflow-wrap:anywhere] md:col-span-2 md:grid md:grid-cols-subgrid md:gap-4 md:pl-0">
											<span>
												{ods.date ? (
													new Date(ods.date).toLocaleDateString("id-ID", {
														day: "numeric",
														month: "short",
														year: "numeric",
													})
												) : (
													<span className="text-slate-400">—</span>
												)}
											</span>
											<span>
												{ods.industry || (
													<span className="text-slate-400">—</span>
												)}
											</span>
										</p>
									)}
								</div>

								<details className="pl-8 md:pl-[calc(11rem+1rem)]">
									<summary className="flex min-h-11 cursor-pointer items-center rounded-sm text-sm font-semibold text-[#0517B0] outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40">
										Laporan (PDF)
										<span className="ml-2 font-normal text-slate-500">
											{reportCount > 0 ? `${reportCount} berkas` : "belum ada"}
										</span>
									</summary>
									<div className="mt-1">
										<DocumentUpload
											studentId={studentId}
											panel="crm"
											documentKey={`ods_${index + 1}_report`}
											canEdit={canEdit}
											onDocumentsLoaded={(docs) =>
												handleDocsLoaded(index + 1, docs.length)
											}
											onUploadSuccess={() => handleDocUploaded(index + 1)}
											onDeleteSuccess={() => handleDocDeleted(index + 1)}
											onUpdate={() => {
												fetchOdsDocsCount();
												fetchCrmData();
												onUpdate();
											}}
										/>
									</div>
								</details>
							</li>
						);
					})}
				</ul>

				{canEdit && isEditing && (
					<div className="flex flex-col-reverse gap-2 border-t border-slate-200 p-4 sm:flex-row sm:justify-end sm:px-6">
						<Button
							variant="outline"
							onClick={() => {
								setIsEditing(false);
								fetchCrmData();
							}}
							disabled={isLoading}
							className="h-11 border-slate-200 text-sm font-semibold"
						>
							Batal
						</Button>
						<Button
							onClick={handleSaveOds}
							disabled={isLoading}
							className="h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold px-6"
						>
							{isLoading ? (
								<>
									<Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
									Menyimpan...
								</>
							) : (
								"Simpan Data ODS"
							)}
						</Button>
					</div>
				)}
			</section>

			<OdsTriDharma
				studentId={studentId}
				crmState={crmState}
				canEdit={canEdit}
				fetchCrmData={fetchCrmData}
				onUpdate={onUpdate}
			/>
		</div>
	);
}
