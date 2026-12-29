"use client";

import { AbsenSelfiePage } from "@/components/mahasiswa/AbsenSelfiePage";

export default function AbsenOdsPage() {
	return (
		<AbsenSelfiePage
			type="ods"
			title="Presensi On-Duty Service (ODS)"
			description="Catat kehadiran saat Anda bertugas di unit bisnis dan layanan Nusadaya Academy."
			info="Shift operasional hari ini · Unit Bisnis & Layanan Nusadaya"
			steps={[
				"Pastikan Anda sudah berada di lokasi penugasan ODS.",
				"Ambil foto selfie di tempat penugasan dengan pakaian kerja rapi.",
				"Sistem merekam titik GPS dan menyematkannya ke foto.",
			]}
			cta="Buka kamera dan absen"
			permissionNote="Peramban akan meminta izin kamera dan lokasi."
			successTitle="Presensi ODS tercatat"
			successFallback="Kehadiran ODS Anda sudah tersimpan dan masuk ke rekap vokasi."
			modalTitle="Presensi Selfie On-Duty Service"
			modalSubtitle="Unit Bisnis & Layanan Nusadaya"
		/>
	);
}
