import {
	DokumenAkademik,
	kodeMk,
	semesterTeks,
	TABEL_DOKUMEN,
} from "./DokumenAkademik";

type KrsDocumentProps = {
	name?: string | null;
	nim?: string | null;
	program?: string | null;
	semester: number;
	/** Nama periode, mis. "2026/2027 Ganjil"; yang dicetak hanya tahunnya. */
	termName?: string | null;
	courses: {
		code: string | null;
		name: string | null;
		sks: number;
		dosen: string | null;
	}[];
	totalSks: number;
};

/** Lembar KRS sesuai contoh dokumen kampus, dipakai cetak staf dan mahasiswa. */
export function KrsDocument({
	name,
	nim,
	program,
	semester,
	termName,
	courses,
	totalSks,
}: KrsDocumentProps) {
	return (
		<DokumenAkademik
			judul={
				<>
					KARTU RENCANA STUDI
					<br />
					(K R S)
				</>
			}
			identitas={[
				["Nama", name],
				["NIM", nim],
				["Program Studi", program],
				["Semester", semesterTeks(semester)],
				["Tahun Akademik", termName?.match(/\d{4}\/\d{4}/)?.[0]],
			]}
		>
			<table className={TABEL_DOKUMEN}>
				<thead>
					<tr>
						<th className="w-[5%]">No.</th>
						<th className="w-[13%]">Kode MK</th>
						<th>Mata Kuliah</th>
						<th className="w-[10%] text-left">SKS</th>
						<th className="w-[32%]">Dosen</th>
					</tr>
				</thead>
				<tbody>
					{courses.length === 0 && (
						<tr>
							<td colSpan={5} className="text-center italic">
								Belum ada mata kuliah di KRS periode ini
							</td>
						</tr>
					)}
					{courses.map((c, idx) => (
						<tr key={`${c.code}-${c.name}`}>
							<td>{idx + 1}</td>
							<td>{kodeMk(c.code)}</td>
							<td>{c.name || "-"}</td>
							<td>{c.sks}</td>
							<td>{c.dosen || "-"}</td>
						</tr>
					))}
				</tbody>
			</table>

			<p className="mt-6">Total SKS Semester Ini : {totalSks} SKS</p>
		</DokumenAkademik>
	);
}
