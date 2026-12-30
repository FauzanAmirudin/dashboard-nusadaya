import type { FinanceProjectionsData } from "@/hooks/useFinanceProjections";
import { formatRupiah } from "@/utils/format";
import { capaianText, formatCompactRupiah } from "./proyeksiFormat";

interface ProyeksiPdfInput {
	data: Pick<FinanceProjectionsData, "streams" | "total">;
	/** Keterangan filter yang sedang dipakai, mis. ["Semua Angkatan", ...]. */
	filter: string[];
	namaFile: string;
}

const KIRI = 15;
const KANAN = 195;
const BIRU = "#0517B0";
const ABU = "#94a3b8";
const TEKS = "#0f172a";
const REDUP = "#64748b";

/** Unduh PDF A4: grafik target vs realisasi, lalu rincian per sumber. */
export async function unduhProyeksiPdf({
	data: { streams, total },
	filter,
	namaFile,
}: ProyeksiPdfInput) {
	const { jsPDF } = await import("jspdf");
	const pdf = new jsPDF({ unit: "mm", format: "a4" });
	const teks = (
		isi: string,
		x: number,
		y: number,
		{
			ukuran = 9,
			warna = TEKS,
			tebal = false,
			rata = "left" as const,
		} = {} as {
			ukuran?: number;
			warna?: string;
			tebal?: boolean;
			rata?: "left" | "right";
		},
	) => {
		pdf.setFont("helvetica", tebal ? "bold" : "normal");
		pdf.setFontSize(ukuran);
		pdf.setTextColor(warna);
		pdf.text(isi, x, y, { align: rata });
	};
	const garis = (y: number) => {
		pdf.setDrawColor("#e2e8f0");
		pdf.line(KIRI, y, KANAN, y);
	};

	// Kepala
	teks("Proyeksi Target & Realisasi Pendapatan", KIRI, 20, {
		ukuran: 16,
		tebal: true,
	});
	teks(filter.join("  |  "), KIRI, 27, { warna: REDUP });
	teks(
		`Dicetak ${new Date().toLocaleDateString("id-ID", { dateStyle: "long" })}`,
		KANAN,
		27,
		{ warna: REDUP, rata: "right" },
	);
	garis(31);
	teks("Total uang masuk", KIRI, 38, { warna: REDUP });
	teks(formatRupiah(total.realisasi), KIRI, 45, {
		ukuran: 15,
		warna: BIRU,
		tebal: true,
	});
	teks(
		`dari target ${formatRupiah(total.target)} (${total.percentage}%)`,
		KANAN,
		45,
		{ rata: "right" },
	);

	// Grafik batang mendatar
	let y = 57;
	teks("Grafik per sumber", KIRI, y, { ukuran: 11, tebal: true });
	pdf.setFillColor(ABU);
	pdf.rect(142, y - 2.5, 3, 3, "F");
	teks("Target", 147, y, { ukuran: 8, warna: REDUP });
	pdf.setFillColor(BIRU);
	pdf.rect(162, y - 2.5, 3, 3, "F");
	teks("Realisasi masuk", 167, y, { ukuran: 8, warna: REDUP });
	y += 8;
	const awal = 60;
	const panjang = 110;
	const terbesar = Math.max(
		1,
		...streams.flatMap((s) => [s.target, s.realisasi]),
	);
	for (const s of streams) {
		teks(s.label, KIRI, y + 3.5, { ukuran: 8.5 });
		for (const [nilai, warna, dy] of [
			[s.target, ABU, 0],
			[s.realisasi, BIRU, 4],
		] as const) {
			const lebar = (nilai / terbesar) * panjang;
			pdf.setFillColor(warna);
			if (lebar > 0) pdf.rect(awal, y + dy, lebar, 3.2, "F");
			teks(formatCompactRupiah(nilai), awal + lebar + 2, y + dy + 2.6, {
				ukuran: 7,
				warna: REDUP,
			});
		}
		y += 11;
	}

	// Rincian per sumber
	y += 6;
	teks("Rincian per sumber", KIRI, y, { ukuran: 11, tebal: true });
	y += 7;
	const kolom = [95, 128, 163, KANAN];
	teks("Sumber pendapatan", KIRI, y, { ukuran: 8, warna: REDUP });
	["Target", "Realisasi masuk", "Sisa / surplus", "Capaian"].forEach((k, i) => {
		teks(k, kolom[i], y, { ukuran: 8, warna: REDUP, rata: "right" });
	});
	garis(y + 2);
	y += 7;
	for (const r of [
		...streams,
		{ ...total, label: "Total Agregat Institusi" },
	]) {
		const tebal = !("category" in r);
		if (tebal) garis(y - 4.5);
		const selisih =
			r.target <= 0
				? "-"
				: r.realisasi >= r.target
					? `+${formatRupiah(r.surplus)}`
					: `-${formatRupiah(r.sisa)}`;
		teks(r.label, KIRI, y, { tebal });
		[formatRupiah(r.target), formatRupiah(r.realisasi), selisih].forEach(
			(isi, i) => {
				teks(isi, kolom[i], y, { ukuran: 8.5, tebal, rata: "right" });
			},
		);
		teks(r.target > 0 ? `${r.percentage}%` : "-", KANAN, y, {
			tebal,
			rata: "right",
		});
		teks(
			`Per bulan ${formatRupiah(Math.round(r.target / 12))}, per semester ${formatRupiah(Math.round(r.target / 2))}`,
			KIRI,
			y + 4,
			{ ukuran: 7, warna: REDUP },
		);
		teks(capaianText(r), KANAN, y + 4, {
			ukuran: 7,
			warna: REDUP,
			rata: "right",
		});
		y += 11;
	}

	teks("OneData Nusadaya - Panel Finance", KIRI, 287, {
		ukuran: 7,
		warna: REDUP,
	});
	pdf.save(namaFile);
}
