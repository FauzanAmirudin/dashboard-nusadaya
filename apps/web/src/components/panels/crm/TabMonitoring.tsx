"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiImageUpload } from "@/components/ui/MultiImageUpload";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, getFileUrl } from "@/lib/eden";
import { sanitizeHtml } from "@/lib/sanitize-html";

interface TabMonitoringProps {
	studentId: number;
	crmState: any;
	fetchCrmData: () => void;
	canEdit: boolean;
	API_URL: string;
	token: string;
	onUpdate: () => void;
	onUpdateField?: (field: string, value: any) => void;
}

export function TabMonitoring({
	studentId,
	crmState,
	fetchCrmData,
	canEdit,
	API_URL,
	token,
	onUpdate,
	onUpdateField,
}: TabMonitoringProps) {
	const logs = crmState?.logs || [];
	const crm = crmState?.crm;

	return (
		<div className="space-y-6">
			<CaseNotesCard
				studentId={studentId}
				crm={crm}
				canEdit={canEdit}
				fetchCrmData={fetchCrmData}
				onUpdate={onUpdate}
				onUpdateField={onUpdateField}
			/>
			<Tabs defaultValue="orang-tua" className="w-full space-y-6">
				<TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:inline-flex sm:w-auto">
					{[
						{
							value: "orang-tua",
							label: "Orang Tua",
							done: crm?.isMonitoringParent,
						},
						{
							value: "industri",
							label: "Industri",
							done: crm?.isMonitoringIndustry,
						},
					].map((t) => (
						<TabsTrigger
							key={t.value}
							value={t.value}
							className="min-h-11 h-auto gap-2 rounded-lg border border-transparent px-5 py-2 text-[15px] font-semibold text-slate-600 hover:bg-white data-active:border-slate-200 data-active:bg-white data-active:text-[#0517B0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
						>
							{t.label}
							<span
								aria-hidden="true"
								className={`size-2 rounded-full ${t.done ? "bg-emerald-500" : "bg-slate-300"}`}
							/>
							<span className="sr-only">
								{t.done ? "(selesai)" : "(belum selesai)"}
							</span>
						</TabsTrigger>
					))}
				</TabsList>

				<TabsContent value="orang-tua" className="space-y-4">
					<MonitoringStatus
						label="Monitoring Orang Tua"
						done={Boolean(crm?.isMonitoringParent)}
						hint="Selesai otomatis setelah ada catatan komunikasi atau masalah orang tua."
					/>

					<MonitoringForm
						title="Catatan Orang Tua"
						studentId={studentId}
						typeOptions={[
							{ value: "orang_tua_masalah", label: "Masalah" },
							{ value: "orang_tua_komunikasi", label: "Komunikasi" },
						]}
						fetchCrmData={fetchCrmData}
						canEdit={canEdit}
						API_URL={API_URL}
						token={token}
						onUpdate={onUpdate}
						onUpdateField={onUpdateField}
						logs={logs.filter(
							(l: any) =>
								l.logType === "orang_tua_masalah" ||
								l.logType === "orang_tua_komunikasi",
						)}
					/>
				</TabsContent>

				<TabsContent value="industri" className="space-y-4">
					<MonitoringStatus
						label="Monitoring Industri"
						done={Boolean(crm?.isMonitoringIndustry)}
						hint="Selesai otomatis setelah ada catatan komunikasi, kunjungan, atau masalah industri."
					/>

					<MonitoringForm
						title="Catatan Industri"
						studentId={studentId}
						typeOptions={[
							{ value: "industri_masalah", label: "Masalah" },
							{ value: "industri_komunikasi", label: "Komunikasi" },
						]}
						fetchCrmData={fetchCrmData}
						canEdit={canEdit}
						API_URL={API_URL}
						token={token}
						onUpdate={onUpdate}
						onUpdateField={onUpdateField}
						logs={logs.filter((l: any) =>
							String(l.logType).startsWith("industri_"),
						)}
					/>
				</TabsContent>
			</Tabs>
		</div>
	);
}

function MonitoringStatus({
	label,
	done,
	hint,
}: {
	label: string;
	done: boolean;
	hint: string;
}) {
	return (
		<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<p className="min-w-0 text-sm text-slate-600">
				<span className="sr-only">{label}: </span>
				<span
					className={
						done
							? "font-semibold text-emerald-700"
							: "font-semibold text-amber-700"
					}
				>
					{done ? "Selesai." : "Belum selesai."}
				</span>
				{done ? "" : ` ${hint}`}
			</p>
		</div>
	);
}

