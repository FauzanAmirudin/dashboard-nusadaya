import { redirect } from "next/navigation";

// Absen kuliah pindah ke menu Jadwal: daftar kelas disaring di server dan
// status "sudah absen" tidak hilang saat halaman dimuat ulang.
export default function AbsenKuliahRedirect() {
	redirect("/mahasiswa/jadwal");
}
