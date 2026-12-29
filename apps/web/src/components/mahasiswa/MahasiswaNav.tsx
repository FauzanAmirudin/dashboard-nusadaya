"use client";

import { CalendarCheck, GraduationCap, Home, User, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Navigasi utama akun mahasiswa (Rombak Panel Mahasiswa): bar bawah di HP,
// baris link di desktop. `match` = awalan alamat yang ikut menyalakan menu.
const NAV_ITEMS = [
	{
		href: "/mahasiswa/dashboard",
		label: "Beranda",
		icon: Home,
		match: ["/mahasiswa/dashboard"],
	},
	{
		href: "/mahasiswa/jadwal",
		label: "Jadwal",
		icon: CalendarCheck,
		match: ["/mahasiswa/jadwal", "/mahasiswa/absen"],
	},
	{
		href: "/mahasiswa/kuliah",
		label: "Kuliah",
		icon: GraduationCap,
		match: ["/mahasiswa/kuliah"],
	},
	{
		href: "/mahasiswa/tagihan",
		label: "Tagihan",
		icon: Wallet,
		match: ["/mahasiswa/tagihan", "/mahasiswa/panel/finance"],
	},
	{
		href: "/mahasiswa/saya",
		label: "Saya",
		icon: User,
		match: ["/mahasiswa/saya", "/mahasiswa/profil", "/mahasiswa/panel"],
	},
];

function isActive(pathname: string, item: (typeof NAV_ITEMS)[number]) {
	return item.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
}

export function MahasiswaDesktopNav() {
	const pathname = usePathname() || "";
	return (
		<nav
			aria-label="Menu mahasiswa"
			className="hidden sm:flex items-center gap-1"
		>
			{NAV_ITEMS.map((item) => {
				const active = isActive(pathname, item);
				return (
					<Link
						key={item.href}
						href={item.href}
						aria-current={active ? "page" : undefined}
						className={`inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 ${
							active
								? "text-[#0517B0]"
								: "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
						}`}
					>
						{item.label}
					</Link>
				);
			})}
		</nav>
	);
}

export function MahasiswaBottomNav() {
	const pathname = usePathname() || "";
	return (
		<nav
			aria-label="Menu mahasiswa"
			className="sm:hidden print:hidden fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-full border border-slate-200 bg-white p-1.5 shadow-sm"
		>
			<ul className="grid grid-cols-5 gap-0">
				{NAV_ITEMS.map((item) => {
					const active = isActive(pathname, item);
					const Icon = item.icon;
					return (
						<li key={item.href}>
							<Link
								href={item.href}
								aria-current={active ? "page" : undefined}
								className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-2 text-[11px] outline-none ${
									active
										? "bg-[#0517B0]/10 font-semibold text-[#0517B0]"
										: "font-medium text-slate-500 focus-visible:bg-slate-100"
								}`}
							>
								<Icon className="h-5 w-5" aria-hidden />
								{item.label}
							</Link>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}
