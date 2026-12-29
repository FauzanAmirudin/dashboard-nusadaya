"use client";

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
import { getPeminatanOption, PEMINATAN_OPTIONS } from "@/lib/peminatan";
import { filterNumeric, preventNonNumericKey } from "@/utils/form-validators";
import type { ProfileFormData } from "./profile-form";

/** Seksi 1–3 formulir edit (Pribadi, Pendidikan & Program, Fisik & Kesehatan). */
export function EditSectionsA({
	formData,
	updateData,
}: {
	formData: ProfileFormData;
	updateData: (key: keyof ProfileFormData, value: any) => void;
}) {
	return (
		<>
			{/* Section 1: Data Pribadi */}
			<Card className="border-slate-200 bg-white shadow-none">
				<CardHeader className="px-4 pt-5 pb-0 sm:px-6">
					<CardTitle className="text-base font-semibold text-slate-900">
						1. Data Pribadi & Domisili
					</CardTitle>
				</CardHeader>
				<CardContent className="p-4 sm:p-6 space-y-4">
					<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
						<div>
							<Label className="text-xs font-semibold">
								Nama Lengkap <span className="text-red-500">*</span>
							</Label>
							<Input
								value={formData.name}
								onChange={(e) => updateData("name", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Nama lengkap sesuai KTP/Ijazah"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">
								Nama Panggilan (Nickname)
							</Label>
							<Input
								value={formData.nickname}
								onChange={(e) => updateData("nickname", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Nama panggilan"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">NIM</Label>
							<Input
								value={formData.nim}
								onChange={(e) => updateData("nim", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1 font-mono"
								placeholder="NIM mahasiswa"
							/>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
						<div>
							<Label className="text-xs font-semibold">Jenis Kelamin</Label>
							<Select
								value={formData.gender}
								onValueChange={(val) => updateData("gender", val)}
							>
								<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1">
									<SelectValue placeholder="Pilih Gender" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="Laki-laki">Laki-laki</SelectItem>
									<SelectItem value="Perempuan">Perempuan</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<div>
							<Label className="text-xs font-semibold">Tempat Lahir</Label>
							<Input
								value={formData.birthPlace}
								onChange={(e) => updateData("birthPlace", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="Kota/Kabupaten kelahiran"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Tanggal Lahir</Label>
							<Input
								type="date"
								value={formData.birthDate}
								onChange={(e) => updateData("birthDate", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Agama</Label>
							<Select
								value={formData.religion}
								onValueChange={(val) => updateData("religion", val)}
							>
								<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1">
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

					<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
						<div>
							<Label className="text-xs font-semibold">
								No. Handphone (WhatsApp)
							</Label>
							<Input
								value={formData.phone}
								onChange={(e) => updateData("phone", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1 font-mono"
								placeholder="08xxxxxxxxxx"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Alamat Email</Label>
							<Input
								type="email"
								value={formData.email}
								onChange={(e) => updateData("email", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="email@example.com"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Tinggal Bersama</Label>
							<Select
								value={formData.livingWith}
								onValueChange={(val) => updateData("livingWith", val)}
							>
								<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1">
									<SelectValue placeholder="Pilih Status Domisili" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="Bersama Orang Tua">
										Bersama Orang Tua
									</SelectItem>
									<SelectItem value="Bersama Wali">Bersama Wali</SelectItem>
									<SelectItem value="Kost / Kontrak">Kost / Kontrak</SelectItem>
									<SelectItem value="Rumah Sendiri">Rumah Sendiri</SelectItem>
									<SelectItem value="Lainnya">Lainnya</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>

					<div className="space-y-3 pt-2 border-t border-slate-100">
						<Label className="text-xs font-bold text-slate-700">
							Alamat Domisili Lengkap
						</Label>
						<div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
							<div className="sm:col-span-2">
								<Label className="text-[11px] text-slate-500">
									Nama Jalan / Dusun
								</Label>
								<Input
									value={formData.addressStreet}
									onChange={(e) => updateData("addressStreet", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
									placeholder="Jl. Merdeka No..."
								/>
							</div>
							<div>
								<Label className="text-[11px] text-slate-500">RT / RW</Label>
								<div className="flex items-center gap-2 mt-1">
									<Input
										value={formData.addressRt}
										onChange={(e) => updateData("addressRt", e.target.value)}
										className="h-11 sm:h-9 text-sm sm:text-xs w-1/2"
										placeholder="RT 01"
									/>
									<Input
										value={formData.addressRw}
										onChange={(e) => updateData("addressRw", e.target.value)}
										className="h-11 sm:h-9 text-sm sm:text-xs w-1/2"
										placeholder="RW 02"
									/>
								</div>
							</div>
							<div>
								<Label className="text-[11px] text-slate-500">
									Nomor Rumah
								</Label>
								<Input
									value={formData.addressNo}
									onChange={(e) => updateData("addressNo", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
									placeholder="No. 12"
								/>
							</div>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
							<div>
								<Label className="text-[11px] text-slate-500">
									Desa / Kelurahan
								</Label>
								<Input
									value={formData.addressVillage}
									onChange={(e) => updateData("addressVillage", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
									placeholder="Kelurahan"
								/>
							</div>
							<div>
								<Label className="text-[11px] text-slate-500">Kecamatan</Label>
								<Input
									value={formData.addressDistrict}
									onChange={(e) =>
										updateData("addressDistrict", e.target.value)
									}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
									placeholder="Kecamatan"
								/>
							</div>
							<div>
								<Label className="text-[11px] text-slate-500">
									Kabupaten / Kota
								</Label>
								<Input
									value={formData.addressCity}
									onChange={(e) => updateData("addressCity", e.target.value)}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
									placeholder="Kota/Kab"
								/>
							</div>
							<div>
								<Label className="text-[11px] text-slate-500">Provinsi</Label>
								<Input
									value={formData.addressProvince}
									onChange={(e) =>
										updateData("addressProvince", e.target.value)
									}
									className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
									placeholder="Provinsi"
								/>
							</div>
						</div>
					</div>
				</CardContent>
			</Card>

			{/* Section 2: Data Pendidikan & Program */}
			<Card className="border-slate-200 bg-white shadow-none">
				<CardHeader className="px-4 pt-5 pb-0 sm:px-6">
					<CardTitle className="text-base font-semibold text-slate-900">
						2. Riwayat Pendidikan & Program
					</CardTitle>
				</CardHeader>
				<CardContent className="p-4 sm:p-6 space-y-4">
					<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
						<div>
							<Label className="text-xs font-semibold">Asal Sekolah</Label>
							<Input
								value={formData.schoolOrigin}
								onChange={(e) => updateData("schoolOrigin", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="SMA/SMK Negeri 1..."
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">
								Jurusan di Sekolah
							</Label>
							<Input
								value={formData.schoolMajor}
								onChange={(e) => updateData("schoolMajor", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="IPA / IPS / Perhotelan..."
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Tahun Lulus</Label>
							<Input
								type="number"
								value={formData.graduationYear}
								onChange={(e) => updateData("graduationYear", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="2023"
							/>
						</div>
					</div>

					<div>
						<Label className="text-xs font-semibold">Alamat Sekolah</Label>
						<Input
							value={formData.schoolAddress}
							onChange={(e) => updateData("schoolAddress", e.target.value)}
							className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
							placeholder="Alamat lengkap sekolah asal"
						/>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
						<div>
							<Label className="text-xs font-semibold">Program Pilihan</Label>
							<Select
								value={formData.program}
								onValueChange={(val) => updateData("program", val)}
							>
								<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1">
									<SelectValue placeholder="Pilih Program" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="Reguler">Reguler</SelectItem>
									<SelectItem value="Eksekutif">Eksekutif</SelectItem>
									<SelectItem value="FastTrack">FastTrack</SelectItem>
								</SelectContent>
							</Select>
						</div>

						<div>
							<Label className="text-xs font-semibold">
								Peminatan / Sub-Program
							</Label>
							<Select
								value={formData.subProgram}
								onValueChange={(val) => {
									updateData("subProgram", val);
									const opt = getPeminatanOption(val);
									if (opt?.countryName) {
										updateData("destinationCountry", opt.countryName);
									}
								}}
							>
								<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1">
									<SelectValue placeholder="Pilih Peminatan" />
								</SelectTrigger>
								<SelectContent>
									{PEMINATAN_OPTIONS.map((item) => (
										<SelectItem key={item.value} value={item.value}>
											{item.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						<div>
							<Label className="text-xs font-semibold">Tipe Kelas</Label>
							<Select
								value={formData.classType}
								onValueChange={(val) => updateData("classType", val)}
							>
								<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1">
									<SelectValue placeholder="Pilih Tipe Kelas" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="Offline">Offline</SelectItem>
									<SelectItem value="Online-LMS">Online-LMS</SelectItem>
								</SelectContent>
							</Select>
						</div>

						<div>
							<Label className="text-xs font-semibold">Angkatan (Cohort)</Label>
							<Input
								maxLength={2}
								inputMode="numeric"
								value={formData.cohort}
								onKeyDown={preventNonNumericKey}
								onChange={(e) => {
									const val = filterNumeric(
										e.target.value,
										2,
										"Angkatan maksimal 2 digit angka (1-99)",
									);
									updateData("cohort", val);
								}}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1 font-mono"
								placeholder="Contoh: 15"
							/>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<div>
							<Label className="text-xs font-semibold">Tahun Ajaran</Label>
							<Input
								value={formData.academicYear}
								onChange={(e) => updateData("academicYear", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="2024/2025"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Batch (Opsional)</Label>
							<Input
								type="number"
								value={formData.batch}
								onChange={(e) => updateData("batch", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1 font-mono"
								placeholder="Contoh: 1"
							/>
						</div>
					</div>
				</CardContent>
			</Card>

			{/* Section 3: Data Fisik & Kesehatan */}
			<Card className="border-slate-200 bg-white shadow-none">
				<CardHeader className="px-4 pt-5 pb-0 sm:px-6">
					<CardTitle className="text-base font-semibold text-slate-900">
						3. Keterangan Fisik & Kesehatan
					</CardTitle>
				</CardHeader>
				<CardContent className="p-4 sm:p-6 space-y-4">
					<div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
						<div>
							<Label className="text-xs font-semibold">Golongan Darah</Label>
							<Select
								value={formData.bloodType}
								onValueChange={(val) => updateData("bloodType", val)}
							>
								<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1">
									<SelectValue placeholder="Pilih Gol. Darah" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="Belum Diketahui">
										Belum Diketahui
									</SelectItem>
									<SelectItem value="A">A</SelectItem>
									<SelectItem value="B">B</SelectItem>
									<SelectItem value="AB">AB</SelectItem>
									<SelectItem value="O">O</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<div>
							<Label className="text-xs font-semibold">Tinggi Badan (cm)</Label>
							<Input
								type="number"
								value={formData.height}
								onChange={(e) => updateData("height", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="170"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">Berat Badan (kg)</Label>
							<Input
								type="number"
								value={formData.weight}
								onChange={(e) => updateData("weight", e.target.value)}
								className="h-11 sm:h-9 text-sm sm:text-xs mt-1"
								placeholder="60"
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">
								Ukuran Baju / Seragam
							</Label>
							<Select
								value={formData.clothingSize}
								onValueChange={(val) => updateData("clothingSize", val)}
							>
								<SelectTrigger className="h-11 sm:h-9 text-sm sm:text-xs mt-1">
									<SelectValue placeholder="Ukuran Baju" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="S">S</SelectItem>
									<SelectItem value="M">M</SelectItem>
									<SelectItem value="L">L</SelectItem>
									<SelectItem value="XL">XL</SelectItem>
									<SelectItem value="XXL">XXL</SelectItem>
									<SelectItem value="XXXL">XXXL</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<div>
							<Label className="text-xs font-semibold">
								Riwayat Penyakit Ringan/Sedang
							</Label>
							<Textarea
								value={formData.diseaseHistory}
								onChange={(e) => updateData("diseaseHistory", e.target.value)}
								className="text-xs mt-1 h-20"
								placeholder="Pernah dirawat karena maag, tifus, patah tulang, dll..."
							/>
						</div>
						<div>
							<Label className="text-xs font-semibold">
								Penyakit Bawaan / Alergi Kronis
							</Label>
							<Textarea
								value={formData.congenitalDisease}
								onChange={(e) =>
									updateData("congenitalDisease", e.target.value)
								}
								className="text-xs mt-1 h-20"
								placeholder="Asma, buta warna, hepatitis, alergi obat, dll..."
							/>
						</div>
					</div>
				</CardContent>
			</Card>
		</>
	);
}
