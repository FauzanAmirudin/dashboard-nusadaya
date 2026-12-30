"use client";

import type { ReactNode } from "react";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";
import { parseEmergencyContacts } from "@/lib/emergency-contacts";

const dash = (v?: string | number | null) => (v === 0 || v ? v : "-");

const fmtDate = (d?: string | null, long = false) =>
	d
		? new Date(d).toLocaleDateString(
				"id-ID",
				long ? { day: "numeric", month: "long", year: "numeric" } : undefined,
			)
		: "-";

function formatFullAddress(s: any) {
	const parts: string[] = [];
	if (s.addressStreet) parts.push(s.addressStreet);
	if (s.addressRt || s.addressRw)
		parts.push(`RT ${s.addressRt || "-"}/RW ${s.addressRw || "-"}`);
	if (s.addressNo) parts.push(`No. ${s.addressNo}`);
	if (s.addressVillage) parts.push(`Desa/Kel. ${s.addressVillage}`);
	if (s.addressDistrict) parts.push(`Kec. ${s.addressDistrict}`);
	if (s.addressCity) parts.push(s.addressCity);
	if (s.addressProvince) parts.push(`Prov. ${s.addressProvince}`);
	return parts.length > 0 ? parts.join(", ") : "-";
}

function Row({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="grid grid-cols-1 gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[11rem_1fr]">
			<dt className="text-sm text-slate-500">{label}</dt>
			<dd className="min-w-0 text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
				{children}
			</dd>
		</div>
	);
}

const boxClass = "rounded-xl border border-slate-200 bg-white";

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className={`${boxClass} p-4 sm:p-6`}>
			<h3 className="mb-2 text-base font-semibold text-slate-900">{title}</h3>
			<dl>{children}</dl>
		</section>
	);
}

/** Info sekunder: tertutup secara default, bisa dibuka lewat keyboard/sentuh. */
function More({
	title,
	hint,
	children,
}: {
	title: string;
	hint?: string;
	children: ReactNode;
}) {
	return (
		<details className={`${boxClass} group`}>
			<summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:px-6 [&::-webkit-details-marker]:hidden">
				<span className="text-base font-semibold text-slate-900">{title}</span>
				<span className="flex items-center gap-3 text-sm text-slate-500">
					{hint}
					<span
						aria-hidden
						className="text-slate-400 transition-transform group-open:rotate-90"
					>
						›
					</span>
				</span>
			</summary>
			<div className="border-t border-slate-100 px-4 pb-4 pt-2 sm:px-6 sm:pb-6">
				{children}
			</div>
		</details>
	);
}

function Person({
	title,
	status,
	person,
	empty,
}: {
	title: string;
	status?: string | null;
	person: any;
	empty: string;
}) {
	return (
		<div className="min-w-0">
			<h4 className="mb-1 text-sm font-semibold text-slate-900">
				{title}
				{status ? (
					<span className="font-normal text-slate-500"> · {status}</span>
				) : null}
			</h4>
			{person?.name ? (
				<dl>
					<Row label="Nama">{person.name}</Row>
					{person.guardianRelation && (
						<Row label="Hubungan">{person.guardianRelation}</Row>
					)}
					<Row label="Tempat, tgl lahir">
						{dash(person.birthPlace)}, {fmtDate(person.birthDate)}
					</Row>
					<Row label="Agama / WN">
						{dash(person.religion)} / {dash(person.nationality)}
					</Row>
					<Row label="Pendidikan / Kerja">
						{dash(person.education)} / {dash(person.job)}
					</Row>
					<Row label="HP / Email">
						{dash(person.phone)} / {dash(person.email)}
					</Row>
					<Row label="Alamat">{dash(person.address)}</Row>
				</dl>
			) : (
				<p className="py-2 text-sm italic text-slate-400">{empty}</p>
			)}
		</div>
	);
}

