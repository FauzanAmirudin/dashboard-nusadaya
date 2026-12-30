"use client";

import { useId } from "react";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import { Input } from "@/components/ui/input";
import { openDocumentReview } from "@/utils/document-review";
import {
	filterFinanceInteger,
	preventFinanceIntegerKey,
} from "@/utils/form-validators";
import { formatRupiah } from "@/utils/format";
import {
	BarisPembayaran,
	formatTanggal,
	RingkasanBayar,
	TerminCard,
	TombolTambah,
} from "./TerminCard";

type Tahap = "tahap_1" | "tahap_2";

interface DanaTalanganSectionProps {
	studentId: number;
	formData: any;
	canEdit: boolean;
	isEditingUtama: boolean;
	handleFieldChange: (field: string, val: any) => void;
	/** Biaya semester 1 dialihkan Finance ke talangan (masuk Tahap 1). */
	semesterDitalangi: boolean;
	t1SemesterNominal: number;
	t1InterviewNominal: number;
	totalTahap1Nominal: number;
	totalTahap2Nominal: number;
	t1Paid: number;
	t2Paid: number;
	isTahap1Lunas: boolean;
	isTahap2Lunas: boolean;
	t1Installments: any[];
	t2Installments: any[];
	openTalanganModal: (stage: Tahap, inst?: any) => void;
	handleDeleteTalanganInstallment: (id: number) => void;
	hasAdminTalanganDoc: boolean;
	handleToggleStatus?: (fieldKey: string, nextStatus: boolean) => void;
	onUpdate: () => void;
}

