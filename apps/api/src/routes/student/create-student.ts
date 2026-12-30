import { eq } from "drizzle-orm";
import { db } from "../../db";
import {
	academicData,
	auditLogs,
	crmData,
	feeShareRecipients,
	finalDecision,
	financeData,
	financeSemesters,
	internshipData,
	paData,
	pmbData,
	pmbPaymentPlan,
	programFeeDefaults,
	studentFriendContacts,
	studentHealth,
	studentParents,
	students,
	users,
} from "../../db/schema";
import { cacheInvalidatePattern } from "../../lib/cache";
import { academicYearFromCohort, isValidAcademicYear } from "../../lib/cohort";
import { normalizeEmergencyContacts } from "../../lib/emergency-contacts";

/**
 * Mengubah format tanggal lahir menjadi password default DDMMYYYY (AKD-014).
 * Contoh: "2007-01-30" -> "30012007".
 * Jika tanggal lahir kosong atau tidak valid, fallback ke "nusadaya123".
 */
export function formatBirthDateToPassword(
	birthDateInput: string | Date | null | undefined,
): string {
	if (!birthDateInput) return "nusadaya123";
	try {
		if (
			typeof birthDateInput === "string" &&
			/^\d{4}-\d{2}-\d{2}/.test(birthDateInput)
		) {
			const [year, month, day] = birthDateInput.substring(0, 10).split("-");
			return `${day}${month}${year}`;
		}
		const d = new Date(birthDateInput);
		if (Number.isNaN(d.getTime())) return "nusadaya123";
		const year = d.getFullYear().toString();
		const month = String(d.getMonth() + 1).padStart(2, "0");
		const day = String(d.getDate()).padStart(2, "0");
		return `${day}${month}${year}`;
	} catch {
		return "nusadaya123";
	}
}

