import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../db";
import {
	academicData,
	auditLogs,
	crmData,
	feeShareRecipients,
	files,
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
import { hashPassword } from "../../lib/password.service";
import { notifyChange } from "../../lib/realtime";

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

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const isTrue = (value: unknown) => value === true || value === "true";
export const PRE_MCU_FLAGS = [
	"hasTattoo",
	"hasPiercingNonStandard",
	"hasMajorSurgeryHistory",
	"hasChronicDisease",
	"mcuConsentAgreed",
] as const;

const PARENT_DATA_FIELDS = [
	"name",
	"birthPlace",
	"birthDate",
	"religion",
	"nationality",
	"education",
	"job",
	"income",
	"address",
	"phone",
	"email",
] as const;

/**
 * Gabungkan per jenis (ayah/ibu/wali): isian yang tidak dikirim dipertahankan,
 * jenis yang tidak ada di kiriman dianggap dihapus.
 */
export function mergeParents(
	studentId: number,
	previous: any[],
	incoming: any[],
) {
	const byType = new Map(previous.map((p) => [p.type, p]));
	return incoming
		.map((parent) => {
			const {
				id: _id,
				createdAt: _c,
				updatedAt: _u,
				...old
			} = byType.get(parent.type) ?? {};
			const sent: any = Object.fromEntries(
				Object.entries(parent).filter(([, v]) => v !== undefined),
			);
			if (sent.birthDate !== undefined) {
				sent.birthDate = sent.birthDate ? new Date(sent.birthDate) : null;
			}
			return { ...old, ...sent, studentId, type: parent.type };
		})
		.filter((row: any) => PARENT_DATA_FIELDS.some((k) => Boolean(row[k])));
}

/** Bersihkan cache & beri tahu layar lain; dipanggil setelah data ter-commit */
export async function afterStudentCreated(studentId: number) {
	await Promise.all([
		cacheInvalidatePattern("cache:students:*"),
		cacheInvalidatePattern("cache:dashboard:*"),
		cacheInvalidatePattern("cache:mahasiswa:*"),
	]);
	notifyChange("student", studentId);
}

/**
 * Buat akun + mahasiswa + seluruh baris panel dalam satu transaksi.
 * Bila `outerTx` diisi, pemanggil wajib menjalankan afterStudentCreated
 * setelah transaksinya selesai.
 */
export async function createStudentPipeline(
	body: any,
	userId: number,
	outerTx?: Tx,
) {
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

	const passwordHash = await hashPassword(
		formatBirthDateToPassword(body.birthDate),
	);

	const insertAll = async (tx: Tx) => {
		// 1. Validasi email & nim
		if (body.nim) {
			const existingNim = await tx.query.students.findFirst({
				where: eq(students.nim, body.nim),
			});
			if (existingNim) {
				throw new Error("NIM sudah terdaftar");
			}
		}
		if (body.email) {
			const cleanEmail = body.email.trim().toLowerCase();
			const existingEmail = await tx.query.students.findFirst({
				where: eq(students.email, body.email),
			});
			if (existingEmail) {
				throw new Error("Email sudah terdaftar pada data mahasiswa");
			}
			const existingUserEmail = await tx.query.users.findFirst({
				where: eq(users.email, cleanEmail),
			});
			if (existingUserEmail) {
				throw new Error("Email sudah terdaftar pada akun pengguna lain");
			}
		}

		// 2. Buat User Account untuk Mahasiswa (Default password: YYYYMMDD tanggal lahir)
		const [newUser] = await tx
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
		const [newStudent] = await tx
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

		// Tautkan foto profil awal (bila diunggah sebelum student dibuat) ke studentId agar ter-backup
		if (typeof body.profilePhotoUrl === "string") {
			const photoMatch = body.profilePhotoUrl.match(
				/\/files\/([A-Za-z0-9]+)\/download/,
			);
			if (photoMatch?.[1]) {
				try {
					// Savepoint: kegagalan menautkan foto tidak membatalkan pendaftaran
					await tx.transaction(async (sp) => {
						await sp
							.update(files)
							.set({ studentId, updatedAt: new Date() })
							.where(and(eq(files.id, photoMatch[1]), isNull(files.studentId)));
					});
				} catch (err) {
					console.warn(
						"[createStudentPipeline] Failed linking profile photo:",
						err,
					);
				}
			}
		}

		// 4. Insert Student Health
		await tx.insert(studentHealth).values({
			studentId,
			bloodType: body.bloodType,
			diseaseHistory: body.diseaseHistory,
			congenitalDisease: body.congenitalDisease,
			height: body.height,
			weight: body.weight,
			clothingSize: body.clothingSize,
			colorBlindTest: body.colorBlindTest || null,
			...Object.fromEntries(PRE_MCU_FLAGS.map((k) => [k, isTrue(body[k])])),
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
		if (
			body.parents &&
			Array.isArray(body.parents) &&
			body.parents.length > 0
		) {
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
				await tx.insert(studentParents).values(parentInserts);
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
				await tx.insert(studentParents).values(fallbackParents);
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
				await tx.insert(studentFriendContacts).values(friendInserts);
			}
		}

		// 5c. Skema keuangan awal: nominal yang diinput PMB menang atas pagu program (Task J-2)
		let defaultBiaya = 0;
		let defaultReg = 0;
		if (body.subProgram) {
			const feeDefault = await tx.query.programFeeDefaults.findFirst({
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
		await tx.insert(pmbData).values({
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
		});
		await tx.insert(pmbPaymentPlan).values({
			studentId,
			totalBiaya: defaultBiaya,
			// Tiga kolom DP ini dibaca Panel Finance (waiting list) & Tab Skema Keuangan
			pendaftaranDp: defaultReg,
			totalDp: defaultReg,
			pembayaranAwalDp: defaultReg,
		});
		await tx.insert(crmData).values({ studentId });
		await tx.insert(financeData).values({
			studentId,
			totalBiayaPendidikan: defaultBiaya,
			registrasiNominal: defaultReg,
		});
		await tx.insert(academicData).values({ studentId });
		await tx.insert(paData).values({ studentId });
		await tx.insert(internshipData).values({ studentId });
		await tx.insert(finalDecision).values({ studentId });
		// Auto-seed 6 semester keuangan saat pendaftaran mahasiswa baru
		await tx.insert(financeSemesters).values(
			Array.from({ length: 6 }).map((_, i) => ({
				studentId,
				semesterNumber: i + 1,
				totalBilled: 0,
			})),
		);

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

			await tx.insert(feeShareRecipients).values({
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
		await tx.insert(auditLogs).values({
			userId: userId,
			action: "CREATE_STUDENT",
			entity: "students",
			entityId: studentId,
			details: { nim: newStudent.nim, name: newStudent.name },
		});

		return newStudent;
	};

	if (outerTx) return { student: await insertAll(outerTx) };
	const student = await db.transaction(insertAll);
	await afterStudentCreated(student.id);
	return { student };
}
