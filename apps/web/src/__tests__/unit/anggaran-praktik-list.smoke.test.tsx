import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import {
	PengajuanList,
	SisaBahanList,
} from "@/components/dashboards/finance/AnggaranPraktikLists";

const base: any = {
	id: 1,
	dosenId: 7,
	courseId: 3,
	course: { id: 3, name: "Praktik Barista", code: "PR-01", cohort: 14 },
	dosen: { id: 7, fullName: "Dosen Contoh" },
	daftarKebutuhan: [{}, {}],
	totalNominal: 450000,
	createdAt: "2026-12-12T00:00:00Z",
	updatedAt: "2026-12-12T00:00:00Z",
};
const common = {
	loading: false,
	totalFiltered: 2,
	canManage: true,
	hasFilter: false,
	onReset() {},
	onOpen() {},
};

test("pengajuan: Tinjau untuk menunggu, Detail untuk disetujui, bukti belum ada", () => {
	const html = renderToString(
		<PengajuanList
			{...common}
			items={[
				{ ...base, status: "menunggu" },
				{ ...base, id: 2, status: "disetujui", buktiPencairanUrl: null },
			]}
		/>,
	);
	expect(html).toContain("Tinjau");
	expect(html).toContain("Detail");
	expect(html).toContain("Bukti belum ada");
	expect(html).toContain("Angkatan 14");
	expect(html).not.toContain("Bukti Ada");
});

test("pengajuan: kosong + filter menampilkan Reset Filter", () => {
	const html = renderToString(
		<PengajuanList {...common} items={[]} totalFiltered={0} hasFilter={true} />,
	);
	expect(html).toContain("Reset Filter");
});

test("sisa bahan: tombol Detail dan Lihat Berkas", () => {
	const rep: any = {
		id: 5,
		budgetRequestId: 1,
		dosenId: 7,
		dosen: { id: 7, fullName: "Dosen Contoh" },
		daftarSisaBahan: [{}],
		fileUrl: "/files/1/download",
		createdAt: "2026-12-12T00:00:00Z",
	};
	const html = renderToString(
		<SisaBahanList
			loading={false}
			items={[rep]}
			totalFiltered={1}
			hasFilter={false}
			onReset={() => {}}
			onOpen={() => {}}
		/>,
	);
	expect(html).toContain("Detail");
	expect(html).toContain("Lihat Berkas");
});
