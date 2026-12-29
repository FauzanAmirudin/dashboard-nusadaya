"use client";

import { Copy, Loader2, Save, User, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/store";
import type { ProfileFormData } from "./profile-form";

/** Seksi 4–5 formulir edit (Orang Tua & Wali, PMB) + bilah simpan. */
export function EditSectionsB({
	formData,
	updateData,
	ayah,
	ibu,
	wali,
	paUsers,
	copyFromAyah,
	copyFromIbu,
	isSaving,
	setIsEditMode,
	fetchAllStudentData,
	handleSaveProfile,
}: {
	formData: ProfileFormData;
	updateData: (key: keyof ProfileFormData, value: any) => void;
	ayah: any;
	ibu: any;
	wali: any;
	paUsers: any[];
	copyFromAyah: () => void;
	copyFromIbu: () => void;
	isSaving: boolean;
	setIsEditMode: (v: boolean) => void;
	fetchAllStudentData: () => Promise<void>;
	handleSaveProfile: () => void;
}) {
	const { user } = useAuthStore();
	return (
		<>
			{/* Section 4: Data Orang Tua & Wali */}
			<Card className="border-slate-200 bg-white shadow-none">
				<CardHeader className="px-4 pt-5 pb-0 sm:px-6">
					<CardTitle className="text-base font-semibold text-slate-900">
						4. Data Lengkap Orang Tua & Wali
					</CardTitle>
				</CardHeader>
				<CardContent className="p-4 sm:p-6 space-y-6">
					{/* Form Ayah */}
					<div className="border border-slate-200 rounded-xl p-4.5 bg-slate-50/40 space-y-3.5">
						<div className="flex items-center justify-between pb-2 border-b border-slate-200">
							<h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
								<User className="w-4 h-4 text-blue-600" /> Data Ayah Kandung
							</h4>
							<div className="flex items-center gap-2">
								<Label className="text-[11px] text-slate-500">Status:</Label>
								<Select
									value={formData.ayahStatus}
									onValueChange={(val) => updateData("ayahStatus", val)}
								>
									<SelectTrigger className="h-7 text-xs w-28 bg-white">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Hidup">Hidup</SelectItem>
										<SelectItem value="Meninggal">Meninggal</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
							<div>
								<Label className="text-[11px] font-semibold">
									Nama Lengkap Ayah
								</Label>
								<Input
									value={formData.ayahName}
									onChange={(e) => updateData("ayahName", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Nama ayah kandung"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									Tempat Lahir
								</Label>
								<Input
									value={formData.ayahBirthPlace}
									onChange={(e) => updateData("ayahBirthPlace", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Kota kelahiran"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									Tanggal Lahir
								</Label>
								<Input
									type="date"
									value={formData.ayahBirthDate}
									onChange={(e) => updateData("ayahBirthDate", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
								/>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
							<div>
								<Label className="text-[11px] font-semibold">Agama</Label>
								<Select
									value={formData.ayahReligion}
									onValueChange={(val) => updateData("ayahReligion", val)}
								>
									<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white">
										<SelectValue placeholder="Pilih Agama" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Islam">Islam</SelectItem>
										<SelectItem value="Kristen Protestan">
											Kristen Protestan
										</SelectItem>
										<SelectItem value="Kristen Katolik">
											Kristen Katolik
										</SelectItem>
										<SelectItem value="Hindu">Hindu</SelectItem>
										<SelectItem value="Buddha">Buddha</SelectItem>
										<SelectItem value="Khonghucu">Khonghucu</SelectItem>
									</SelectContent>
								</Select>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									Pendidikan Terakhir
								</Label>
								<Input
									value={formData.ayahEducation}
									onChange={(e) => updateData("ayahEducation", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="SMA / S1 / S2..."
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">Pekerjaan</Label>
								<Input
									value={formData.ayahJob}
									onChange={(e) => updateData("ayahJob", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="PNS / Swasta / Wiraswasta..."
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									No. Handphone / WA
								</Label>
								<Input
									value={formData.ayahPhone}
									onChange={(e) => updateData("ayahPhone", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 font-mono bg-white"
									placeholder="08xxxxxxxxxx"
								/>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
							<div>
								<Label className="text-[11px] font-semibold">
									Alamat Email Ayah
								</Label>
								<Input
									type="email"
									value={formData.ayahEmail}
									onChange={(e) => updateData("ayahEmail", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="email.ayah@example.com"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									Alamat Lengkap Tinggal Ayah
								</Label>
								<Input
									value={formData.ayahAddress}
									onChange={(e) => updateData("ayahAddress", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Alamat tempat tinggal ayah"
								/>
							</div>
						</div>
					</div>

					{/* Form Ibu */}
					<div className="border border-slate-200 rounded-xl p-4.5 bg-slate-50/40 space-y-3.5">
						<div className="flex items-center justify-between pb-2 border-b border-slate-200">
							<h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
								<User className="w-4 h-4 text-rose-500" /> Data Ibu Kandung
							</h4>
							<div className="flex items-center gap-2">
								<Label className="text-[11px] text-slate-500">Status:</Label>
								<Select
									value={formData.ibuStatus}
									onValueChange={(val) => updateData("ibuStatus", val)}
								>
									<SelectTrigger className="h-7 text-xs w-28 bg-white">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Hidup">Hidup</SelectItem>
										<SelectItem value="Meninggal">Meninggal</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
							<div>
								<Label className="text-[11px] font-semibold">
									Nama Lengkap Ibu
								</Label>
								<Input
									value={formData.ibuName}
									onChange={(e) => updateData("ibuName", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Nama ibu kandung"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									Tempat Lahir
								</Label>
								<Input
									value={formData.ibuBirthPlace}
									onChange={(e) => updateData("ibuBirthPlace", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Kota kelahiran"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									Tanggal Lahir
								</Label>
								<Input
									type="date"
									value={formData.ibuBirthDate}
									onChange={(e) => updateData("ibuBirthDate", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
								/>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
							<div>
								<Label className="text-[11px] font-semibold">Agama</Label>
								<Select
									value={formData.ibuReligion}
									onValueChange={(val) => updateData("ibuReligion", val)}
								>
									<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white">
										<SelectValue placeholder="Pilih Agama" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Islam">Islam</SelectItem>
										<SelectItem value="Kristen Protestan">
											Kristen Protestan
										</SelectItem>
										<SelectItem value="Kristen Katolik">
											Kristen Katolik
										</SelectItem>
										<SelectItem value="Hindu">Hindu</SelectItem>
										<SelectItem value="Buddha">Buddha</SelectItem>
										<SelectItem value="Khonghucu">Khonghucu</SelectItem>
									</SelectContent>
								</Select>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									Pendidikan Terakhir
								</Label>
								<Input
									value={formData.ibuEducation}
									onChange={(e) => updateData("ibuEducation", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="SMA / S1..."
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">Pekerjaan</Label>
								<Input
									value={formData.ibuJob}
									onChange={(e) => updateData("ibuJob", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Ibu Rumah Tangga / PNS..."
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									No. Handphone / WA
								</Label>
								<Input
									value={formData.ibuPhone}
									onChange={(e) => updateData("ibuPhone", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 font-mono bg-white"
									placeholder="08xxxxxxxxxx"
								/>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
							<div>
								<Label className="text-[11px] font-semibold">
									Alamat Email Ibu
								</Label>
								<Input
									type="email"
									value={formData.ibuEmail}
									onChange={(e) => updateData("ibuEmail", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="email.ibu@example.com"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									Alamat Lengkap Tinggal Ibu
								</Label>
								<Input
									value={formData.ibuAddress}
									onChange={(e) => updateData("ibuAddress", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Alamat tempat tinggal ibu"
								/>
							</div>
						</div>
					</div>

					{/* Form Wali */}
					<div className="border border-slate-200 rounded-xl p-4.5 bg-slate-50/40 space-y-3.5">
						<div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
							<h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
								<User className="w-4 h-4 text-amber-600" /> Data Wali (Opsional)
							</h4>
							<div className="flex items-center gap-2">
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={copyFromAyah}
									className="h-7 text-[11px] bg-white border-blue-200 text-[#0517B0] hover:bg-blue-50"
								>
									<Copy className="w-3 h-3 mr-1" /> Salin Ayah
								</Button>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={copyFromIbu}
									className="h-7 text-[11px] bg-white border-rose-200 text-rose-700 hover:bg-rose-50"
								>
									<Copy className="w-3 h-3 mr-1" /> Salin Ibu
								</Button>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
							<div className="sm:col-span-2">
								<Label className="text-[11px] font-semibold">
									Nama Lengkap Wali
								</Label>
								<Input
									value={formData.waliName}
									onChange={(e) => updateData("waliName", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Nama wali mahasiswa"
								/>
							</div>
							<div className="sm:col-span-2">
								<Label className="text-[11px] font-semibold">
									Hubungan Wali dengan Mahasiswa
								</Label>
								<Input
									value={formData.waliGuardianRelation}
									onChange={(e) =>
										updateData("waliGuardianRelation", e.target.value)
									}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Contoh: Paman / Kakek / Kakak Kandung"
								/>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
							<div>
								<Label className="text-[11px] font-semibold">
									Tempat Lahir
								</Label>
								<Input
									value={formData.waliBirthPlace}
									onChange={(e) => updateData("waliBirthPlace", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Kota kelahiran"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									Tanggal Lahir
								</Label>
								<Input
									type="date"
									value={formData.waliBirthDate}
									onChange={(e) => updateData("waliBirthDate", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">Agama</Label>
								<Select
									value={formData.waliReligion}
									onValueChange={(val) => updateData("waliReligion", val)}
								>
									<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white">
										<SelectValue placeholder="Pilih Agama" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Islam">Islam</SelectItem>
										<SelectItem value="Kristen Protestan">
											Kristen Protestan
										</SelectItem>
										<SelectItem value="Kristen Katolik">
											Kristen Katolik
										</SelectItem>
										<SelectItem value="Hindu">Hindu</SelectItem>
										<SelectItem value="Buddha">Buddha</SelectItem>
										<SelectItem value="Khonghucu">Khonghucu</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
							<div>
								<Label className="text-[11px] font-semibold">Pekerjaan</Label>
								<Input
									value={formData.waliJob}
									onChange={(e) => updateData("waliJob", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="Pekerjaan wali"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">
									No. Handphone / WA
								</Label>
								<Input
									value={formData.waliPhone}
									onChange={(e) => updateData("waliPhone", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 font-mono bg-white"
									placeholder="08xxxxxxxxxx"
								/>
							</div>
							<div>
								<Label className="text-[11px] font-semibold">Email</Label>
								<Input
									type="email"
									value={formData.waliEmail}
									onChange={(e) => updateData("waliEmail", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
									placeholder="email.wali@example.com"
								/>
							</div>
						</div>

						<div>
							<Label className="text-[11px] font-semibold">
								Alamat Lengkap Tinggal Wali
							</Label>
							<Input
								value={formData.waliAddress}
								onChange={(e) => updateData("waliAddress", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1 bg-white"
								placeholder="Alamat tempat tinggal wali"
							/>
						</div>
					</div>
				</CardContent>
			</Card>

			{/* Section 5: Informasi PMB & Keberangkatan */}
			<Card className="border-slate-200 bg-white shadow-none">
				<CardHeader className="px-4 pt-5 pb-0 sm:px-6">
					<CardTitle className="text-base font-semibold text-slate-900">
						5. Informasi PMB, Referensi & Keberangkatan
					</CardTitle>
				</CardHeader>
				<CardContent className="p-4 sm:p-6 space-y-4">
					<div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
						{(() => {
							const isAcademic =
								user?.role === "akademik" || user?.role === "superadmin";

							return (
								<>
									<div>
										<div className="flex items-center justify-between">
											<Label className="text-xs font-semibold">
												Status Mahasiswa
											</Label>
											{!isAcademic && (
												<span className="text-[10px] text-amber-600 font-medium">
													Panel Akademik
												</span>
											)}
										</div>
										<Select
											value={formData.studentStatus}
											onValueChange={(val) => updateData("studentStatus", val)}
											disabled={!isAcademic}
										>
											<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1 disabled:bg-slate-100 disabled:text-slate-500">
												<SelectValue placeholder="Pilih Status" />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="menunggu_pembayaran">
													Menunggu Pembayaran
												</SelectItem>
												<SelectItem value="aktif">Aktif</SelectItem>
												<SelectItem value="cuti">Cuti</SelectItem>
												<SelectItem value="lulus">Lulus</SelectItem>
												<SelectItem value="keluar">Keluar</SelectItem>
												<SelectItem value="drop_out">Drop Out</SelectItem>
												<SelectItem value="non_aktif">Non Aktif</SelectItem>
											</SelectContent>
										</Select>
										{!isAcademic && (
											<p className="text-[10px] text-slate-400 mt-1">
												Status mahasiswa hanya dapat diubah di Panel Akademik.
											</p>
										)}
									</div>

									<div>
										<div className="flex items-center justify-between">
											<Label className="text-xs font-semibold">
												Dosen Pembimbing Akademik (PA)
											</Label>
											{!isAcademic && (
												<span className="text-[10px] text-amber-600 font-medium">
													Panel Akademik
												</span>
											)}
										</div>
										<Select
											value={formData.paId}
											onValueChange={(val) => updateData("paId", val)}
											disabled={!isAcademic}
										>
											<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1 disabled:bg-slate-100 disabled:text-slate-500">
												<SelectValue placeholder="Pilih Dosen PA" />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="">Belum Ditentukan</SelectItem>
												{paUsers.map((pa) => (
													<SelectItem key={pa.id} value={pa.id.toString()}>
														{pa.fullName}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
										{!isAcademic && (
											<p className="text-[10px] text-slate-400 mt-1">
												Penugasan PA hanya dapat diubah di Panel Akademik.
											</p>
										)}
									</div>
								</>
							);
						})()}

						<div>
							<Label className="text-xs font-semibold">Negara Tujuan</Label>
							<Input
								value={formData.destinationCountry}
								onChange={(e) =>
									updateData("destinationCountry", e.target.value)
								}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Malaysia / Taiwan / dll"
							/>
						</div>

						<div>
							<Label className="text-xs font-semibold">Batch Pendaftaran</Label>
							<Input
								value={formData.period}
								onChange={(e) => updateData("period", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Contoh: Batch 1 atau 2026/2027"
							/>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
						<div>
							<Label className="text-xs font-semibold">Rekomendasi Dari</Label>
							<Input
								value={formData.rekomendasi}
								onChange={(e) => updateData("rekomendasi", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Nama pemberi rekomendasi"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Tim Visit</Label>
							<Input
								value={formData.timVisit}
								onChange={(e) => updateData("timVisit", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Petugas tim visit"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Tim Sosialisasi</Label>
							<Input
								value={formData.timSosialisasi}
								onChange={(e) => updateData("timSosialisasi", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Petugas sosialisasi"
							/>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
						<div>
							<Label className="text-xs font-semibold">RO Referral</Label>
							<Input
								value={formData.roReferral}
								onChange={(e) => updateData("roReferral", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Kode / nama referral"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Mitra Sponsor</Label>
							<Input
								value={formData.mitraSponsor}
								onChange={(e) => updateData("mitraSponsor", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Mitra / sponsor pembiayaan"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Koordinator PMB</Label>
							<Input
								value={formData.koordinator}
								onChange={(e) => updateData("koordinator", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Koordinator PMB"
							/>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
						<div>
							<Label className="text-xs font-semibold">Kategori Referral</Label>
							<Input
								value={formData.referralCategory}
								onChange={(e) => updateData("referralCategory", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="sekolah / bkk_fkks / mitra_sponsor / lainnya"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">
								Asal Lembaga / Sekolah Referral
							</Label>
							<Input
								value={formData.referralInstitutionName}
								onChange={(e) =>
									updateData("referralInstitutionName", e.target.value)
								}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Nama sekolah atau mitra asal"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">
								Nama PIC / Kontak Referral
							</Label>
							<Input
								value={formData.referralContactName}
								onChange={(e) =>
									updateData("referralContactName", e.target.value)
								}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Nama pemberi rekomendasi"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">
								No. WhatsApp / HP Referral
							</Label>
							<Input
								value={formData.referralContactPhone}
								onChange={(e) =>
									updateData("referralContactPhone", e.target.value)
								}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="0812xxxx"
							/>
						</div>
					</div>
				</CardContent>
			</Card>

			{/* Sticky Bottom Save Action Bar */}
			<div className="sticky bottom-4 z-40 bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
				<div className="flex items-center gap-2 text-xs text-slate-600">
					<span>
						Pastikan seluruh data sudah benar sebelum menyimpan perubahan.
					</span>
				</div>
				<div className="flex items-center gap-2.5">
					<Button
						variant="outline"
						size="sm"
						disabled={isSaving}
						onClick={() => {
							setIsEditMode(false);
							fetchAllStudentData();
						}}
						className="text-xs h-11 sm:h-9 border-slate-200 hover:bg-slate-100 cursor-pointer"
					>
						Batal
					</Button>
					<Button
						size="sm"
						disabled={isSaving}
						onClick={handleSaveProfile}
						className="bg-[#0517B0] hover:bg-[#04128A] text-white text-xs font-bold h-11 sm:h-9 px-4 shadow-sm cursor-pointer"
					>
						{isSaving ? (
							<>
								<Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
								Menyimpan...
							</>
						) : (
							<>
								<Save className="w-3.5 h-3.5 mr-1.5" />
								Simpan Perubahan
							</>
						)}
					</Button>
				</div>
			</div>
		</>
	);
}
