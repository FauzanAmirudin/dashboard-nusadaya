"use client";

import { useEffect, useState } from "react";
import { KrsSaya } from "@/components/mahasiswa/KrsSaya";
import { NilaiKhs } from "@/components/mahasiswa/NilaiKhs";
import { PengajuanStatus } from "@/components/mahasiswa/PengajuanStatus";
import { api } from "@/lib/eden";

/**
 * Menu Kuliah: KRS Saya → Nilai & KHS → Pengajuan status.
 * Alurnya tetap: KRS diperiksa PA, KHS diterbitkan Akademik,
 * cuti/aktif kembali/mundur diputuskan PA → Akademik → Direksi.
 */
export default function KuliahPage() {
	const [studentId, setStudentId] = useState<number | null>(null);

	useEffect(() => {
		api.mahasiswa.me.get().then((res) => {
			const me = res.data?.success ? (res.data.data as { id?: number }) : null;
			if (me?.id) setStudentId(me.id);
		});
	}, []);

	return (
		<div className="max-w-3xl space-y-10 pb-12">
			<header className="space-y-1">
				<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Kuliah</h1>
				<p className="text-sm text-slate-500">
					KRS, nilai, KHS, dan pengajuan status kuliah.
				</p>
			</header>

			<KrsSaya />

			{studentId && <NilaiKhs studentId={studentId} />}

			<div id="pengajuan">
				<PengajuanStatus />
			</div>
		</div>
	);
}
