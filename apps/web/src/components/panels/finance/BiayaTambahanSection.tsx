"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import type React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import { Input } from "@/components/ui/input";
import {
	filterFinanceInteger,
	preventFinanceIntegerKey,
} from "@/utils/form-validators";
import { formatRupiah } from "@/utils/format";
import { CollapseToggle, useCollapse } from "./CollapseToggle";
import { RumahJuangKeputusan } from "./RumahJuangKeputusan";

interface BiayaTambahanSectionProps {
	studentId: number;
	canEdit: boolean;
	isEditingTambahan: boolean;
	setIsEditingTambahan: (val: boolean) => void;
	loadingTambahan: boolean;
	handleCancelEdit: (section: "tambahan") => void;
	triggerSave: (section: "tambahan") => void;
	formData: any;
	handleFieldChange: (field: string, val: any) => void;
	hasToeicDoc: boolean;
	hasPasporDoc: boolean;
	hasRumahJuangDoc: boolean;
	financeDocs: Record<string, any[]>;
	customData: any[];
	handleCustomFieldChange: (idx: number, field: string, val: any) => void;
	triggerAddCustomField: (type: string) => void;
	triggerDeleteCustomField: (id: number) => void;
	preventMinus: (e: React.KeyboardEvent<HTMLInputElement>) => void;
	handleToggleStatus?: (fieldKey: string, nextStatus: boolean) => void;
	handleToggleCustomStatus?: (
		fieldId: number,
		nextStatus: "lunas" | "belum_lunas",
	) => void;
	onUpdate: () => void;
}

function NominalInput({
	id,
	value,
	onChange,
}: {
	id: string;
	value: unknown;
	onChange: (v: ReturnType<typeof filterFinanceInteger>) => void;
}) {
	return (
		<div>
			<label htmlFor={id} className="mb-1 block text-xs text-slate-500">
				Nominal Tagihan
			</label>
			<div className="relative">
				<span className="absolute left-3 top-3 text-xs font-bold text-slate-400 sm:top-2.5">
					Rp
				</span>
				<Input
					id={id}
					type="number"
					min={0}
					max={999999999}
					maxLength={9}
					onKeyDown={preventFinanceIntegerKey}
					value={(value as string | number) || ""}
					onChange={(e) => onChange(filterFinanceInteger(e.target.value))}
					placeholder="0"
					className="h-11 pl-9 text-sm font-semibold sm:h-9"
				/>
			</div>
		</div>
	);
}

function BuktiUpload({
	studentId,
	documentKey,
	canEdit,
	onUpdate,
}: {
	studentId: number;
	documentKey: string;
	canEdit: boolean;
	onUpdate: () => void;
}) {
	return (
		<div>
			<span className="mb-1 block text-xs text-slate-500">
				Bukti Pembayaran (PDF)
			</span>
			<DocumentUpload
				flat
				studentId={studentId}
				panel="finance"
				documentKey={documentKey}
				canEdit={canEdit}
				onUploadSuccess={onUpdate}
				onDeleteSuccess={onUpdate}
				onUpdate={onUpdate}
			/>
		</div>
	);
}

/** Satu pos biaya: judul + centang, satu baris ringkasan, rincian dibuka lewat panah. */
function PosRow({
	id,
	label,
	checked,
	disabled,
	onCheck,
	summary,
	summaryClass,
	defaultOpen,
	editing,
	onDelete,
	children,
}: {
	id: string;
	label: string;
	checked: boolean;
	disabled: boolean;
	onCheck: (checked: boolean) => void;
	summary: string;
	summaryClass: string;
	defaultOpen: boolean;
	editing: boolean;
	onDelete?: () => void;
	children: React.ReactNode;
}) {
	const c = useCollapse(defaultOpen, editing);
	return (
		<div className="border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
			<div className="flex items-center gap-3">
				<Checkbox
					id={`chk-${id}`}
					checked={checked}
					disabled={disabled}
					onCheckedChange={(v) => onCheck(Boolean(v))}
					className="data-[state=checked]:border-emerald-600 data-[state=checked]:bg-emerald-600 cursor-pointer"
				/>
				<label
					htmlFor={`chk-${id}`}
					className="min-w-0 flex-1 cursor-pointer truncate text-sm font-bold text-slate-800"
				>
					{label}
				</label>
				{onDelete && (
					<Button
						type="button"
						variant="ghost"
						size="sm"
						aria-label={`Hapus ${label}`}
						className="size-11 p-0 text-rose-500 hover:bg-rose-50 hover:text-rose-700 sm:size-9"
						onClick={onDelete}
					>
						<Trash2 className="size-4" />
					</Button>
				)}
			</div>
			<CollapseToggle
				open={c.open}
				onToggle={c.toggle}
				summary={summary}
				summaryClass={summaryClass}
				closedLabel="Rincian"
				controls={`pos-${id}`}
			/>
			<div id={`pos-${id}`} hidden={!c.open} className="space-y-4 pt-1 pb-2">
				{children}
			</div>
		</div>
	);
}