/** Card termin yang ditanggung dana talangan, dan biaya administrasinya. */
export function DanaTalanganSection({
	studentId,
	formData,
	canEdit,
	isEditingUtama,
	handleFieldChange,
	semesterDitalangi,
	t1SemesterNominal,
	t1InterviewNominal,
	totalTahap1Nominal,
	totalTahap2Nominal,
	t1Paid,
	t2Paid,
	isTahap1Lunas,
	isTahap2Lunas,
	t1Installments,
	t2Installments,
	openTalanganModal,
	handleDeleteTalanganInstallment,
	hasAdminTalanganDoc,
	handleToggleStatus,
	onUpdate,
}: DanaTalanganSectionProps) {
	const id = useId();
	if (formData?.metodePembayaran !== "dana_talangan") return null;

	const isSatuTahap = formData?.talanganTipe === "1_tahap";

	/** Mode edit: ubah draft formulir. Di luar mode edit: langsung disimpan. */
	const centang = (inputId: string, field: string) => ({
		id: inputId,
		disabled: !canEdit,
		onChange: (checked: boolean) => {
			const statusKey = `${field}Status`;
			if (!isEditingUtama) {
				handleToggleStatus?.(statusKey, checked);
				return;
			}
			handleFieldChange(statusKey, checked);
			if (checked && !formData?.[`${field}PaidDate`]) {
				handleFieldChange(
					`${field}PaidDate`,
					new Date().toISOString().split("T")[0],
				);
			}
		},
	});

	const bukti = (documentKey: string) => (
		<div>
			<p className="mb-2 text-sm text-slate-600">Bukti pembayaran (PDF)</p>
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

	const riwayat = (tahap: Tahap, items: any[]) => (
		<>
			{items.length > 0 && (
				<ul className="divide-y divide-slate-100 border-y border-slate-100">
					{items.map((inst, idx) => (
						<BarisPembayaran
							key={inst.id}
							judul={`Pembayaran ${idx + 1}`}
							nominal={inst.nominalPaid}
							ket={
								inst.paymentDate ? formatTanggal(inst.paymentDate) : undefined
							}
							catatan={inst.notes}
							onLihatBukti={
								inst.buktiBayarUrl
									? () =>
											openDocumentReview(
												studentId,
												inst.buktiBayarUrl,
												`Bukti Pembayaran Talangan - ${tahap === "tahap_1" ? "Tahap 1" : "Tahap 2"} #${idx + 1}.pdf`,
												`talangan-${tahap === "tahap_1" ? "t1" : "t2"}-${inst.id}`,
											)
									: undefined
							}
							menu={
								canEdit
									? [
											{
												label: "Ubah",
												onClick: () => openTalanganModal(tahap, inst),
											},
											{
												label: "Hapus",
												bahaya: true,
												onClick: () => handleDeleteTalanganInstallment(inst.id),
											},
										]
									: undefined
							}
						/>
					))}
				</ul>
			)}
			{canEdit && (
				<TombolTambah onClick={() => openTalanganModal(tahap)}>
					Tambah pembayaran
				</TombolTambah>
			)}
		</>
	);

	const isianAdmin =
		"h-11 rounded-lg border-slate-300 bg-white text-base sm:h-10 sm:text-sm";

	return (
		<>
			{!isSatuTahap && (
				<TerminCard
					id="talangan-1"
					nomor="Termin 3"
					judul="Kontrak Magang / Suhan"
					ket={
						semesterDitalangi
							? "Ditanggung dana talangan tahap 1, bersama biaya semester 1"
							: "Ditanggung dana talangan tahap 1"
					}
					nominal={totalTahap1Nominal}
					lunas={Boolean(formData?.t1InterviewStatus || isTahap1Lunas)}
					forceOpen={isEditingUtama}
					centang={centang("chk-t1Status", "t1Interview")}
				>
					<RingkasanBayar
						dibayar={t1Paid}
						total={totalTahap1Nominal}
						ket={
							semesterDitalangi
								? `Kontrak ${formatRupiah(t1InterviewNominal)} + semester 1 ${formatRupiah(t1SemesterNominal)}`
								: undefined
						}
					/>
					{riwayat("tahap_1", t1Installments)}
				</TerminCard>
			)}

			<TerminCard
				id="talangan-2"
				nomor="Termin 4"
				judul="Penempatan Magang / Keberangkatan"
				ket={
					isSatuTahap
						? "Ditanggung dana talangan"
						: "Ditanggung dana talangan tahap 2"
				}
				nominal={totalTahap2Nominal}
				lunas={Boolean(formData?.t2KeberangkatanStatus || isTahap2Lunas)}
				forceOpen={isEditingUtama}
				centang={centang("chk-t2Status", "t2Keberangkatan")}
			>
				<RingkasanBayar dibayar={t2Paid} total={totalTahap2Nominal} />
				{riwayat("tahap_2", t2Installments)}
				{bukti("t2_keberangkatan")}
			</TerminCard>

			<TerminCard
				id="talangan-admin"
				judul="Biaya Administrasi Talangan"
				nominal={formData?.adminTalaganNominal || 0}
				lunas={Boolean(formData?.adminTalaganStatus || hasAdminTalanganDoc)}
				forceOpen={isEditingUtama}
				centang={centang("chk-adminTalaganStatus", "adminTalagan")}
			>
				{isEditingUtama ? (
					<div className="grid gap-4 sm:grid-cols-2">
						<div>
							<label
								htmlFor={`${id}-nominal`}
								className="mb-1 block text-sm text-slate-600"
							>
								Nominal
							</label>
							<div className="relative">
								<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
									Rp
								</span>
								<Input
									id={`${id}-nominal`}
									type="number"
									inputMode="numeric"
									min={0}
									max={999999999}
									maxLength={9}
									onKeyDown={preventFinanceIntegerKey}
									value={formData?.adminTalaganNominal || ""}
									onChange={(e) =>
										handleFieldChange(
											"adminTalaganNominal",
											filterFinanceInteger(e.target.value),
										)
									}
									placeholder="0"
									className={`${isianAdmin} pl-10 font-semibold`}
								/>
							</div>
						</div>
						<div>
							<label
								htmlFor={`${id}-bank`}
								className="mb-1 block text-sm text-slate-600"
							>
								Bank tujuan
							</label>
							<Input
								id={`${id}-bank`}
								type="text"
								value={formData?.adminTalaganBankTujuan || ""}
								onChange={(e) =>
									handleFieldChange("adminTalaganBankTujuan", e.target.value)
								}
								placeholder="Contoh: BCA 123456789"
								className={isianAdmin}
							/>
						</div>
					</div>
				) : (
					<p className="text-sm text-slate-600">
						Bank tujuan{" "}
						<span className="font-medium text-slate-900">
							{formData?.adminTalaganBankTujuan || "belum diisi"}
						</span>
					</p>
				)}
				{bukti("admin_talangan")}
			</TerminCard>
		</>
	);
}
