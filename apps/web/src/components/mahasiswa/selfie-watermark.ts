// Dipindah dari SelfieCheckinModal.tsx (batas 1000 baris), isi tidak diubah.

// Helper Haversine formula untuk menghitung jarak GPS ke kampus (dalam meter)
export function calculateDistanceMeters(
	lat1: number,
	lon1: number,
	lat2: number,
	lon2: number,
): number {
	const R = 6371000;
	const dLat = ((lat2 - lat1) * Math.PI) / 180;
	const dLon = ((lon2 - lon1) * Math.PI) / 180;
	const a =
		Math.sin(dLat / 2) * Math.sin(dLat / 2) +
		Math.cos((lat1 * Math.PI) / 180) *
			Math.cos((lat2 * Math.PI) / 180) *
			Math.sin(dLon / 2) *
			Math.sin(dLon / 2);
	const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
	return Math.round(R * c);
}

/** Menggambar watermark presensi (nama, NIM, waktu WIB, GPS) di foto selfie. */
export function drawCheckinWatermark(
	ctx: CanvasRenderingContext2D,
	{
		width,
		height,
		studentName,
		studentNim,
		coords,
		distanceMeters,
	}: {
		width: number;
		height: number;
		studentName?: string;
		studentNim?: string;
		coords: { latitude: number; longitude: number; accuracy: number };
		distanceMeters: number | null;
	},
) {
	// 2. Render watermark container di sudut kiri bawah
	const boxHeight = 160;
	const boxY = height - boxHeight;

	// Gradient overlay gelap
	const gradient = ctx.createLinearGradient(0, boxY - 30, 0, height);
	gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
	gradient.addColorStop(0.3, "rgba(10, 15, 30, 0.75)");
	gradient.addColorStop(1, "rgba(10, 15, 30, 0.95)");
	ctx.fillStyle = gradient;
	ctx.fillRect(0, boxY - 30, width, boxHeight + 30);

	// Garis aksen biru/emas Nusadaya
	ctx.fillStyle = "#3B82F6";
	ctx.fillRect(0, height - 6, width, 6);

	// Format tanggal & jam
	const now = new Date();
	const dateFormatted = new Intl.DateTimeFormat("id-ID", {
		timeZone: "Asia/Jakarta",
		weekday: "long",
		day: "numeric",
		month: "long",
		year: "numeric",
	}).format(now);

	const timeFormatted = new Intl.DateTimeFormat("id-ID", {
		timeZone: "Asia/Jakarta",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	})
		.format(now)
		.replace(/\./g, ":");

	const latStr = coords.latitude.toFixed(6);
	const lonStr = coords.longitude.toFixed(6);

	// Teks Watermark
	ctx.textAlign = "left";
	ctx.textBaseline = "middle";

	// Baris 1: Brand & Sistem
	ctx.font = "bold 20px sans-serif";
	ctx.fillStyle = "#F8FAFC";
	ctx.fillText(
		"NUSADAYA ACADEMY BANDAR LAMPUNG — PRESENSI TERVERIFIKASI",
		24,
		boxY + 20,
	);

	// Baris 2: Mahasiswa & NIM
	ctx.font = "600 17px sans-serif";
	ctx.fillStyle = "#60A5FA";
	ctx.fillText(
		`Mahasiswa: ${studentName}  |  NIM: ${studentNim}`,
		24,
		boxY + 50,
	);

	// Baris 3: Waktu WIB
	ctx.font = "15px sans-serif";
	ctx.fillStyle = "#E2E8F0";
	ctx.fillText(
		`Waktu: ${dateFormatted} pukul ${timeFormatted} WIB`,
		24,
		boxY + 80,
	);

	// Baris 4: Koordinat GPS & Akurasi
	ctx.font = "14px monospace";
	ctx.fillStyle = "#94A3B8";
	ctx.fillText(
		`GPS: Lat ${latStr}, Long ${lonStr}  (Akurasi: ±${coords.accuracy}m)`,
		24,
		boxY + 110,
	);

	// Baris 5: Anti-spoofing security tag & verifikasi radius kampus
	ctx.font = "12px sans-serif";
	ctx.fillStyle = "#22C55E";
	ctx.fillText(
		`● Terverifikasi di Lingkungan Kampus Bandar Lampung (${distanceMeters ?? 0}m dari titik pusat)`,
		24,
		boxY + 135,
	);
}
