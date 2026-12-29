import { describe, expect, it } from "bun:test";
import { PANEL_STATUS_CONFIG } from "@/utils/status";
import { KATEGORI, statusKategori } from "@/utils/status-kategori";

describe("statusKategori", () => {
	it("memetakan keputusan warna 9 Des 2026", () => {
		expect(statusKategori("kesiapan", "ACC")).toBe("selesai");
		expect(statusKategori("kesiapan", "AMAN")).toBe("menunggu");
		expect(statusKategori("nilai", "AMAN")).toBe("selesai");
		expect(statusKategori("tagihan", "DANA_TALANGAN")).toBe("info");
		expect(statusKategori("tagihan", "BELUM_BAYAR")).toBe("perlu");
		expect(statusKategori("absensi", "izin")).toBe("info");
		expect(statusKategori("absensi", "sakit")).toBe("info");
		expect(statusKategori("absensi", "alpha")).toBe("bermasalah");
	});

	it("semua bentuk menunggu jadi satu kategori", () => {
		expect(statusKategori("krs", "diajukan")).toBe("menunggu");
		expect(statusKategori("pengajuan", "menunggu_akademik")).toBe("menunggu");
		expect(statusKategori("profil", "menunggu")).toBe("menunggu");
		expect(statusKategori("crm", "MENUNGGU_REVIEW")).toBe("menunggu");
	});

	it("semua bentuk ditolak jadi bermasalah", () => {
		for (const area of ["krs", "pengajuan", "profil"] as const)
			expect(statusKategori(area, "ditolak")).toBe("bermasalah");
	});

	it("status tak dikenal jatuh ke info", () => {
		expect(statusKategori("krs", "entah")).toBe("info");
		expect(statusKategori("krs", null)).toBe("info");
	});

	it("warna panel staf mengikuti kategori yang sama", () => {
		expect(PANEL_STATUS_CONFIG.ACC.bg).toBe(KATEGORI.selesai.bg);
		expect(PANEL_STATUS_CONFIG.AMAN.text).toBe(KATEGORI.menunggu.text);
		expect(PANEL_STATUS_CONFIG.BUTUH_PERHATIAN.border).toBe(
			KATEGORI.bermasalah.border,
		);
	});
});