export async function createStudentPipeline(body: any, userId: number) {
	// 0. Validasi skema keuangan awal lebih dulu: gagal di sini tidak boleh
	// meninggalkan akun/mahasiswa yatim (dicek di test pmb_biaya_pendaftaran).
	const inputTotalBiaya =
		body.totalBiaya !== undefined && body.totalBiaya !== null
			? Math.max(0, Math.floor(Number(body.totalBiaya)) || 0)
			: undefined;
	const inputPendaftaranDp =
		body.pendaftaranDp !== undefined && body.pendaftaranDp !== null
			? Math.max(0, Math.floor(Number(body.pendaftaranDp)) || 0)
			: undefined;
	if (
		inputTotalBiaya !== undefined &&
		inputTotalBiaya > 0 &&
		inputPendaftaranDp !== undefined &&
		inputPendaftaranDp > inputTotalBiaya
	) {
		throw new Error(
			`Nominal DP Pendaftaran (Rp ${inputPendaftaranDp.toLocaleString("id-ID")}) tidak boleh melebihi Total Biaya Pendidikan (Rp ${inputTotalBiaya.toLocaleString("id-ID")}).`,
		);
	}

	// 1. Validasi email & nim
	if (body.nim) {
		const existingNim = await db.query.students.findFirst({
			where: eq(students.nim, body.nim),
		});
		if (existingNim) {
			throw new Error("NIM sudah terdaftar");
		}
	}
	if (body.email) {
		const cleanEmail = body.email.trim().toLowerCase();
		const existingEmail = await db.query.students.findFirst({
			where: eq(students.email, body.email),
		});
		if (existingEmail) {
			throw new Error("Email sudah terdaftar pada data mahasiswa");
		}
		const existingUserEmail = await db.query.users.findFirst({
			where: eq(users.email, cleanEmail),
		});
		if (existingUserEmail) {
			throw new Error("Email sudah terdaftar pada akun pengguna lain");
		}
	}

	// 2. Buat User Account untuk Mahasiswa (Default password: DDMMYYYY tanggal lahir, wajib diganti saat pertama masuk)
	const defaultPassword = formatBirthDateToPassword(body.birthDate);
	const passwordHash = await Bun.password.hash(defaultPassword);
	const [newUser] = await db
		.insert(users)
		.values({
			username: body.nim || body.email || `mhs_${Date.now()}`, // Username pakai NIM atau Email jika kosong
			passwordHash,
			fullName: body.name,
			role: "mahasiswa",
			email: body.email || null,
			phone: body.phone || null,
			profilePhotoUrl: body.profilePhotoUrl || null,
			mustChangePassword: true,
		})
		.returning();

	// 3. Insert student
	const [newStudent] = await db
		.insert(students)
		.values({
			nim: body.nim || null,
			name: body.name,
			nickname: body.nickname,
			cohort: body.cohort,
			rombel: body.rombel || "Kelas A",
			program: body.program,
			subProgram: body.subProgram,
			birthPlace: body.birthPlace,
			birthDate: body.birthDate ? new Date(body.birthDate) : null,
			gender: body.gender,
			religion: body.religion,
			nationality: body.nationality,
			addressStreet: body.addressStreet,
			addressRt: body.addressRt,
			addressRw: body.addressRw,
			addressNo: body.addressNo || null,
			addressVillage: body.addressVillage,
			addressDistrict: body.addressDistrict,
			addressCity: body.addressCity,
			addressProvince: body.addressProvince,
			livingWith: body.livingWith,
			schoolOrigin: body.schoolOrigin,
			schoolAddress: body.schoolAddress,
			schoolMajor: body.schoolMajor || null,
			lastEducation: body.lastEducation || null,
			priorCollege: body.priorCollege || null,
			graduationYear: body.graduationYear,
			classType: body.classType,
			// Tahun ajaran selalu dari angkatan (17 & 18 -> 2026/2027)
			academicYear: body.cohort
				? academicYearFromCohort(Number(body.cohort))
				: isValidAcademicYear(body.academicYear)
					? body.academicYear
					: null,
			batch: body.batch,
			phone: body.phone,
			email: body.email,
			profilePhotoUrl: body.profilePhotoUrl,
			paId: body.paId,
			// Mahasiswa baru masuk waiting list sampai DP diverifikasi lunas oleh Finance
			studentStatus: body.studentStatus || "menunggu_pembayaran",
			destinationCountry: body.destinationCountry,
			period: body.period,
			...normalizeEmergencyContacts(body),
			studentUserId: newUser.id, // Relasi ke akun login
		})
		.returning();

	const studentId = newStudent.id;

	// 4. Insert Student Health
	await db.insert(studentHealth).values({
		studentId,
		bloodType: body.bloodType,
		diseaseHistory: body.diseaseHistory,
		congenitalDisease: body.congenitalDisease,
		height: body.height,
		weight: body.weight,
		clothingSize: body.clothingSize,
		hasBoneFracture:
			body.hasBoneFracture === true || body.hasBoneFracture === "true",
		boneFractureLocation:
			body.hasBoneFracture === true || body.hasBoneFracture === "true"
				? body.boneFractureLocation || null
				: null,
		boneFractureYear:
			(body.hasBoneFracture === true || body.hasBoneFracture === "true") &&
			body.boneFractureYear
				? parseInt(body.boneFractureYear, 10)
				: null,
		hasSurgery: body.hasSurgery === true || body.hasSurgery === "true",
		surgeryType:
			body.hasSurgery === true || body.hasSurgery === "true"
				? body.surgeryType || null
				: null,
		surgeryYear:
			(body.hasSurgery === true || body.hasSurgery === "true") &&
			body.surgeryYear
				? parseInt(body.surgeryYear, 10)
				: null,
	});

	// 5. Insert Student Parents (Ayah, Ibu, Wali) — Support array & fallback flat fields
	if (body.parents && Array.isArray(body.parents) && body.parents.length > 0) {
		const parentInserts = body.parents
			.filter((p: any) => p && p.name)
			.map((p: any) => ({
				studentId,
				type: p.type,
				name: p.name,
				birthPlace: p.birthPlace,
				birthDate: p.birthDate ? new Date(p.birthDate) : null,
				religion: p.religion,
				nationality: p.nationality,
				education: p.education,
				job: p.job,
				income: p.income,
				address: p.address,
				phone: p.phone,
				email: p.email,
				status: p.status || "Hidup",
				guardianRelation: p.guardianRelation,
			}));
		if (parentInserts.length > 0) {
			await db.insert(studentParents).values(parentInserts);
		}
	} else if (body.ayahName || body.ibuName || body.waliName) {
		const fallbackParents: any[] = [];
		if (body.ayahName) {
			fallbackParents.push({
				studentId,
				type: "ayah",
				name: body.ayahName,
				birthPlace: body.ayahBirthPlace,
				birthDate: body.ayahBirthDate ? new Date(body.ayahBirthDate) : null,
				religion: body.ayahReligion,
				nationality: body.ayahNationality,
				education: body.ayahEducation,
				job: body.ayahJob,
				address: body.ayahAddress,
				phone: body.ayahPhone,
				email: body.ayahEmail,
				status: body.ayahStatus || "Hidup",
			});
		}
		if (body.ibuName) {
			fallbackParents.push({
				studentId,
				type: "ibu",
				name: body.ibuName,
				birthPlace: body.ibuBirthPlace,
				birthDate: body.ibuBirthDate ? new Date(body.ibuBirthDate) : null,
				religion: body.ibuReligion,
				nationality: body.ibuNationality,
				education: body.ibuEducation,
				job: body.ibuJob,
				address: body.ibuAddress,
				phone: body.ibuPhone,
				email: body.ibuEmail,
				status: body.ibuStatus || "Hidup",
			});
		}
		if (body.waliName) {
			fallbackParents.push({
				studentId,
				type: "wali",
				name: body.waliName,
				birthPlace: body.waliBirthPlace,
				birthDate: body.waliBirthDate ? new Date(body.waliBirthDate) : null,
				religion: body.waliReligion,
				nationality: body.waliNationality,
				education: body.waliEducation,
				job: body.waliJob,
				address: body.waliAddress,
				phone: body.waliPhone,
				email: body.waliEmail,
				guardianRelation: body.waliGuardianRelation,
			});
		}
		if (fallbackParents.length > 0) {
			await db.insert(studentParents).values(fallbackParents);
		}
	}

	// 5b. Insert Student Friend Contacts (Task N-3)
	if (
		body.friendContacts &&
		Array.isArray(body.friendContacts) &&
		body.friendContacts.length > 0
	) {
		const friendInserts = body.friendContacts
			.filter((f: any) => f && f.name && f.phone)
			.map((f: any) => ({
				studentId,
				name: f.name,
				phone: f.phone,
				schoolOrRelation: f.schoolOrRelation || f.school_or_relation || null,
				followUpStatus: "Belum Dihubungi",
			}));
		if (friendInserts.length > 0) {
			await db.insert(studentFriendContacts).values(friendInserts);
		}
	}

	// 5c. Skema keuangan awal: nominal yang diinput PMB menang atas pagu program (Task J-2)
	let defaultBiaya = 0;
	let defaultReg = 0;
	if (body.subProgram) {
		const feeDefault = await db.query.programFeeDefaults.findFirst({
			where: eq(programFeeDefaults.subProgram, body.subProgram),
		});
		if (feeDefault) {
			defaultBiaya = feeDefault.defaultTotalBiaya || 0;
			defaultReg = feeDefault.defaultRegistrasi || 0;
		}
	}
	if (inputTotalBiaya !== undefined) {
		defaultBiaya = inputTotalBiaya;
	}
	if (inputPendaftaranDp !== undefined) {
		defaultReg = inputPendaftaranDp;
	}

	// 6. Initialize related panels
	await Promise.all([
		db.insert(pmbData).values({
			studentId,
			rekomendasi: body.rekomendasi,
			timVisit: body.timVisit,
			timSosialisasi: body.timSosialisasi,
			roReferral: body.roReferral,
			mitraSponsor: body.mitraSponsor,
			koordinator: body.koordinator,
			referralCategory: body.referralCategory || null,
			referralInstitutionName: body.referralInstitutionName || null,
			referralContactName: body.referralContactName || null,
			referralContactPhone: body.referralContactPhone || null,
			recommendedBy: body.recommendedBy || null,
			recommenderName: body.recommenderName || null,
			rumahJuang: Boolean(body.rumahJuang),
		}),
		db.insert(pmbPaymentPlan).values({
			studentId,
			totalBiaya: defaultBiaya,
			// Tiga kolom DP ini dibaca Panel Finance (waiting list) & Tab Skema Keuangan
			pendaftaranDp: defaultReg,
			totalDp: defaultReg,
			pembayaranAwalDp: defaultReg,
		}),
		db.insert(crmData).values({ studentId }),
		db.insert(financeData).values({
			studentId,
			totalBiayaPendidikan: defaultBiaya,
			registrasiNominal: defaultReg,
		}),
		db.insert(academicData).values({ studentId }),
		db.insert(paData).values({ studentId }),
		db.insert(internshipData).values({ studentId }),
		db.insert(finalDecision).values({ studentId }),
		// Auto-seed 6 semester keuangan saat pendaftaran mahasiswa baru
		db.insert(financeSemesters).values(
			Array.from({ length: 6 }).map((_, i) => ({
				studentId,
				semesterNumber: i + 1,
				totalBilled: 0,
			})),
		),
	]);

	// 6b. Auto-populate fee sharing recipient if referral data exists (Task I-1)
	if (
		body.referralCategory ||
		body.referralContactName ||
		body.roReferral ||
		body.mitraSponsor
	) {
		const kategoriMap: Record<string, string> = {
			sekolah: "Sekolah",
			bkk_fkks: "BKK/FKKS",
			mitra_sponsor: "Mitra",
			koordinator_ro: "Koordinator",
			tim_nusadaya: "Tim Nusadaya",
		};
		const resolvedKategori =
			(body.referralCategory && kategoriMap[body.referralCategory]) ||
			body.referralCategory ||
			(body.roReferral
				? "Koordinator"
				: body.mitraSponsor
					? "Mitra"
					: "Lainnya");

		const namaReferral =
			body.referralContactName ||
			body.roReferral ||
			body.mitraSponsor ||
			body.referralInstitutionName ||
			"Referral PMB";

		await db.insert(feeShareRecipients).values({
			studentId,
			namaReferral,
			kategori: resolvedKategori,
			namaInstitusi: body.referralInstitutionName || null,
			noHp: body.referralContactPhone || null,
			nominalFee: 0,
			statusPencairan: "belum_dibayarkan",
			createdBy: userId,
		});
	}

	// 7. Catat di auditLogs
	await db.insert(auditLogs).values({
		userId: userId,
		action: "CREATE_STUDENT",
		entity: "students",
		entityId: studentId,
		details: { nim: newStudent.nim, name: newStudent.name },
	});

	// 8. Invalidate student list cache
	await cacheInvalidatePattern("cache:students:list:*");

	return { student: newStudent };
}