interface MonitoringFormProps {
	title: string;
	studentId: number;
	typeOptions: { value: string; label: string }[];
	fetchCrmData: () => void;
	canEdit: boolean;
	API_URL: string;
	token: string;
	onUpdate: () => void;
	onUpdateField?: (field: string, value: any) => void;
	logs: any[];
}

function MonitoringForm({
	title,
	studentId,
	typeOptions,
	fetchCrmData,
	canEdit,
	API_URL,
	token,
	onUpdate,
	onUpdateField,
	logs,
}: MonitoringFormProps) {
	const [isLoading, setIsLoading] = useState(false);
	const [isEditing, setIsEditing] = useState(false);

	const [topic, setTopic] = useState("");
	const [logType, setLogType] = useState(typeOptions[0].value);
	const [logText, setLogText] = useState("");
	const [attachments, setAttachments] = useState<any[]>([]);

	const handleSave = async () => {
		if (!topic.trim()) {
			toast.error("Judul tidak boleh kosong");
			return;
		}
		if (!logText.trim() || logText === "<p></p>") {
			toast.error("Deskripsi tidak boleh kosong");
			return;
		}

		// Menyimpan catatan TIDAK lagi otomatis menandai monitoring selesai.
		// Dulu status ikut berubah di sini, lalu tombol "Tandai Selesai" membaca
		// status lama sehingga klik berikutnya justru membatalkannya.

		setIsLoading(true);
		try {
			const { error } = await api.students[studentId.toString()].crm.log.post({
				topic,
				logType,
				logText,
				attachments,
			});

			if (error) throw new Error("Gagal menyimpan log");

			toast.success("Catatan berhasil disimpan");
			setIsEditing(false);

			// Reset Form
			setTopic("");
			setLogType(typeOptions[0].value);
			setLogText("");
			setAttachments([]);

			fetchCrmData();
			onUpdate();
		} catch (error) {
			toast.error("Terjadi kesalahan saat menyimpan catatan");
		} finally {
			setIsLoading(false);
		}
	};

	const handleDeleteLog = async (logId: number) => {
		setIsLoading(true);
		try {
			const { error } =
				await api.students[studentId.toString()].crm.log[
					logId.toString()
				].delete();

			if (error) throw new Error("Gagal menghapus log");

			toast.success("Catatan berhasil dihapus");
			fetchCrmData();
			onUpdate();
		} catch (error) {
			toast.error("Terjadi kesalahan saat menghapus catatan");
		} finally {
			setIsLoading(false);
		}
	};

	return (
		<div className="space-y-6">
			{/* Formulir catatan baru */}
			{canEdit && (
				<section className="rounded-xl border border-slate-200 bg-white">
					<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
						<h3 className="text-base font-bold text-slate-900">{title}</h3>
						{!isEditing && (
							<Button
								variant="outline"
								onClick={() => setIsEditing(true)}
								className="h-11 shrink-0 border-slate-200 text-sm font-semibold text-[#0517B0] hover:text-[#0517B0] sm:h-10"
							>
								Tambah catatan
							</Button>
						)}
					</div>

					{isEditing && (
						<div className="mx-auto max-w-2xl space-y-5 px-4 pb-4 sm:px-6 sm:pb-6">
							<div className="grid gap-4 md:grid-cols-2 md:gap-5">
								<div className="space-y-1.5">
									<Label className="text-sm text-slate-700">Tipe catatan</Label>
									{typeOptions.length > 1 ? (
										<Select
											value={logType}
											onValueChange={(val) => val && setLogType(val)}
											disabled={isLoading}
										>
											<SelectTrigger className="h-11 bg-white text-sm">
												{typeOptions.find((opt) => opt.value === logType)
													?.label || "Pilih Tipe Catatan"}
											</SelectTrigger>
											<SelectContent>
												{typeOptions.map((opt) => (
													<SelectItem key={opt.value} value={opt.value}>
														{opt.label}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									) : (
										<p className="text-sm font-medium text-slate-700">
											{typeOptions[0].label}
										</p>
									)}
								</div>
								<div className="space-y-1.5">
									<Label className="text-sm text-slate-700">
										Judul / topik
									</Label>
									<Input
										placeholder={
											title.toLowerCase().includes("industri")
												? "Contoh: Koordinasi dengan pihak industri..."
												: "Contoh: Diskusi dengan orang tua..."
										}
										value={topic}
										onChange={(e) => setTopic(e.target.value)}
										disabled={isLoading}
										className="h-11 bg-white text-base sm:text-sm"
									/>
								</div>
							</div>

							<div className="space-y-1.5">
								<Label className="text-sm text-slate-700">
									Deskripsi / detail catatan
								</Label>
								<RichTextEditor
									content={logText}
									onChange={setLogText}
									disabled={isLoading}
								/>
							</div>

							<div className="space-y-1.5">
								<Label className="text-sm text-slate-700">
									Foto (opsional)
								</Label>
								<MultiImageUpload
									studentId={studentId}
									token={token}
									API_URL={API_URL}
									onUpload={setAttachments}
									disabled={isLoading}
									wide
								/>
							</div>

							<div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
								<Button
									variant="outline"
									onClick={() => {
										setIsEditing(false);
										setTopic("");
										setLogText("");
										setAttachments([]);
									}}
									disabled={isLoading}
									className="h-11 border-slate-200 text-sm font-semibold"
								>
									Batal
								</Button>
								<Button
									onClick={handleSave}
									disabled={isLoading}
									className="h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold px-8 max-sm:w-full"
								>
									{isLoading ? (
										<>
											<Loader2 className="w-4 h-4 mr-2 animate-spin" />
											Menyimpan...
										</>
									) : (
										"Simpan Catatan"
									)}
								</Button>
							</div>
						</div>
					)}
				</section>
			)}

			{/* Riwayat catatan */}
			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="p-4 sm:p-6">
					<h3 className="text-base font-bold text-slate-900">
						Riwayat ({logs.length})
					</h3>
				</div>

				{logs.length === 0 ? (
					<p className="border-t border-slate-200 p-4 text-center text-sm text-slate-500">
						Belum ada riwayat catatan.
					</p>
				) : (
					<ul className="divide-y divide-slate-100 border-t border-slate-200">
						{logs.map((log: any) => {
							const typeLabel =
								typeOptions.find((t) => t.value === log.logType)?.label ||
								"Catatan";
							const isMasalah = log.logType.includes("masalah");

							return (
								<li key={log.id} className="space-y-3 p-4 sm:px-6">
									<div className="flex items-start justify-between gap-3">
										<div className="min-w-0">
											<p className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
												{log.topic}
											</p>
											<p className="mt-0.5 text-xs text-slate-500">
												<span
													className={
														isMasalah
															? "font-semibold text-rose-700"
															: undefined
													}
												>
													{typeLabel}
												</span>{" "}
												·{" "}
												{new Date(log.createdAt).toLocaleDateString("id-ID", {
													day: "numeric",
													month: "long",
													year: "numeric",
												})}{" "}
												· Oleh {log.author?.fullName || "Sistem"}
											</p>
										</div>
										{canEdit && (
											<AlertDialog>
												<AlertDialogTrigger
													className="inline-flex h-11 shrink-0 items-center justify-center rounded-md px-3 text-sm font-medium text-rose-600 sm:h-10 transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:pointer-events-none disabled:opacity-50"
													disabled={isLoading}
												>
													Hapus
												</AlertDialogTrigger>
												<AlertDialogContent>
													<AlertDialogHeader>
														<AlertDialogTitle>Hapus Catatan?</AlertDialogTitle>
														<AlertDialogDescription>
															Apakah Anda yakin ingin menghapus catatan "
															{log.topic}"? Data yang sudah dihapus tidak dapat
															dikembalikan.
														</AlertDialogDescription>
													</AlertDialogHeader>
													<AlertDialogFooter>
														<AlertDialogCancel>Batal</AlertDialogCancel>
														<AlertDialogAction
															onClick={() => handleDeleteLog(log.id)}
															className="bg-rose-600 hover:bg-rose-700 text-white"
														>
															Ya, Hapus
														</AlertDialogAction>
													</AlertDialogFooter>
												</AlertDialogContent>
											</AlertDialog>
										)}
									</div>

									{/* Catatan berisi HTML dari editor: disaring sebelum ditampilkan */}
									<div
										className="prose prose-sm max-w-none text-slate-700"
										dangerouslySetInnerHTML={{
											__html: sanitizeHtml(log.logText),
										}}
									/>

									{log.attachments &&
										Array.isArray(log.attachments) &&
										log.attachments.length > 0 && (
											<div>
												<p className="mb-2 text-xs text-slate-500">
													Lampiran foto ({log.attachments.length})
												</p>
												<div className="flex flex-wrap gap-3">
													{log.attachments.map((photo: any, i: number) => (
														<a
															key={i}
															href={getFileUrl(photo.url)}
															target="_blank"
															rel="noopener noreferrer"
															className="block overflow-hidden rounded-lg border border-slate-200 bg-slate-50 hover:border-[#0517B0]/40 transition-colors"
														>
															<img
																src={getFileUrl(photo.url)}
																alt={photo.name}
																className="h-24 w-24 object-cover"
															/>
														</a>
													))}
												</div>
											</div>
										)}
								</li>
							);
						})}
					</ul>
				)}
			</section>
		</div>
	);
}

/**
 * Catatan kasus & pendampingan (F1). Isinya tampil di portal mahasiswa pada
 * bagian "Catatan Kasus & Pendampingan CRM", jadi tulis ringkasan yang pantas
 * dibaca mahasiswa; detail sensitif tetap di catatan internal di bawah.
 */
function CaseNotesCard({
	studentId,
	crm,
	canEdit,
	fetchCrmData,
	onUpdate,
	onUpdateField,
}: {
	studentId: number;
	crm: any;
	canEdit: boolean;
	fetchCrmData: () => void;
	onUpdate: () => void;
	onUpdateField?: (field: string, value: any) => void;
}) {
	const [hasActiveCase, setHasActiveCase] = useState(false);
	const [caseNotes, setCaseNotes] = useState("");
	const [isSaving, setIsSaving] = useState(false);

	useEffect(() => {
		setHasActiveCase(Boolean(crm?.hasActiveCase));
		setCaseNotes(crm?.caseNotes ?? "");
	}, [crm?.hasActiveCase, crm?.caseNotes]);

	const isDirty =
		hasActiveCase !== Boolean(crm?.hasActiveCase) ||
		caseNotes !== (crm?.caseNotes ?? "");

	const handleSave = async () => {
		setIsSaving(true);
		try {
			const { error } = await api.students[studentId.toString()].crm.patch({
				hasActiveCase,
				caseNotes: caseNotes.trim() || null,
			});
			if (error) throw new Error("Gagal menyimpan catatan kasus");
			onUpdateField?.("hasActiveCase", hasActiveCase);
			onUpdateField?.("caseNotes", caseNotes.trim() || null);
			toast.success("Catatan kasus tersimpan");
			fetchCrmData();
			onUpdate();
		} catch {
			toast.error("Terjadi kesalahan saat menyimpan catatan kasus");
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<Card className="border border-slate-200 shadow-2xs bg-white">
			<CardContent className="p-4 space-y-3">
				<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
					<div>
						<h4 className="font-bold text-slate-800 text-sm">
							Catatan Kasus & Pendampingan
						</h4>
						<p className="text-xs text-slate-500 mt-0.5">
							Ringkasan ini terlihat oleh mahasiswa di portalnya. Detail
							sensitif tulis di catatan orang tua/industri.
						</p>
					</div>
					<div className="flex items-center gap-2">
						<Checkbox
							id="crm-active-case"
							checked={hasActiveCase}
							disabled={!canEdit || isSaving}
							onCheckedChange={(checked) => setHasActiveCase(checked === true)}
						/>
						<Label htmlFor="crm-active-case" className="text-xs text-slate-600">
							Ada kasus aktif
						</Label>
					</div>
				</div>
				<Textarea
					value={caseNotes}
					onChange={(e) => setCaseNotes(e.target.value)}
					disabled={!canEdit || isSaving}
					placeholder="Contoh: Sedang didampingi terkait keterlambatan setoran laporan ODS."
					rows={3}
					className="text-xs bg-slate-50 border-slate-200 focus:bg-white"
				/>
				{canEdit && (
					<div className="flex justify-end">
						<Button
							size="sm"
							onClick={handleSave}
							disabled={!isDirty || isSaving}
							className="bg-[#0517B0] hover:bg-blue-800 text-white text-xs font-bold h-8"
						>
							{isSaving ? (
								<Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
							) : null}
							Simpan Catatan Kasus
						</Button>
					</div>
				)}
			</CardContent>
		</Card>
	);
}
