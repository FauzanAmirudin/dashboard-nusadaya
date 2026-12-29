/** Kop surat resmi Nusadaya Academy (gambar dari kampus, sudah termasuk garis bawah). */
export function KopSurat({ className = "" }: { className?: string }) {
	return (
		<img
			src="/kop-nusadaya.png"
			alt="Kop Nusadaya Academy"
			className={`block h-auto w-full ${className}`}
		/>
	);
}
