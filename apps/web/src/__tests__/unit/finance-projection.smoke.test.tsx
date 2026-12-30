import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { FinanceProjectionTable } from "@/components/dashboards/finance/FinanceProjectionTable";
import { FinanceStreamCards } from "@/components/dashboards/finance/FinanceStreamCards";

const streams: any[] = [
	{
		category: "pmb",
		label: "PMB (Registrasi Awal)",
		subLabel: "Biaya masuk",
		target: 125_000_000,
		realisasi: 2_000_000,
		percentage: 1.6,
		sisa: 123_000_000,
		surplus: 0,
	},
];
const total = {
	target: 125_000_000,
	realisasi: 2_000_000,
	percentage: 1.6,
	sisa: 123_000_000,
	surplus: 0,
};

test("kartu proyeksi: tombol Ubah Target hanya untuk yang berhak", () => {
	const props = { streams, total, selectedCohort: "all", onOpenEditModal() {} };
	const withEdit = renderToString(
		<FinanceStreamCards {...props} canEdit={true} />,
	);
	const noEdit = renderToString(
		<FinanceStreamCards {...props} canEdit={false} />,
	);
	expect(withEdit).toContain("Ubah Target");
	expect(noEdit).not.toContain("Ubah Target");
	expect(withEdit).toContain("PMB (Registrasi Awal)");
	expect(withEdit).toContain("Total Agregat Eksekutif");
});

test("tabel rincian memuat target per bulan dan per semester", () => {
	const html = renderToString(
		<FinanceProjectionTable streams={streams} total={total} />,
	);
	expect(html).toContain("/bln");
	expect(html).toContain("/sem");
	expect(html).toContain("Total Agregat Institusi");
});

test("grafik komparasi: empat mode, toggle metrik, dan skala Y tetap ada", async () => {
	const { FinanceComparisonChart } = await import(
		"@/components/dashboards/finance/FinanceComparisonChart"
	);
	const html = renderToString(
		<FinanceComparisonChart
			streams={streams}
			total={total}
			cohortBreakdown={[]}
			selectedCohort="all"
		/>,
	);
	for (const t of [
		"Bar Komparasi",
		"Trend &amp; Garis %",
		"Distribusi Donut",
		"Komparasi Angkatan",
		"Target",
		"Realisasi Masuk",
		"Skala Y",
		"Total Capaian",
	]) {
		expect(html).toContain(t);
	}
});

test("sumber tanpa target: tertulis belum diisi, bukan tercapai", () => {
	const kosong = [
		{ ...streams[0], target: 0, percentage: 0, sisa: 0, surplus: 2_000_000 },
	];
	const kartu = renderToString(
		<FinanceStreamCards
			streams={kosong}
			total={total}
			selectedCohort="all"
			canEdit={false}
			onOpenEditModal={() => {}}
		/>,
	);
	const tabel = renderToString(
		<FinanceProjectionTable streams={kosong} total={total} />,
	);
	expect(kartu).toContain("Target belum diisi");
	expect(kartu).not.toContain("Target Terpenuhi");
	expect(tabel).toContain("Target belum diisi");
});
