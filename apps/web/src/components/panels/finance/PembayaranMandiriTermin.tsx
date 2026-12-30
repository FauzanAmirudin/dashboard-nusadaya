"use client";

import { DocumentUpload } from "@/components/ui/DocumentUpload";
import type { PembayaranUtamaSectionProps } from "./PembayaranUtamaSection";
import { SemesterCicilanCard } from "./SemesterCicilanCard";
import { TanggalBayar, TerminCard } from "./TerminCard";

type Props = PembayaranUtamaSectionProps & {
	setPreviewModal: (modal: {
		open: boolean;
		file?: File | null;
		fileUrl?: string | null;
		title?: string;
	}) => void;
};

const hariIni = () => new Date().toISOString().split("T")[0];

/** Card termin yang dibayar sendiri. Termin 1 dan 2 selalu tampil. */
export function PembayaranMandiriTermin(props: Props) {
	const {
		studentId,
		canEdit,
		isEditingUtama,
		formData,
		handleFieldChange,
		handleToggleStatus,
		isRegistrasiLunas,
		isSemesterAllLunas,
		semesterDitalangi,
		curSemestersTotal,
		isInterviewLunas,
		isKeberangkatanLunas,
		onUpdate,
	} = props;
	const isMandiri = formData?.metodePembayaran === "mandiri";
	// Talangan 1 tahap hanya menanggung keberangkatan
	const termin3Sendiri =
		isMandiri ||
		(formData?.metodePembayaran === "dana_talangan" &&
			formData?.talanganTipe === "1_tahap");

	/** Mode edit: ubah draft formulir. Di luar mode edit: langsung disimpan. */
	const tandaiLunas =
		(statusKeys: string[], paidDateKey: string) => (checked: boolean) => {
			if (!isEditingUtama) {
				handleToggleStatus?.(statusKeys, checked);
				return;
			}
			for (const key of statusKeys) handleFieldChange(key, checked);
			if (checked && !formData?.[paidDateKey]) {
				handleFieldChange(paidDateKey, hariIni());
			}
		};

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

	const registrasiLunas = Boolean(
		formData?.registrasiStatus || isRegistrasiLunas,
	);

	return (
		<>
			<TerminCard
				id="termin-1"
				nomor="Termin 1"
				judul="Registrasi Awal"
				nominal={formData?.registrasiNominal || 0}
				lunas={registrasiLunas}
				forceOpen={isEditingUtama}
				centang={{
					id: "chk-registrasiStatus",
					disabled: !canEdit,
					onChange: tandaiLunas(["registrasiStatus"], "registrasiPaidDate"),
				}}
			>
				{(registrasiLunas || !isEditingUtama) && (
					<TanggalBayar
						label="Tanggal bayar"
						nilai={
							formData?.registrasiPaidDate ||
							(isEditingUtama ? hariIni() : null)
						}
						isEditing={isEditingUtama}
						onChange={(v) => handleFieldChange("registrasiPaidDate", v)}
					/>
				)}
				{bukti("registrasi")}
			</TerminCard>

			<TerminCard
				id="termin-2"
				nomor="Termin 2"
				judul="Cicilan Biaya Pendidikan Semester 1"
				nominal={curSemestersTotal}
				lunas={isSemesterAllLunas}
				status={semesterDitalangi ? "Ditalangi" : undefined}
				forceOpen={isEditingUtama}
			>
				<SemesterCicilanCard {...props} />
			</TerminCard>

			{termin3Sendiri && (
				<TerminCard
					id="termin-3"
					nomor="Termin 3"
					judul="Kontrak Magang / Suhan"
					nominal={formData?.mandiriInterviewNominal || 0}
					lunas={Boolean(
						isInterviewLunas ||
							(formData?.kontrakMagangStatus && formData?.suhanStatus) ||
							formData?.mandiriInterviewStatus,
					)}
					forceOpen={isEditingUtama}
					centang={{
						id: "chk-mandiriInterview",
						disabled: !canEdit,
						onChange: tandaiLunas(
							["kontrakMagangStatus", "suhanStatus", "mandiriInterviewStatus"],
							"mandiriInterviewPaidDate",
						),
					}}
				>
					<TanggalBayar
						label="Tanggal bayar"
						nilai={formData?.mandiriInterviewPaidDate}
						isEditing={isEditingUtama}
						onChange={(v) => handleFieldChange("mandiriInterviewPaidDate", v)}
					/>
					{bukti("mandiri_interview")}
				</TerminCard>
			)}

			{isMandiri && (
				<TerminCard
					id="termin-4"
					nomor="Termin 4"
					judul="Penempatan Magang / Keberangkatan"
					nominal={formData?.mandiriKeberangkatanNominal || 0}
					lunas={Boolean(
						isKeberangkatanLunas || formData?.mandiriKeberangkatanStatus,
					)}
					forceOpen={isEditingUtama}
					centang={{
						id: "chk-mandiriKeberangkatan",
						disabled: !canEdit,
						onChange: tandaiLunas(
							["mandiriKeberangkatanStatus"],
							"mandiriKeberangkatanPaidDate",
						),
					}}
				>
					<TanggalBayar
						label="Tanggal bayar"
						nilai={formData?.mandiriKeberangkatanPaidDate}
						isEditing={isEditingUtama}
						onChange={(v) =>
							handleFieldChange("mandiriKeberangkatanPaidDate", v)
						}
					/>
					{bukti("penempatan_keberangkatan")}
				</TerminCard>
			)}
		</>
	);
}
