import { useEffect } from "react";

/**
 * Jaga posisi gulir area utama (<main>) saat isi halaman sempat diganti
 * kerangka "memuat" lalu kembali (mis. setelah unggah berkas). Bila tinggi isi
 * turun drastis lalu pulih, posisi sebelum turun dipulihkan. Ganti `resetKey`
 * (mis. tab aktif) untuk memulai ulang.
 */
export function useKeepScroll(resetKey: string) {
	useEffect(() => {
		const main = document.querySelector("main");
		if (!main) return;
		let top = main.scrollTop;
		let stableHeight = main.scrollHeight;
		let collapsed = false;

		const isCollapsed = () => main.scrollHeight < stableHeight * 0.8;
		const onScroll = () => {
			if (collapsed || isCollapsed()) return;
			top = main.scrollTop;
			stableHeight = main.scrollHeight;
		};
		const check = () => {
			if (isCollapsed()) {
				collapsed = true;
				return;
			}
			if (collapsed) {
				collapsed = false;
				requestAnimationFrame(() => {
					if (main.scrollTop < top) main.scrollTop = top;
				});
			}
			stableHeight = Math.max(main.scrollHeight, 1);
		};

		main.addEventListener("scroll", onScroll, { passive: true });
		const ro = new ResizeObserver(check);
		for (const child of Array.from(main.children)) ro.observe(child);
		const mo = new MutationObserver(() => {
			ro.disconnect();
			for (const child of Array.from(main.children)) ro.observe(child);
			check();
		});
		mo.observe(main, { childList: true });
		return () => {
			main.removeEventListener("scroll", onScroll);
			ro.disconnect();
			mo.disconnect();
		};
	}, [resetKey]);
}
