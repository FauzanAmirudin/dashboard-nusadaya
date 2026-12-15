/**
 * Label status kehadiran yang seragam di portal mahasiswa dan panel staf.
 * Nilai di database tetap huruf kecil: hadir, terlambat, sakit, izin, alpha (tampil sebagai "Tanpa Keterangan").
 */
export const ATTENDANCE_STATUS_LABEL: Record<string, string> = {
	hadir: "Hadir",
	terlambat: "Terlambat",
	sakit: "Sakit",
	izin: "Izin",
	alpha: "Tanpa Keterangan",
	alpa: "Tanpa Keterangan",
};

export const attendanceStatusLabel = (status?: string | null) =>
	ATTENDANCE_STATUS_LABEL[(status || "").toLowerCase()] ?? status ?? "";
