"use client";

import { LogOut, User, UserCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { AvatarPersonFallback } from "../ui/AvatarPersonFallback";
import { Avatar, AvatarImage } from "../ui/avatar";
import { MahasiswaDesktopNav } from "./MahasiswaNav";
import { NotifikasiBell } from "./NotifikasiBell";

export function MahasiswaHeader() {
	const { user, logout } = useAuthStore();
	const router = useRouter();
	const [mounted, setMounted] = useState(false);
	const [studentData, setStudentData] = useState<any>(null);
	const [showLogoutDialog, setShowLogoutDialog] = useState(false);
	const [isLoggingOut, setIsLoggingOut] = useState(false);

	useEffect(() => {
		setMounted(true);

		const fetchMe = async () => {
			if (user?.role === "mahasiswa") {
				const res = await api.mahasiswa.me.get();
				if (res.data?.success) {
					setStudentData(res.data.data);
				}
			}
		};
		fetchMe();
		window.addEventListener("mahasiswa:foto-diperbarui", fetchMe);
		return () =>
			window.removeEventListener("mahasiswa:foto-diperbarui", fetchMe);
	}, [user]);

	const handleLogout = async () => {
		setIsLoggingOut(true);
		try {
			await api.auth.logout.post();
			logout();
			router.push("/login");
		} catch (error) {
			console.error(error);
		} finally {
			setIsLoggingOut(false);
			setShowLogoutDialog(false);
		}
	};

	if (!mounted) return null;

	return (
		<>
			{/* Ponsel & tablet: kartu mengambang; desktop (lg): bar penuh */}
			<header className="sticky top-0 z-40 w-full px-3 pt-3 sm:px-6 lg:border-b lg:border-slate-200 lg:bg-white lg:px-0 lg:pt-0 print:hidden">
				<div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 rounded-full border border-slate-200 bg-white pl-4 pr-2 shadow-sm lg:h-16 lg:rounded-none lg:border-0 lg:px-6 lg:shadow-none">
					<div className="flex items-center gap-6 min-w-0">
						<Link
							href="/mahasiswa/dashboard"
							className="flex min-h-11 items-center gap-2"
						>
							<Image
								src="/icon.svg"
								alt="Logo OneData Nusadaya"
								width={32}
								height={32}
							/>
							<span className="hidden whitespace-nowrap font-bold text-slate-800 lg:inline-block">
								OneData Nusadaya
							</span>
						</Link>
						<MahasiswaDesktopNav />
					</div>

					<div className="flex items-center gap-2">
						<NotifikasiBell />
						{studentData && (
							<DropdownMenu>
								<DropdownMenuTrigger
									aria-label="Menu akun"
									className="flex min-h-11 items-center gap-3 rounded-lg p-1.5 outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
								>
									<div className="hidden lg:block text-right">
										<p className="text-sm font-semibold text-slate-800 leading-tight">
											{studentData.name}
										</p>
										<p className="text-xs text-slate-500">{studentData.nim}</p>
									</div>
									<Avatar className="h-9 w-9 border border-slate-200 cursor-pointer hover:opacity-80 transition-opacity">
										<AvatarImage
											src={
												studentData.profilePhotoUrl
													? `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}${studentData.profilePhotoUrl}`
													: ""
											}
										/>
										<AvatarPersonFallback />
									</Avatar>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end" className="w-56">
									<DropdownMenuGroup>
										<DropdownMenuLabel>Akun Mahasiswa</DropdownMenuLabel>
									</DropdownMenuGroup>
									<DropdownMenuSeparator />
									<DropdownMenuItem
										className="cursor-pointer"
										onClick={() => router.push("/mahasiswa/profil")}
									>
										<UserCircle className="w-4 h-4 mr-2 text-slate-500" />
										Profil & Pengaturan
									</DropdownMenuItem>
									<DropdownMenuSeparator />
									<DropdownMenuItem
										className="text-st-bermasalah-solid focus:text-st-bermasalah-fg cursor-pointer"
										onClick={() => setShowLogoutDialog(true)}
									>
										<LogOut className="w-4 h-4 mr-2" />
										Keluar
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						)}
					</div>
				</div>
			</header>

			{/* LOGOUT CONFIRMATION DIALOG */}
			<AlertDialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Konfirmasi Keluar</AlertDialogTitle>
						<AlertDialogDescription>
							Apakah Anda yakin ingin keluar dari portal? Anda harus memasukkan
							kredensial login Anda lagi untuk mengakses aplikasi.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isLoggingOut}>Batal</AlertDialogCancel>
						<AlertDialogAction
							onClick={(e) => {
								e.preventDefault();
								handleLogout();
							}}
							disabled={isLoggingOut}
							className="bg-st-bermasalah-solid hover:bg-st-bermasalah-solid/90 text-white"
						>
							{isLoggingOut ? "Keluar..." : "Ya, Keluar"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
