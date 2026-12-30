import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { KopSurat } from "./KopSurat";

const ANGKA = [
	"",
	"Satu",
	"Dua",
	"Tiga",
	"Empat",
	"Lima",
	"Enam",
	"Tujuh",
	"Delapan",
	"Sembilan",
	"Sepuluh",
];

/** 1 → "1 (Satu)" */
export const semesterTeks = (n: number) =>
	ANGKA[n] ? `${n} (${ANGKA[n]})` : String(n);

/** Kode kelas "MKK-09-KelasA-16" dicetak sebagai kode mata kuliah "MKK-09". */
export const kodeMk = (code?: string | null) =>
	code?.replace(/-Kelas[A-Za-z0-9]*-\d+$/, "") || "-";

/** Tabel dokumen akademik: garis hitam tipis, judul kolom biru muda.
 * Lebar dikurangi 2px agar garis kanan tidak terpotong tepi area cetak. */
export const TABEL_DOKUMEN =
	"mt-8 w-[calc(100%-2px)] border-collapse text-[10pt] [&_tr]:break-inside-avoid [&_tr]:align-top [&_th]:border [&_th]:border-black [&_th]:bg-[#BDD7EE] [&_th]:px-1.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-black [&_td]:px-1.5 [&_td]:py-1 [&_th]:[print-color-adjust:exact]";

/** Versi rapat: 35 MK (seluruh kurikulum) muat satu lembar A4.
 * shortcut: muat sampai ±37 baris, setel lagi bila kurikulum bertambah. */
const TABEL_RAPAT =
	"mt-2.5 text-[8.5pt] leading-[1.15] [&_th]:px-[5px] [&_th]:py-px [&_td]:px-[5px] [&_td]:py-px";

/** Lembar KRS/KHS/transkrip mengikuti contoh dokumen kampus. */
export function DokumenAkademik({
	judul,
	nomor,
	identitas,
	ringkasan,
	rapat = false,
	children,
}: {
	judul: ReactNode;
	nomor?: string;
	/** Dua pasang [label, isi] per baris: kiri lalu kanan. */
	identitas: [string, ReactNode][];
	/** Dicetak di kiri tanda tangan. */
	ringkasan?: ReactNode;
	rapat?: boolean;
	children: ReactNode;
}) {
	return (
		<div className="font-dokumen min-w-[40rem] bg-white text-[12pt] leading-snug text-black">
			<div className={cn(rapat && "mx-auto w-[82%]")}>
				<KopSurat />
			</div>

			<h1 className={cn("text-center font-bold", rapat ? "mt-2.5" : "mt-6")}>
				{judul}
			</h1>
			{nomor && <p className="text-center text-[10pt]">Nomor: {nomor}</p>}

			<div
				className={cn(
					"grid grid-cols-[8.5rem_1rem_1fr_5rem_1rem_8rem] font-bold",
					rapat ? "mt-3 gap-y-1" : "mt-5 gap-y-3",
				)}
			>
				{identitas.map(([label, isi]) => (
					<Fragment key={label}>
						<span>{label}</span>
						<span>:</span>
						<span className="pr-4">{isi || "-"}</span>
					</Fragment>
				))}
			</div>

			{children}

			<div
				className={cn(
					"grid grid-cols-[56%_1fr] break-inside-avoid",
					rapat ? "mt-3 text-[10.5pt]" : "mt-8",
				)}
			>
				<div>{ringkasan}</div>
				<div>
					<p>
						Bandar Lampung,{" "}
						{new Date().toLocaleDateString("id-ID", {
							day: "numeric",
							month: "long",
							year: "numeric",
						})}
					</p>
					<p>Diketahui oleh:</p>
					<p>Ketua Program Studi D3 Perhotelan</p>
					<p
						className={cn(
							"whitespace-nowrap font-bold underline",
							rapat ? "mt-14" : "mt-20",
						)}
					>
						Dr. (c) Hermawan, S.HI., M.H., CM.
					</p>
				</div>
			</div>
		</div>
	);
}

const LEBAR = {
	no: "w-[5%]",
	kode: "w-[13%]",
	semester: "w-[10%]",
	sks: "w-[7%]",
	nilai: "w-[8%]",
	keterangan: "w-[16%]",
};
/** Kolom angka dipersempit agar nama mata kuliah muat satu baris. */
const LEBAR_RAPAT: typeof LEBAR = {
	no: "w-[4%]",
	kode: "w-[10%]",
	semester: "w-[9%]",
	sks: "w-[6%]",
	nilai: "w-[7%]",
	keterangan: "w-[11%]",
};

/** Tabel nilai untuk KHS dan transkrip (transkrip menampilkan kolom semester). */
export function TabelNilai({
	grades,
	denganSemester = false,
	rapat = false,
}: {
	grades: any[];
	denganSemester?: boolean;
	rapat?: boolean;
}) {
	const lebar = rapat ? LEBAR_RAPAT : LEBAR;
	return (
		<table className={cn(TABEL_DOKUMEN, rapat && TABEL_RAPAT)}>
			<thead>
				<tr>
					<th className={lebar.no}>No.</th>
					<th className={lebar.kode}>Kode MK</th>
					<th>Mata Kuliah</th>
					{denganSemester && <th className={lebar.semester}>Semester</th>}
					<th className={lebar.sks}>SKS</th>
					<th className={lebar.nilai}>Nilai</th>
					<th className={lebar.nilai}>Grade</th>
					<th className={lebar.keterangan}>Keterangan</th>
				</tr>
			</thead>
			<tbody>
				{grades.length === 0 && (
					<tr>
						<td colSpan={8} className="text-center italic">
							Belum ada nilai
						</td>
					</tr>
				)}
				{grades.map((g, idx) => {
					const dinilai =
						g.grade && g.grade !== "-" && g.status !== "BELUM_DINILAI";
					return (
						<tr key={`${g.courseId}-${g.code}-${g.semester}`}>
							<td>{idx + 1}</td>
							<td>{kodeMk(g.code)}</td>
							<td>{g.name}</td>
							{denganSemester && (
								<td className="text-center">{g.semester || 1}</td>
							)}
							<td className="text-center">{g.sks}</td>
							<td className="text-center">{dinilai ? g.finalScore : "-"}</td>
							<td className="text-center">{g.grade || "-"}</td>
							<td className="text-center">
								{!dinilai
									? "Belum dinilai"
									: g.isPassed
										? "Lulus"
										: "Mengulang"}
							</td>
						</tr>
					);
				})}
			</tbody>
		</table>
	);
}