/** Mode lihat: Pribadi & Program terbuka; sisanya dalam accordion. */
export function ProfileView({
	student,
	internship,
	pmb,
	health,
	paUsers,
	friendContacts,
	ayah,
	ibu,
	wali,
}: {
	student: any;
	internship: any;
	pmb: any;
	health: any;
	paUsers: any[];
	friendContacts: any[];
	ayah: any;
	ibu: any;
	wali: any;
}) {
	return (
		<div className="space-y-6">
			<div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
				<Section title="Data Pribadi & Domisili">
					<Row label="Nama Panggilan">{dash(student.nickname)}</Row>
					<Row label="Jenis Kelamin">{dash(student.gender)}</Row>
					<Row label="Tempat, Tgl Lahir">
						{dash(student.birthPlace)}, {fmtDate(student.birthDate)}
					</Row>
					<Row label="Agama">{dash(student.religion)}</Row>
					<Row label="Kewarganegaraan">{dash(student.nationality)}</Row>
					<Row label="Tinggal Bersama">{dash(student.livingWith)}</Row>
					<Row label="Alamat Lengkap">{formatFullAddress(student)}</Row>
				</Section>

				<Section title="Program">
					<Row label="Asal Sekolah">{dash(student.schoolOrigin)}</Row>
					<Row label="Program Pilihan">{dash(student.program)}</Row>
					<Row label="Peminatan">
						<PeminatanBadge
							subProgram={student.subProgram}
							destinationCountry={student.destinationCountry}
							program={student.program}
							variant="inline"
							className="text-sm"
						/>
					</Row>
					<Row label="Tipe Kelas">{dash(student.classType)}</Row>
					<Row label="Tahun Ajaran">{dash(student.academicYear)}</Row>
					<Row label="Semester">Semester {student.currentSemester || 1}</Row>
					{student.batch && <Row label="Batch">{student.batch}</Row>}
				</Section>
			</div>

			<div className="space-y-3">
				<More title="Detail Sekolah">
					<dl>
						<Row label="Alamat Sekolah">{dash(student.schoolAddress)}</Row>
						<Row label="Jurusan di Sekolah">{dash(student.schoolMajor)}</Row>
						<Row label="Tahun Kelulusan">{dash(student.graduationYear)}</Row>
					</dl>
				</More>

				<More title="Orang Tua & Wali">
					<div className="grid grid-cols-1 gap-6 pt-2 md:grid-cols-3">
						<Person
							title="Ayah Kandung"
							status={ayah?.status || "Hidup"}
							person={ayah}
							empty="Data Ayah belum diisi"
						/>
						<Person
							title="Ibu Kandung"
							status={ibu?.status || "Hidup"}
							person={ibu}
							empty="Data Ibu belum diisi"
						/>
						<Person title="Wali" person={wali} empty="Data Wali tidak diisi" />
					</div>
				</More>

				<More title="Kontak Darurat & Teman">
					<div className="space-y-6 pt-2">
						<div>
							<h4 className="mb-1 text-sm font-semibold text-slate-900">
								Kontak Darurat
							</h4>
							{parseEmergencyContacts(student).map((c, idx) => (
								<dl
									key={`${c.name}-${c.phone}-${idx}`}
									className="border-b border-slate-100 py-1 last:border-0"
								>
									<Row label={idx > 0 ? `Nama (Kontak ${idx + 1})` : "Nama"}>
										{dash(c.name)}
									</Row>
									<Row label="WhatsApp">
										<span className="font-mono">{dash(c.phone)}</span>
									</Row>
									<Row label="Hubungan">
										{dash(c.relation)}
										{c.note ? ` — ${c.note}` : ""}
									</Row>
								</dl>
							))}
						</div>
						<div>
							<h4 className="mb-2 text-sm font-semibold text-slate-900">
								Teman / Rekan (Prospek)
							</h4>
							{friendContacts.length > 0 ? (
								<div className="overflow-x-auto">
									<table className="table-zebra w-full text-left text-sm">
										<thead className="text-slate-500">
											<tr>
												<th className="py-2 pr-4 font-medium">Nama</th>
												<th className="py-2 pr-4 font-medium">WhatsApp</th>
												<th className="py-2 font-medium">Sekolah / Hubungan</th>
											</tr>
										</thead>
										<tbody className="text-slate-800">
											{friendContacts.map((f: any, i: number) => (
												<tr
													key={f.id || i}
													className="border-t border-slate-100"
												>
													<td className="py-2 pr-4 font-medium">
														{dash(f.name)}
													</td>
													<td className="py-2 pr-4 font-mono">
														{dash(f.phone)}
													</td>
													<td className="py-2">{dash(f.schoolOrRelation)}</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							) : (
								<p className="text-sm italic text-slate-400">
									Belum ada kontak teman yang tercatat.
								</p>
							)}
						</div>
					</div>
				</More>

				<More title="Kesehatan">
					<dl>
						<Row label="Golongan Darah">
							{health?.bloodType ? `Golongan ${health.bloodType}` : "-"}
						</Row>
						<Row label="Tinggi / Berat">
							{health?.height || health?.weight
								? `${health?.height || "-"} cm / ${health?.weight || "-"} kg`
								: "-"}
						</Row>
						<Row label="Ukuran Baju">{dash(health?.clothingSize)}</Row>
						<Row label="Riwayat Penyakit">{dash(health?.diseaseHistory)}</Row>
						<Row label="Penyakit Bawaan">{dash(health?.congenitalDisease)}</Row>
						<Row label="Patah Tulang">
							{health?.hasBoneFracture
								? `Pernah (${health?.boneFractureLocation || "-"}, ${health?.boneFractureYear || "-"})`
								: "Tidak pernah"}
						</Row>
						<Row label="Operasi">
							{health?.hasSurgery
								? `Pernah (${health?.surgeryType || "-"}, ${health?.surgeryYear || "-"})`
								: "Tidak pernah"}
						</Row>
					</dl>
				</More>

				<More
					title="Penempatan Magang"
					hint={internship?.agenReady ? "Terverifikasi" : "Dalam proses"}
				>
					<dl>
						<Row label="Mitra Penempatan">
							{dash(
								internship?.mitraPenempatanNama ||
									internship?.internshipCompany,
							)}
						</Row>
						<Row label="Hotel / Perusahaan">
							{dash(internship?.internshipCompany)}
						</Row>
						<Row label="Kota & Negara">
							{`${internship?.destinationCity || "-"} (${internship?.agenNegaraTujuan || student.destinationCountry || "-"})`}
						</Row>
						<Row label="Departemen">
							{dash(internship?.agenPeminatan || student.subProgram)}
						</Row>
						<Row label="Durasi">
							{internship?.internshipDuration || "12 Bulan (1 Tahun)"}
						</Row>
						<Row label="Estimasi Terbang">
							{fmtDate(internship?.estDepartureDate, true)}
						</Row>
					</dl>
				</More>

				<More title="Informasi PMB & Referral">
					<dl>
						<Row label="Status Mahasiswa">{dash(student.studentStatus)}</Row>
						<Row label="Pembimbing (PA)">
							{paUsers.find((p) => p.id === student.paId)?.fullName ||
								"Belum ditentukan"}
						</Row>
						<Row label="Negara Tujuan">{dash(student.destinationCountry)}</Row>
						<Row label="Batch Pendaftaran">{dash(student.period)}</Row>
						<Row label="Rekomendasi">{dash(pmb?.rekomendasi)}</Row>
						<Row label="Kategori Referral">{dash(pmb?.referralCategory)}</Row>
						<Row label="Institusi Referral">
							{dash(pmb?.referralInstitutionName)}
						</Row>
						<Row label="PIC Referral">{dash(pmb?.referralContactName)}</Row>
						<Row label="WA Referral">{dash(pmb?.referralContactPhone)}</Row>
						<Row label="Tim Visit">{dash(pmb?.timVisit)}</Row>
						<Row label="Tim Sosialisasi">{dash(pmb?.timSosialisasi)}</Row>
						<Row label="RO Referral">{dash(pmb?.roReferral)}</Row>
						<Row label="Mitra Sponsor">{dash(pmb?.mitraSponsor)}</Row>
						<Row label="Koordinator">{dash(pmb?.koordinator)}</Row>
					</dl>
				</More>
			</div>
		</div>
	);
}
