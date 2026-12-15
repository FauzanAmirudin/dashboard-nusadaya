import { redirect } from "next/navigation";

// Panel Keuangan mahasiswa pindah ke menu Tagihan (Rombak Panel Mahasiswa).
export default function FinancePanelRedirect() {
	redirect("/mahasiswa/tagihan");
}