export function BiayaTambahanSection({
	studentId,
	canEdit,
	isEditingTambahan,
	setIsEditingTambahan,
	loadingTambahan,
	handleCancelEdit,
	triggerSave,
	formData,
	handleFieldChange,
	hasToeicDoc,
	hasPasporDoc,
	hasRumahJuangDoc,
	financeDocs,
	customData,
	handleCustomFieldChange,
	triggerAddCustomField,
	triggerDeleteCustomField,
	handleToggleStatus,
	handleToggleCustomStatus,
	onUpdate,
}: BiayaTambahanSectionProps) {
	const isToeicChecked = Boolean(formData?.toeicStatus || hasToeicDoc);
	const isPasporChecked = Boolean(formData?.pasporStatus || hasPasporDoc);
	const isRumahJuangChecked = Boolean(
		formData?.rumahJuangStatus || hasRumahJuangDoc,
	);

	const isCustomDone = (cf: any) =>
		cf.status === "lunas" ||
		cf.status === "sudah_bayar" ||
		cf.status === "selesai";
	const posStatus = [
		isToeicChecked,
		isPasporChecked,
		...(formData?.rumahJuangAktif ? [isRumahJuangChecked] : []),
		...customData.map(isCustomDone),
	];
	const posLunasCount = posStatus.filter(Boolean).length;
	const tambahan = useCollapse(
		posLunasCount < posStatus.length,
		isEditingTambahan,
	);

	const stat = (ok: boolean) => (ok ? "text-emerald-700" : "text-slate-500");
	const label = (ok: boolean, nominal: unknown) =>
		`${ok ? "Lunas" : "Belum lunas"} · ${formatRupiah(Number(nominal) || 0)}`;
	const toggleFixed = (key: string, paidKey: string) => (checked: boolean) => {
		if (isEditingTambahan) {
			handleFieldChange(key, checked);
			if (checked && !formData?.[paidKey]) {
				handleFieldChange(paidKey, new Date().toISOString().split("T")[0]);
			}
		} else if (handleToggleStatus) {
			handleToggleStatus(key, checked);
		}
	};

	return (
		<Card className="overflow-hidden rounded-xl border border-slate-200 shadow-none">
			<CardHeader className="px-4 py-4 sm:px-6">
				<div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
					<div className="min-w-0">
						<CardTitle className="text-base font-bold text-slate-900 sm:text-lg">
							Biaya Tambahan
						</CardTitle>
						<CollapseToggle
							open={tambahan.open}
							onToggle={tambahan.toggle}
							summary={`${posLunasCount} dari ${posStatus.length} lunas`}
							controls="biaya-tambahan-isi"
						/>
					</div>

					{canEdit && (
						<div className="flex items-center gap-2 sm:self-auto">
							{isEditingTambahan ? (
								<>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => handleCancelEdit("tambahan")}
										disabled={loadingTambahan}
										className="h-11 border-slate-300 text-sm font-semibold sm:h-9"
									>
										Batal
									</Button>
									<Button
										type="button"
										size="sm"
										onClick={() => triggerSave("tambahan")}
										disabled={loadingTambahan}
										className="h-11 bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9"
									>
										{loadingTambahan ? (
											<>
												<Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />{" "}
												Menyimpan...
											</>
										) : (
											<>Simpan</>
										)}
									</Button>
								</>
							) : (
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => setIsEditingTambahan(true)}
									className="h-11 border-slate-300 text-sm font-semibold hover:bg-slate-50 sm:h-9"
								>
									Edit Biaya Tambahan
								</Button>
							)}
						</div>
					)}
				</div>
			</CardHeader>
			<CardContent
				id="biaya-tambahan-isi"
				hidden={!tambahan.open}
				className="space-y-4 bg-white p-4 sm:p-6"
			>
				<PosRow
					id="toeicStatus"
					label="Sertifikasi Bahasa"
					checked={isToeicChecked}
					disabled={!canEdit}
					onCheck={toggleFixed("toeicStatus", "toeicPaidDate")}
					summary={label(isToeicChecked, formData?.toeicNominal)}
					summaryClass={stat(isToeicChecked)}
					defaultOpen={!isToeicChecked}
					editing={isEditingTambahan}
				>
					{isEditingTambahan && (
						<NominalInput
							id="toeicNominal"
							value={formData?.toeicNominal}
							onChange={(v) => handleFieldChange("toeicNominal", v)}
						/>
					)}
					<BuktiUpload
						studentId={studentId}
						documentKey="toeic"
						canEdit={canEdit}
						onUpdate={onUpdate}
					/>
				</PosRow>

				<PosRow
					id="pasporStatus"
					label="Pembuatan Paspor"
					checked={isPasporChecked}
					disabled={!canEdit}
					onCheck={toggleFixed("pasporStatus", "pasporPaidDate")}
					summary={label(isPasporChecked, formData?.pasporNominal)}
					summaryClass={stat(isPasporChecked)}
					defaultOpen={!isPasporChecked}
					editing={isEditingTambahan}
				>
					{isEditingTambahan && (
						<NominalInput
							id="pasporNominal"
							value={formData?.pasporNominal}
							onChange={(v) => handleFieldChange("pasporNominal", v)}
						/>
					)}
					<BuktiUpload
						studentId={studentId}
						documentKey="paspor"
						canEdit={canEdit}
						onUpdate={onUpdate}
					/>
				</PosRow>

				{formData?.rumahJuangAktif ? (
					<PosRow
						id="rumahJuangStatus"
						label="Rumah Juang / Asrama"
						checked={isRumahJuangChecked}
						disabled={!canEdit}
						onCheck={toggleFixed("rumahJuangStatus", "rumahJuangPaidDate")}
						summary={label(isRumahJuangChecked, formData?.rumahJuangNominal)}
						summaryClass={stat(isRumahJuangChecked)}
						defaultOpen={!isRumahJuangChecked}
						editing={isEditingTambahan}
					>
						{isEditingTambahan && (
							<div className="flex min-h-11 items-center gap-2 sm:min-h-0">
								<Checkbox
									id="rumahJuangAktif"
									checked={!!formData?.rumahJuangAktif}
									onCheckedChange={(checked) =>
										handleFieldChange("rumahJuangAktif", !!checked)
									}
								/>
								<label
									htmlFor="rumahJuangAktif"
									className="cursor-pointer text-sm font-semibold text-slate-700"
								>
									Mahasiswa Menggunakan Rumah Juang
								</label>
							</div>
						)}
						{isEditingTambahan && (
							<NominalInput
								id="rumahJuangNominal"
								value={formData?.rumahJuangNominal}
								onChange={(v) => handleFieldChange("rumahJuangNominal", v)}
							/>
						)}
						{!isEditingTambahan && (
							<RumahJuangKeputusan
								studentId={studentId}
								periode={formData?.rumahJuangPeriode || 1}
								lunas={isRumahJuangChecked}
								canEdit={canEdit}
								onUpdate={onUpdate}
							/>
						)}
						<BuktiUpload
							studentId={studentId}
							documentKey="rumah_juang"
							canEdit={canEdit}
							onUpdate={onUpdate}
						/>
					</PosRow>
				) : (
					isEditingTambahan && (
						<div className="flex min-h-11 items-center gap-2 sm:min-h-0">
							<Checkbox
								id="rumahJuangAktif"
								checked={!!formData?.rumahJuangAktif}
								onCheckedChange={(checked) =>
									handleFieldChange("rumahJuangAktif", !!checked)
								}
							/>
							<label
								htmlFor="rumahJuangAktif"
								className="cursor-pointer text-sm font-semibold text-slate-700"
							>
								Mahasiswa Menggunakan Rumah Juang
							</label>
						</div>
					)
				)}

				{customData.map((cf: any, idx: number) => {
					const docKey = `custom_${cf.id || idx}`;
					const isCfLunas =
						isCustomDone(cf) || (financeDocs[docKey]?.length ?? 0) > 0;
					return (
						<PosRow
							key={cf.id || idx}
							id={`custom-${cf.id || idx}`}
							label={cf.label || "Biaya Tambahan"}
							checked={isCfLunas}
							disabled={!canEdit}
							onCheck={(checked) => {
								const nextStatus = checked ? "lunas" : "belum_lunas";
								if (!isEditingTambahan && cf.id && handleToggleCustomStatus) {
									handleToggleCustomStatus(cf.id, nextStatus);
								} else {
									handleCustomFieldChange(idx, "status", nextStatus);
								}
							}}
							summary={label(isCfLunas, cf.nominal)}
							summaryClass={stat(isCfLunas)}
							defaultOpen={!isCfLunas}
							editing={isEditingTambahan}
							onDelete={
								canEdit && isEditingTambahan && cf.id
									? () => triggerDeleteCustomField(cf.id)
									: undefined
							}
						>
							{isEditingTambahan && (
								<NominalInput
									id={`nominal-${docKey}`}
									value={cf.nominal}
									onChange={(v) => handleCustomFieldChange(idx, "nominal", v)}
								/>
							)}
							<BuktiUpload
								studentId={studentId}
								documentKey={docKey}
								canEdit={canEdit}
								onUpdate={onUpdate}
							/>
						</PosRow>
					);
				})}

				{canEdit && (
					<div className="flex justify-end border-t border-slate-100 pt-4">
						<Button
							type="button"
							variant="outline"
							onClick={() => triggerAddCustomField("additional")}
							className="h-11 w-full gap-1.5 border-dashed border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:h-9 sm:w-auto"
						>
							<Plus className="h-3.5 w-3.5" />
							Tambah Pos Biaya Lainnya
						</Button>
					</div>
				)}
			</CardContent>
		</Card>
	);
}
