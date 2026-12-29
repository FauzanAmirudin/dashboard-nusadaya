"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getJson } from "./portal-shared";

/** Lonceng notifikasi (P3): jumlah belum dibaca, dimuat ulang tiap pindah halaman. */
export function NotifikasiBell() {
	const pathname = usePathname();
	const [unread, setUnread] = useState(0);

	useEffect(() => {
		// pathname dipakai sebagai pemicu muat ulang saat pindah halaman
		void pathname;
		getJson<{ unread: number }>("/mahasiswa/notifikasi").then((d) =>
			setUnread(d?.unread ?? 0),
		);
	}, [pathname]);

	return (
		<Link
			href="/mahasiswa/notifikasi"
			aria-label={
				unread > 0 ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"
			}
			className="relative flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
		>
			<Bell className="h-5 w-5" aria-hidden />
			{unread > 0 && (
				<span className="absolute right-1.5 top-1.5 min-w-4 rounded-full bg-[#0517B0] px-1 text-center text-[10px] font-semibold leading-4 text-white">
					{unread > 9 ? "9+" : unread}
				</span>
			)}
		</Link>
	);
}
