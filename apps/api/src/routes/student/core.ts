import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	academicAttitudeLogs,
	academicData,
	academicDocuments,
	academicKhsTranscripts,
	attendanceRecords,
	auditLogs,
	counselingLogs,
	courseEnrollments,
	courseGradeDocuments,
	courseGrades,
	courseMeetingAttendances,
	crmData,
	crmDocuments,
	crmLogs,
	departureAssessmentNotes,
	departureAssessments,
	entrepreneurshipRecords,
	feeShareRecipients,
	files,
	finalDecision,
	financeCustomFields,
	financeData,
	financeDocuments,
	financeSemesterInstallments,
	financeSemesters,
	financeTalanganInstallments,
	internalNotes,
	internshipData,
	internshipDocuments,
	internshipMonitoringSchedule,
	morningAssemblyRecords,
	odsAttendanceRecords,
	overseasProgramChecklists,
	paData,
	paDocuments,
	paHafalanSessions,
	paInterviewLogs,
	paStudentNotes,
	paTripartiteLogs,
	pmbData,
	pmbDocuments,
	pmbFeeDisbursements,
	pmbFormResponses,
	pmbPaymentPlan,
	postInternshipDocs,
	pramagangAttendanceRecords,
	programFeeDefaults,
	selfieFraudFlags,
	studentFriendContacts,
	studentHealth,
	studentParents,
	students,
	users,
	vocabLogs,
	weeklyEvents,
} from "../../db/schema";
import { getAcademicAccRequirementsBulk } from "../../lib/academic-acc-requirements";
import {
	computeObjectDiff,
	recordAuditEvent,
	recordFileAudit,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import {
	CACHE_TTL_DETAIL,
	CACHE_TTL_STUDENT_LIST,
	cacheDel,
	cacheFetch,
	cacheGet,
	cacheInvalidatePattern,
	cacheSet,
} from "../../lib/cache";
import {
	academicYearFromCohort,
	cohortFromStartYear,
	isValidAcademicYear,
	startYearFromCohort,
} from "../../lib/cohort";
import { normalizeEmergencyContacts } from "../../lib/emergency-contacts";
import { redactInternshipFor } from "../../lib/internship-rules";
import { autoIssueStudentNim } from "../../lib/nim-helper";
import { hashPassword } from "../../lib/password.service";
import { getUserRoles, getValidUserId, hasRole } from "../../lib/permissions";
import { notifyChange } from "../../lib/realtime";
import { denyStudentRead } from "../../lib/student-access";
import { checkWaitingStatusChange } from "../../lib/student-activation";
import { requireRole } from "../../middleware/rbac";
import { fileService } from "../../modules/file/service/file.service";

// Pendidikan terakhir wajib jenjang SMA/MA/SMK/Paket C (kosong = tidak diisi).
const LastEducation = t.Union([
	t.Literal(""),
	t.Literal("SMA"),
	t.Literal("MA"),
	t.Literal("SMK"),
	t.Literal("Paket C"),
]); // sinkron dengan LAST_EDUCATION_OPTIONS (lib/extra-data.ts)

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

const isTrue = (value: unknown) => value === true || value === "true";
const PRE_MCU_FLAGS = [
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
function mergeParents(studentId: number, previous: any[], incoming: any[]) {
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

export const coreRoutes = new Elysia()
	.get(
		"/",
		async (context: any) => {
			const { query } = context;
			if (!context.user) {
				context.set.status = 401;
				return {
					success: false,
					code: "UNAUTHORIZED",
					message: "Unauthorized",
				};
			}
			if (!getUserRoles(context.user).some((role) => role !== "mahasiswa")) {
				context.set.status = 403;
				return { success: false, code: "FORBIDDEN", message: "Forbidden" };
			}
			const isArchived = query?.archived === "true";
			const page = Math.max(1, Number(query?.page) || 1);
			const limit =
				query?.all === "true"
					? 10000
					: Math.min(100, Math.max(1, Number(query?.limit) || 50));
			const offset = (page - 1) * limit;

			const rawCohort =
				query?.cohort &&
				query.cohort !== "all" &&
				query.cohort !== "undefined" &&
				query.cohort !== "null"
					? query.cohort
					: undefined;
			const cohort =
				rawCohort && !Number.isNaN(Number(rawCohort))
					? Number(rawCohort)
					: undefined;

			const rawStatus =
				query?.status &&
				query.status !== "all" &&
				query.status !== "undefined" &&
				query.status !== "null"
					? query.status.toLowerCase()
					: undefined;
			const status = rawStatus;

			const rawSearch = query?.search?.trim();
			const search =
				rawSearch &&
				rawSearch !== "undefined" &&
				rawSearch !== "null" &&
				rawSearch !== ""
					? rawSearch.toLowerCase()
					: undefined;

			// Build dynamic WHERE conditions
			const conditions = [eq(students.isArchived, isArchived)];

			// Waiting list (belum lunas DP) tidak tampil di daftar panel mana pun,
			// kecuali diminta eksplisit. Antrean tagihan ada di Panel Finance.
			const includeWaiting = query?.includeWaiting === "true";
			if (!includeWaiting) {
				conditions.push(
					sql`${students.studentStatus} is distinct from 'menunggu_pembayaran'`,
				);
			}

			if (cohort && !Number.isNaN(cohort)) {
				if (cohort >= 2000) {
					const derivedCohort = cohortFromStartYear(cohort); // tahun -> angkatan (Ganjil)
					conditions.push(
						or(
							eq(students.cohort, cohort),
							eq(students.cohort, derivedCohort),
							sql`${students.academicYear} LIKE ${`%${cohort}%`}`,
						)!,
					);
				} else {
					const derivedYear = startYearFromCohort(cohort);
					conditions.push(
						or(
							eq(students.cohort, cohort),
							eq(students.cohort, derivedYear),
							sql`${students.academicYear} LIKE ${`%${derivedYear}%`}`,
						)!,
					);
				}
			}

			if (search) {
				conditions.push(
					sql`(LOWER(${students.name}) LIKE ${`%${search}%`} OR LOWER(COALESCE(${students.nim}, '')) LIKE ${`%${search}%`})`,
				);
			}

			if (status === "acc") {
				conditions.push(eq(students.overallStatus, "ACC"));
			} else if (status === "aman") {
				conditions.push(eq(students.overallStatus, "AMAN"));
			} else if (status === "proses" || status === "perhatian") {
				conditions.push(
					or(
						eq(students.overallStatus, "PROSES"),
						eq(students.overallStatus, "PERLU_PERHATIAN"),
					)!,
				);
			} else if (status === "butuh_perhatian" || status === "tidak_aman") {
				conditions.push(
					or(
						eq(students.overallStatus, "BUTUH_PERHATIAN"),
						eq(students.overallStatus, "TIDAK_AMAN"),
					)!,
				);
			}
			if (query?.rombel && query.rombel !== "all") {
				conditions.push(eq(students.rombel, query.rombel));
			}

			const whereClause = and(...conditions);

			// Cache key for pagination & filter combination
			const cacheKey = `cache:students:list:p${page}:l${limit}:c${cohort || "all"}:r${query?.rombel || "all"}:s${status || "all"}:q${search || ""}:a${isArchived}:w${includeWaiting}`;

			const responsePayload = await cacheFetch(
				cacheKey,
				async () => {
					// 1. Get total count for pagination
					const [countResult] = await db
						.select({ total: sql<number>`count(*)` })
						.from(students)
						.where(whereClause);

					const total = Number(countResult?.total || 0);
					const totalPages = Math.ceil(total / limit) || 1;

					if (total === 0) {
						return {
							data: [],
							meta: { page, limit, total: 0, totalPages: 1 },
						};
					}

					// 2. Select slim flat columns directly from single joined query
					const results = await db
						.select({
							student: {
								id: students.id,
								nim: students.nim,
								name: students.name,
								nickname: students.nickname,
								cohort: students.cohort,
								rombel: students.rombel,
								program: students.program,
								subProgram: students.subProgram,
								phone: students.phone,
								email: students.email,
								destinationCountry: students.destinationCountry,
								academicYear: students.academicYear,
								batch: students.batch,
								classType: students.classType,
								period: students.period,
								paId: students.paId,
								paName: users.fullName,
								studentStatus: students.studentStatus,
								overallStatus: students.overallStatus,
								profilePhotoUrl: students.profilePhotoUrl,
								updatedAt: students.updatedAt,
								createdAt: students.createdAt,
							},
							pmb: {
								id: pmbData.id,
								isGapYear: pmbData.isGapYear,
								status: pmbData.status,
								isAcc: pmbData.isAcc,
								formReceived: pmbData.formReceived,
								documentsComplete: pmbData.documentsComplete,
								dataInputted: pmbData.dataInputted,
								initialFollowUp: pmbData.initialFollowUp,
								pasFoto: pmbData.pasFoto,
								docKtp: pmbData.docKtp,
								docKk: pmbData.docKk,
								docCv: pmbData.docCv,
								docIjazah: pmbData.docIjazah,
								docTranskrip: pmbData.docTranskrip,
								docPassportDepan: pmbData.docPassportDepan,
								docPassportVisa: pmbData.docPassportVisa,
								docSkbm: pmbData.docSkbm,
								docPreMcu: pmbData.docPreMcu,
								docMcu: pmbData.docMcu,
								docBpjs: pmbData.docBpjs,
								docSla: pmbData.docSla,
								docSertifikasiBahasa: pmbData.docSertifikasiBahasa,
								timVisit: pmbData.timVisit,
								timSosialisasi: pmbData.timSosialisasi,
								roReferral: pmbData.roReferral,
								mitraSponsor: pmbData.mitraSponsor,
								koordinator: pmbData.koordinator,
								rekomendasi: pmbData.rekomendasi,
								referralCategory: pmbData.referralCategory,
								referralInstitutionName: pmbData.referralInstitutionName,
								referralContactName: pmbData.referralContactName,
								referralContactPhone: pmbData.referralContactPhone,
								rumahJuang: pmbData.rumahJuang,
								// Ringkasan syarat ACC (Skema Keuangan & Fee Sharing) untuk kolom Kelengkapan
								keuanganOk: sql<boolean>`exists (select 1 from pmb_payment_plan pp where pp.student_id = ${students.id} and coalesce(pp.total_biaya, 0) > 0 and coalesce(pp.pendaftaran_dp, 0) > 0)`,
								feeTotal: sql<number>`(select count(*)::int from fee_share_recipients f where f.student_id = ${students.id})`,
								feePaid: sql<number>`(select count(*)::int from fee_share_recipients f where f.student_id = ${students.id} and f.status_pencairan = 'sudah_dibayarkan')`,
							},
							crm: {
								id: crmData.id,
								status: crmData.status,
								isAcc: crmData.isAcc,
								isMonitoringParent: crmData.isMonitoringParent,
								isMonitoringIndustry: crmData.isMonitoringIndustry,
								isVocabComplete: crmData.isVocabComplete,
								hasStudyPermit: crmData.hasStudyPermit,
								practiceAttendance: crmData.practiceAttendance,
								practiceDaysPresent: crmData.practiceDaysPresent,
								practiceDaysTotal: crmData.practiceDaysTotal,
								isOdsReport: crmData.isOdsReport,
								isOds1Report: crmData.isOds1Report,
								isOds2Report: crmData.isOds2Report,
								isOds3Report: crmData.isOds3Report,
								isOds4Report: crmData.isOds4Report,
								isOds5Report: crmData.isOds5Report,
								odsDocumentation: crmData.odsDocumentation,
								isPrammagangReport: crmData.isPrammagangReport,
								// Dibutuhkan agar progres di daftar sama dengan panel (12 item)
								pramagangVideoStatus: crmData.pramagangVideoStatus,
								isMonthlyVideo: crmData.isMonthlyVideo,
								monthlyVideoStatus: crmData.monthlyVideoStatus,
								isTriDharma: sql<boolean>`(coalesce(${crmData.isTriDharma}, false) or coalesce(${crmData.triDharmaDetails}::jsonb @> '[{"isDone": true}]'::jsonb, false) or coalesce(${crmData.triDharmaDetails}::jsonb @> '[{"status": "DISETUJUI"}]'::jsonb, false))`,
								isPrammagangDocumentation: crmData.isPrammagangDocumentation,
								hasActiveCase: crmData.hasActiveCase,
								odsDetails: crmData.odsDetails,
								pramagangStartDate: crmData.pramagangStartDate,
								pramagangEndDate: crmData.pramagangEndDate,
								pramagangIndustry: crmData.pramagangIndustry,
								caseNotes: crmData.caseNotes,
							},
							finance: {
								id: financeData.id,
								status: financeData.status,
								isAcc: financeData.isAcc,
								totalBiayaPendidikan: financeData.totalBiayaPendidikan,
								totalBiayaPromosi: financeData.totalBiayaPromosi,
								registrasiNominal: financeData.registrasiNominal,
								registrasiPaidDate: financeData.registrasiPaidDate,
								registrasiBuktiBayarUrl: financeData.registrasiBuktiBayarUrl,
								registrasiStatus: financeData.registrasiStatus,
								metodePembayaran: financeData.metodePembayaran,
								talanganTipe: financeData.talanganTipe,
								mandiriSemesterNominal: financeData.mandiriSemesterNominal,
								mandiriSemesterStatus: financeData.mandiriSemesterStatus,
								mandiriInterviewNominal: financeData.mandiriInterviewNominal,
								mandiriInterviewStatus: financeData.mandiriInterviewStatus,
								mandiriKeberangkatanNominal:
									financeData.mandiriKeberangkatanNominal,
								mandiriKeberangkatanStatus:
									financeData.mandiriKeberangkatanStatus,
								t1SemesterNominalTotal: financeData.t1SemesterNominalTotal,
								t1SemesterNominalDibayar: financeData.t1SemesterNominalDibayar,
								t1SemesterNominalTalangan:
									financeData.t1SemesterNominalTalangan,
								t1SemesterStatus: financeData.t1SemesterStatus,
								t1InterviewNominal: financeData.t1InterviewNominal,
								t1InterviewStatus: financeData.t1InterviewStatus,
								t2KeberangkatanNominal: financeData.t2KeberangkatanNominal,
								t2KeberangkatanStatus: financeData.t2KeberangkatanStatus,
								adminTalaganNominal: financeData.adminTalaganNominal,
								adminTalaganStatus: financeData.adminTalaganStatus,
								toeicNominal: financeData.toeicNominal,
								toeicStatus: financeData.toeicStatus,
								pasporNominal: financeData.pasporNominal,
								pasporStatus: financeData.pasporStatus,
								rumahJuangNominal: financeData.rumahJuangNominal,
								rumahJuangStatus: financeData.rumahJuangStatus,
							},
							academic: {
								id: academicData.id,
								status: academicData.status,
								isAcc: academicData.isAcc,
								gpa: academicData.gpa,
								creditsCompleted: academicData.creditsCompleted,
								pddiktiInput: academicData.pddiktiInput,
								pddiktiStatus: academicData.pddiktiStatus,
								utsPassed: academicData.utsPassed,
								uasPassed: academicData.uasPassed,
								attitudeIndicator: academicData.attitudeIndicator,
								assignmentsCompleted: academicData.assignmentsCompleted,
								academicCommunication: academicData.academicCommunication,
								attendanceTotal: academicData.attendanceTotal,
								attendancePresent: academicData.attendancePresent,
								attendanceAlphaNote: academicData.attendanceAlphaNote,
								assessmentCompleted: academicData.assessmentCompleted,
								attendancePiketTotal: academicData.attendancePiketTotal,
								attendancePiketPresent: academicData.attendancePiketPresent,
								attendanceOdsTotal: academicData.attendanceOdsTotal,
								attendanceOdsPresent: academicData.attendanceOdsPresent,
								attendancePramagangTotal: academicData.attendancePramagangTotal,
								attendancePramagangPresent:
									academicData.attendancePramagangPresent,
							},
							pa: {
								id: paData.id,
								status: paData.status,
								isAcc: paData.isAcc,
								counselingDone: paData.counselingDone,
								mentalStable: paData.mentalStable,
								disciplineGood: paData.disciplineGood,
								vocabTarget: paData.vocabTarget,
								disciplineNotes: paData.disciplineNotes,
							},
							internship: {
								id: internshipData.id,
								status: internshipData.status,
								isAcc: internshipData.isAcc,
								praPasporPasFoto: internshipData.praPasporPasFoto,
								praPasporKtm: internshipData.praPasporKtm,
								praPasporKtp: internshipData.praPasporKtp,
								praPasporKk: internshipData.praPasporKk,
								praPasporAktaKelahiran: internshipData.praPasporAktaKelahiran,
								praPasporSuratIzinOrtu: internshipData.praPasporSuratIzinOrtu,
								praPasporSl21: internshipData.praPasporSl21,
								praPasporSkma: internshipData.praPasporSkma,
								praPasporLos: internshipData.praPasporLos,
								dokumentasiReady: internshipData.dokumentasiReady,
								agenReady: internshipData.agenReady,
								praPasporRekomendasiDisdik:
									internshipData.praPasporRekomendasiDisdik,
								praPasporKhs: internshipData.praPasporKhs,
								praPasporKrs: internshipData.praPasporKrs,
								praPasporTranskrip: internshipData.praPasporTranskrip,
								praPasporIjazah: internshipData.praPasporIjazah,
								praPasporGapYear: internshipData.praPasporGapYear,
								praPasporPddikti: internshipData.praPasporPddikti,
								praPasporCv: internshipData.praPasporCv,
								passportReady: internshipData.passportReady,
								interviewReady: internshipData.interviewReady,
								interviewDate: internshipData.interviewDate,
								interviewResult: internshipData.interviewResult,
								loaReady: internshipData.loaReady,
								loaCompany: internshipData.loaCompany,
								loaPosition: internshipData.loaPosition,
								loaConfirmed: internshipData.loaConfirmed,
								contractReady: internshipData.contractReady,
								contractDate: internshipData.contractDate,
								mcuReady: internshipData.mcuReady,
								mcuResult: internshipData.mcuResult,
								visaReady: internshipData.visaReady,
								visaType: internshipData.visaType,
								visaStatus: internshipData.visaStatus,
								ticketReady: internshipData.ticketReady,
								pdtReady: internshipData.pdtReady,
								moaReady: internshipData.moaReady,
								mouReady: internshipData.mouReady,
								suhanReady: internshipData.suhanReady,
								asesmenReady: internshipData.asesmenReady,
								agenDpPaid: internshipData.agenDpPaid,
								agenDpDate: internshipData.agenDpDate,
								agenDpNominal: internshipData.agenDpNominal,
								agenPelunasanPaid: internshipData.agenPelunasanPaid,
								agenPelunasanDate: internshipData.agenPelunasanDate,
								agenPelunasanNominal: internshipData.agenPelunasanNominal,
								isDanaTahap2Disbursed: internshipData.isDanaTahap2Disbursed,
								logbookReady: internshipData.logbookReady,
								laporanAkhirReady: internshipData.laporanAkhirReady,
								videoDokumentasiReady: internshipData.videoDokumentasiReady,
								videoDokumentasiLink: internshipData.videoDokumentasiLink,
								internshipCompany: internshipData.internshipCompany,
								estDepartureDate: internshipData.estDepartureDate,
							},
							decision: {
								id: finalDecision.id,
								evaluatorDecision: finalDecision.evaluatorDecision,
								evaluatorNotes: finalDecision.evaluatorNotes,
								decidedAt: finalDecision.decidedAt,
								isApprovedByDirector: finalDecision.isApprovedByDirector,
								departureDate: finalDecision.departureDate,
								notes: finalDecision.notes,
								confidentialNotes: finalDecision.confidentialNotes,
								skDocumentUrl: finalDecision.skDocumentUrl,
							},
						})
						.from(students)
						.leftJoin(pmbData, eq(students.id, pmbData.studentId))
						.leftJoin(crmData, eq(students.id, crmData.studentId))
						.leftJoin(financeData, eq(students.id, financeData.studentId))
						.leftJoin(academicData, eq(students.id, academicData.studentId))
						.leftJoin(paData, eq(students.id, paData.studentId))
						.leftJoin(internshipData, eq(students.id, internshipData.studentId))
						.leftJoin(finalDecision, eq(students.id, finalDecision.studentId))
						.leftJoin(users, eq(students.paId, users.id))
						.where(whereClause)
						.orderBy(desc(students.updatedAt), desc(students.id))
						.limit(limit)
						.offset(offset);

					// Fetch course grades for the fetched students to provide real-time attendance data
					const studentIds = results.map((r) => r.student.id);
					const grades =
						studentIds.length > 0
							? await db.query.courseGrades.findMany({
									where: inArray(courseGrades.studentId, studentIds),
									columns: {
										id: true,
										studentId: true,
										courseId: true,
										courseCode: true,
										courseName: true,
										totalMeetings: true,
										attendancePresent: true,
										attendanceRate: true,
										grade: true,
									},
								})
							: [];

					const gradesMap = new Map<number, any[]>();
					for (const g of grades) {
						const list = gradesMap.get(g.studentId) || [];
						list.push(g);
						gradesMap.set(g.studentId, list);
					}

					// Transform data structure to match frontend expectations while keeping payload ultra-slim
					const slimData = results.map((r) => ({
						...r,
						courseGrades: gradesMap.get(r.student.id) || [],
						financeSemesters: [],
						financeInstallments: [],
						financeCustomFields: [],
						financeTalanganInstallments: [],
					}));

					return {
						data: slimData,
						meta: {
							page,
							limit,
							total,
							totalPages,
						},
					};
				},
				CACHE_TTL_STUDENT_LIST,
			);

			// AKD-146: 8 syarat ACC Akademik dari satu aturan, dihitung di luar
			// cache agar selalu terbaru (KRS, nilai & ACC PA berubah di jalur lain)
			const accMap = await getAcademicAccRequirementsBulk(
				responsePayload.data.map((r: any) => r.student.id),
			);
			const dataWithAcc = responsePayload.data.map((r: any) => ({
				...r,
				accRequirements: accMap.get(r.student.id) ?? null,
			}));

			return {
				success: true,
				data: dataWithAcc,
				meta: responsePayload.meta,
			};
		},
		{
			query: t.Optional(
				t.Object({
					page: t.Optional(t.String()),
					limit: t.Optional(t.String()),
					cohort: t.Optional(t.String()),
					rombel: t.Optional(t.String()),
					status: t.Optional(t.String()),
					search: t.Optional(t.String()),
					archived: t.Optional(t.String()),
					all: t.Optional(t.String()),
					includeWaiting: t.Optional(t.String()),
				}),
			),
		},
	)
	.post(
		"/",
		async ({ body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			try {
				const result = await createStudentPipeline(body, user.id);
				return { success: true, data: result.student };
			} catch (error: any) {
				set.status = 400;
				return { success: false, message: error.message };
			}
		},
		{
			body: t.Object({
				// Skema keuangan awal (modal biaya PMB)
				totalBiaya: t.Optional(t.Integer({ minimum: 0, maximum: 999_999_999 })),
				pendaftaranDp: t.Optional(
					t.Integer({ minimum: 0, maximum: 999_999_999 }),
				),

				// Tab 1
				nim: t.Optional(t.String()),
				name: t.String(),
				nickname: t.Optional(t.String()),
				gender: t.Optional(t.String()),
				birthPlace: t.Optional(t.String()),
				birthDate: t.Optional(t.String()), // ISO string
				religion: t.Optional(t.String()),
				nationality: t.Optional(t.String()),
				addressStreet: t.Optional(t.String()),
				addressRt: t.Optional(t.String()),
				addressRw: t.Optional(t.String()),
				addressNo: t.Optional(t.String()),
				addressVillage: t.Optional(t.String()),
				addressDistrict: t.Optional(t.String()),
				addressCity: t.Optional(t.String()),
				addressProvince: t.Optional(t.String()),
				livingWith: t.Optional(t.String()),
				phone: t.Optional(t.String()),
				email: t.Optional(t.String()),
				profilePhotoUrl: t.Optional(t.String()),

				// Tab 2
				schoolOrigin: t.Optional(t.String()),
				schoolAddress: t.Optional(t.String()),
				schoolMajor: t.Optional(t.String()),
				lastEducation: t.Optional(LastEducation),
				priorCollege: t.Optional(t.String()),
				graduationYear: t.Optional(t.Number()),
				program: t.String(),
				subProgram: t.Optional(t.String()),
				classType: t.Optional(t.String()),
				batch: t.Optional(t.Number()),
				academicYear: t.Optional(t.String()),
				cohort: t.Number(),
				rombel: t.Optional(t.String()),

				// Tab 3
				bloodType: t.Optional(t.String()),
				diseaseHistory: t.Optional(t.String()),
				congenitalDisease: t.Optional(t.String()),
				height: t.Optional(t.Number()),
				weight: t.Optional(t.Number()),
				clothingSize: t.Optional(t.String()),
				colorBlindTest: t.Optional(t.String()),
				hasTattoo: t.Optional(t.Boolean()),
				hasPiercingNonStandard: t.Optional(t.Boolean()),
				hasMajorSurgeryHistory: t.Optional(t.Boolean()),
				hasChronicDisease: t.Optional(t.Boolean()),
				mcuConsentAgreed: t.Optional(t.Boolean()),
				hasBoneFracture: t.Optional(t.Boolean()),
				boneFractureLocation: t.Optional(t.String()),
				boneFractureYear: t.Optional(t.Number()),
				hasSurgery: t.Optional(t.Boolean()),
				surgeryType: t.Optional(t.String()),
				surgeryYear: t.Optional(t.Number()),

				// Tab 4, 5, 6
				parents: t.Optional(
					t.Array(
						t.Object({
							type: t.String(), // "ayah" | "ibu" | "wali"
							name: t.Optional(t.String()),
							birthPlace: t.Optional(t.String()),
							birthDate: t.Optional(t.String()), // ISO string
							religion: t.Optional(t.String()),
							nationality: t.Optional(t.String()),
							education: t.Optional(t.String()),
							job: t.Optional(t.String()),
							income: t.Optional(t.String()),
							address: t.Optional(t.String()),
							phone: t.Optional(t.String()),
							email: t.Optional(t.String()),
							status: t.Optional(t.String()),
							guardianRelation: t.Optional(t.String()),
						}),
					),
				),

				paId: t.Optional(t.Number()),
				studentStatus: t.Optional(t.String()),
				destinationCountry: t.Optional(t.String()),
				period: t.Optional(t.String()),
				rekomendasi: t.Optional(t.String()),
				timVisit: t.Optional(t.String()),
				timSosialisasi: t.Optional(t.String()),
				roReferral: t.Optional(t.String()),
				mitraSponsor: t.Optional(t.String()),
				koordinator: t.Optional(t.String()),
				referralCategory: t.Optional(t.String()),
				referralInstitutionName: t.Optional(t.String()),
				referralContactName: t.Optional(t.String()),
				referralContactPhone: t.Optional(t.String()),
				recommendedBy: t.Optional(t.String()),
				recommenderName: t.Optional(t.String()),
				emergencyContactName: t.Optional(t.String()),
				emergencyContactPhone: t.Optional(t.String()),
				emergencyContactRelation: t.Optional(t.String()),
				emergencyContacts: t.Optional(t.Any()),
				friendContacts: t.Optional(t.Any()),
			}),
		},
	)
	.put(
		"/:id",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);

			const current = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: { id: true, email: true, studentUserId: true },
			});
			if (!current) {
				set.status = 404;
				return { success: false, message: "Mahasiswa tidak ditemukan" };
			}

			// 1. Validasi email & nim (kalau berubah)
			if (body.nim) {
				const existingNim = await db.query.students.findFirst({
					where: eq(students.nim, body.nim),
				});
				if (existingNim && existingNim.id !== id) {
					set.status = 400;
					return { success: false, message: "NIM sudah terdaftar" };
				}
			}
			const newEmail =
				body.email === undefined ? undefined : body.email?.trim() || null;
			const emailChanged =
				newEmail !== undefined && newEmail !== (current.email || null);
			if (newEmail && emailChanged) {
				const existingEmail = await db.query.students.findFirst({
					where: eq(students.email, newEmail),
				});
				if (existingEmail && existingEmail.id !== id) {
					set.status = 400;
					return { success: false, message: "Email sudah terdaftar" };
				}
				const existingAccount = await db.query.users.findFirst({
					where: or(
						eq(users.email, newEmail),
						eq(users.email, newEmail.toLowerCase()),
						eq(users.username, newEmail),
					),
					columns: { id: true },
				});
				if (existingAccount && existingAccount.id !== current.studentUserId) {
					set.status = 400;
					return {
						success: false,
						message: "Email sudah terdaftar pada akun pengguna lain",
					};
				}
			}

			const waitingErr = await checkWaitingStatusChange(
				id,
				body.studentStatus,
				user,
			);
			if (waitingErr) {
				set.status = 400;
				return { success: false, message: waitingErr };
			}

			// Hanya kolom yang dikirim yang diubah; null berarti dikosongkan
			const sent = (keys: readonly string[]) =>
				Object.fromEntries(
					keys.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]),
				);

			await db.transaction(async (tx) => {
				// 2. Update student
				await tx
					.update(students)
					.set({
						...sent([
							"name",
							"nickname",
							"cohort",
							"program",
							"subProgram",
							"birthPlace",
							"gender",
							"religion",
							"nationality",
							"addressStreet",
							"addressRt",
							"addressRw",
							"addressNo",
							"addressVillage",
							"addressDistrict",
							"addressCity",
							"addressProvince",
							"livingWith",
							"schoolOrigin",
							"schoolAddress",
							"schoolMajor",
							"graduationYear",
							"classType",
							"batch",
							"phone",
							"profilePhotoUrl",
							"paId",
							"destinationCountry",
							"period",
							"rombel",
						]),
						// Tahun ajaran mengikuti angkatan; tanpa angkatan di body, nilai lama dipertahankan
						...(body.cohort !== undefined && body.cohort !== null
							? { academicYear: academicYearFromCohort(Number(body.cohort)) }
							: {}),
						...(body.nim !== undefined ? { nim: body.nim || null } : {}),
						...(newEmail !== undefined ? { email: newEmail } : {}),
						...(body.birthDate !== undefined
							? { birthDate: body.birthDate ? new Date(body.birthDate) : null }
							: {}),
						...(body.lastEducation !== undefined
							? { lastEducation: body.lastEducation || null }
							: {}),
						...(body.priorCollege !== undefined
							? { priorCollege: body.priorCollege || null }
							: {}),
						// Tanpa status di body, status lama dipertahankan (jangan mengaktifkan waiting list)
						...(body.studentStatus
							? { studentStatus: body.studentStatus }
							: {}),
						...(body.emergencyContacts !== undefined ||
						body.emergencyContactName !== undefined ||
						body.emergencyContactPhone !== undefined ||
						body.emergencyContactRelation !== undefined
							? normalizeEmergencyContacts(body)
							: {}),
						updatedAt: new Date(),
					})
					.where(eq(students.id, id));

				// 2b. Akun login mahasiswa mengikuti data diri
				if (current.studentUserId) {
					const account = await tx.query.users.findFirst({
						where: eq(users.id, current.studentUserId),
						columns: { username: true },
					});
					const accountUpdates: Record<string, unknown> = {
						...(body.name ? { fullName: body.name } : {}),
						...(body.phone !== undefined ? { phone: body.phone || null } : {}),
						...(body.profilePhotoUrl !== undefined
							? { profilePhotoUrl: body.profilePhotoUrl || null }
							: {}),
						...(emailChanged ? { email: newEmail } : {}),
						// Username yang masih berupa email lama ikut diganti
						...(emailChanged && newEmail && account?.username === current.email
							? { username: newEmail }
							: {}),
					};
					if (Object.keys(accountUpdates).length > 0) {
						await tx
							.update(users)
							.set({ ...accountUpdates, updatedAt: new Date() })
							.where(eq(users.id, current.studentUserId));
					}
				}

				// 3. Update Student Health
				const healthData: Record<string, any> = {
					...sent([
						"bloodType",
						"diseaseHistory",
						"congenitalDisease",
						"height",
						"weight",
						"clothingSize",
						"colorBlindTest",
						...PRE_MCU_FLAGS,
					]),
				};
				if (body.hasBoneFracture !== undefined) {
					const has = isTrue(body.hasBoneFracture);
					healthData.hasBoneFracture = has;
					healthData.boneFractureLocation = has
						? body.boneFractureLocation || null
						: null;
					healthData.boneFractureYear =
						has && body.boneFractureYear ? Number(body.boneFractureYear) : null;
				}
				if (body.hasSurgery !== undefined) {
					const has = isTrue(body.hasSurgery);
					healthData.hasSurgery = has;
					healthData.surgeryType = has ? body.surgeryType || null : null;
					healthData.surgeryYear =
						has && body.surgeryYear ? Number(body.surgeryYear) : null;
				}
				if (Object.keys(healthData).length > 0) {
					healthData.updatedAt = new Date();
					const existingHealth = await tx.query.studentHealth.findFirst({
						where: eq(studentHealth.studentId, id),
						columns: { id: true },
					});
					if (existingHealth) {
						await tx
							.update(studentHealth)
							.set(healthData)
							.where(eq(studentHealth.studentId, id));
					} else {
						await tx
							.insert(studentHealth)
							.values({ ...healthData, studentId: id });
					}
				}

				// 4. Update Student Parents (Ayah, Ibu, Wali)
				if (body.parents !== undefined) {
					const previous = await tx.query.studentParents.findMany({
						where: eq(studentParents.studentId, id),
					});
					const rows = mergeParents(id, previous, body.parents);
					await tx
						.delete(studentParents)
						.where(eq(studentParents.studentId, id));
					if (rows.length > 0) await tx.insert(studentParents).values(rows);
				}

				// 5. Update PMB Data
				await tx
					.update(pmbData)
					.set({
						...sent([
							"rekomendasi",
							"timVisit",
							"timSosialisasi",
							"roReferral",
							"mitraSponsor",
							"koordinator",
							"referralCategory",
							"referralInstitutionName",
							"referralContactName",
							"referralContactPhone",
							"recommendedBy",
							"recommenderName",
						]),
						updatedAt: new Date(),
					})
					.where(eq(pmbData.studentId, id));

				// 6. Catat di auditLogs
				await tx.insert(auditLogs).values({
					userId: user.id,
					action: "UPDATE_STUDENT",
					entity: "students",
					entityId: id,
					details: {
						nim: body.nim,
						name: body.name,
						fields: Object.keys(body),
					},
				});
			});

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true };
		},
		{
			body: t.Object({
				// Tab 1
				nim: t.Optional(t.Nullable(t.String())),
				name: t.String(),
				nickname: t.Optional(t.Nullable(t.String())),
				gender: t.Optional(t.Nullable(t.String())),
				birthPlace: t.Optional(t.Nullable(t.String())),
				birthDate: t.Optional(t.Nullable(t.String())),
				religion: t.Optional(t.Nullable(t.String())),
				nationality: t.Optional(t.Nullable(t.String())),
				addressStreet: t.Optional(t.Nullable(t.String())),
				addressRt: t.Optional(t.Nullable(t.String())),
				addressRw: t.Optional(t.Nullable(t.String())),
				addressNo: t.Optional(t.Nullable(t.String())),
				addressVillage: t.Optional(t.Nullable(t.String())),
				addressDistrict: t.Optional(t.Nullable(t.String())),
				addressCity: t.Optional(t.Nullable(t.String())),
				addressProvince: t.Optional(t.Nullable(t.String())),
				livingWith: t.Optional(t.Nullable(t.String())),
				phone: t.Optional(t.Nullable(t.String())),
				email: t.Optional(t.Nullable(t.String())),
				profilePhotoUrl: t.Optional(t.Nullable(t.String())),

				// Tab 2
				schoolOrigin: t.Optional(t.Nullable(t.String())),
				schoolAddress: t.Optional(t.Nullable(t.String())),
				schoolMajor: t.Optional(t.Nullable(t.String())),
				lastEducation: t.Optional(t.Nullable(LastEducation)),
				priorCollege: t.Optional(t.Nullable(t.String())),
				graduationYear: t.Optional(t.Nullable(t.Number())),
				program: t.String(),
				subProgram: t.Optional(t.Nullable(t.String())),
				classType: t.Optional(t.Nullable(t.String())),
				batch: t.Optional(t.Nullable(t.Number())),
				academicYear: t.Optional(t.Nullable(t.String())),
				cohort: t.Number(),
				rombel: t.Optional(t.Nullable(t.String())),

				// Tab 3
				bloodType: t.Optional(t.Nullable(t.String())),
				diseaseHistory: t.Optional(t.Nullable(t.String())),
				congenitalDisease: t.Optional(t.Nullable(t.String())),
				height: t.Optional(t.Nullable(t.Number())),
				weight: t.Optional(t.Nullable(t.Number())),
				clothingSize: t.Optional(t.Nullable(t.String())),
				colorBlindTest: t.Optional(t.Nullable(t.String())),
				hasTattoo: t.Optional(t.Boolean()),
				hasPiercingNonStandard: t.Optional(t.Boolean()),
				hasMajorSurgeryHistory: t.Optional(t.Boolean()),
				hasChronicDisease: t.Optional(t.Boolean()),
				mcuConsentAgreed: t.Optional(t.Boolean()),
				hasBoneFracture: t.Optional(t.Nullable(t.Boolean())),
				boneFractureLocation: t.Optional(t.Nullable(t.String())),
				boneFractureYear: t.Optional(t.Nullable(t.Number())),
				hasSurgery: t.Optional(t.Nullable(t.Boolean())),
				surgeryType: t.Optional(t.Nullable(t.String())),
				surgeryYear: t.Optional(t.Nullable(t.Number())),

				// Tab 4, 5, 6
				parents: t.Optional(
					t.Array(
						t.Object({
							type: t.String(),
							name: t.Optional(t.String()),
							birthPlace: t.Optional(t.Nullable(t.String())),
							birthDate: t.Optional(t.Nullable(t.String())),
							religion: t.Optional(t.Nullable(t.String())),
							nationality: t.Optional(t.Nullable(t.String())),
							education: t.Optional(t.Nullable(t.String())),
							job: t.Optional(t.Nullable(t.String())),
							income: t.Optional(t.Nullable(t.String())),
							address: t.Optional(t.Nullable(t.String())),
							phone: t.Optional(t.Nullable(t.String())),
							email: t.Optional(t.Nullable(t.String())),
							status: t.Optional(t.Nullable(t.String())),
							guardianRelation: t.Optional(t.Nullable(t.String())),
						}),
					),
				),

				paId: t.Optional(t.Nullable(t.Number())),
				studentStatus: t.Optional(t.String()),
				destinationCountry: t.Optional(t.Nullable(t.String())),
				period: t.Optional(t.Nullable(t.String())),
				rekomendasi: t.Optional(t.Nullable(t.String())),
				timVisit: t.Optional(t.Nullable(t.String())),
				timSosialisasi: t.Optional(t.Nullable(t.String())),
				roReferral: t.Optional(t.Nullable(t.String())),
				mitraSponsor: t.Optional(t.Nullable(t.String())),
				koordinator: t.Optional(t.Nullable(t.String())),
				referralCategory: t.Optional(t.Nullable(t.String())),
				referralInstitutionName: t.Optional(t.Nullable(t.String())),
				referralContactName: t.Optional(t.Nullable(t.String())),
				referralContactPhone: t.Optional(t.Nullable(t.String())),
				recommendedBy: t.Optional(t.Nullable(t.String())),
				recommenderName: t.Optional(t.Nullable(t.String())),
				emergencyContactName: t.Optional(t.Nullable(t.String())),
				emergencyContactPhone: t.Optional(t.Nullable(t.String())),
				emergencyContactRelation: t.Optional(t.Nullable(t.String())),
				emergencyContacts: t.Optional(t.Any()),
			}),
		},
	)
	.patch(
		"/:id",
		async ({ params, body, set, user, request }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);

			// If nim changed, validate unique
			if (body.nim) {
				const existing = await db.query.students.findFirst({
					where: eq(students.nim, body.nim),
				});
				if (existing && existing.id !== id) {
					set.status = 400;
					return { success: false, message: "NIM sudah terdaftar" };
				}
			}

			const prevStudent = await db.query.students.findFirst({
				where: eq(students.id, id),
			});

			await db
				.update(students)
				.set({
					...body,
					updatedAt: new Date(),
				})
				.where(eq(students.id, id));

			if (prevStudent) {
				if (
					body.studentStatus !== undefined &&
					body.studentStatus !== prevStudent.studentStatus
				) {
					await recordGraduationStatusAudit({
						user,
						studentId: id,
						panel: "akademik",
						action: "STUDENT_STATUS_UPDATED",
						entity: "student_status",
						entityId: id,
						targetLabel: `Status Mahasiswa — ${prevStudent.name}`,
						beforeData: { studentStatus: prevStudent.studentStatus },
						afterData: { studentStatus: body.studentStatus },
						summary: `Mengubah status mahasiswa ${prevStudent.name} dari "${prevStudent.studentStatus || "-"}" menjadi "${body.studentStatus}"`,
						request,
					});
				}
				const profileDiff = computeObjectDiff(
					prevStudent as unknown as Record<string, unknown>,
					body as unknown as Record<string, unknown>,
					[
						"nim",
						"name",
						"cohort",
						"rombel",
						"program",
						"subProgram",
						"paId",
						"destinationCountry",
						"period",
					].filter((k) => body[k] !== undefined),
				);
				if (profileDiff.changed) {
					await recordAuditEvent({
						user,
						studentId: id,
						category: "student",
						panel: "akademik",
						action: "STUDENT_PROFILE_UPDATED",
						entity: "student",
						entityId: id,
						targetLabel: `Profil Mahasiswa — ${body.name || prevStudent.name}`,
						beforeData: profileDiff.beforeData,
						afterData: profileDiff.afterData,
						summary: `Memperbarui data mahasiswa (${profileDiff.changedKeys.join(", ")})`,
						request,
					});
				}
			}

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true };
		},
		{
			body: t.Object({
				nim: t.Optional(t.String()),
				name: t.Optional(t.String()),
				cohort: t.Optional(t.Number()),
				rombel: t.Optional(t.String()),
				program: t.Optional(t.String()),
				subProgram: t.Optional(t.String()),
				phone: t.Optional(t.String()),
				parentName: t.Optional(t.String()),
				paId: t.Optional(t.Number()),
				studentStatus: t.Optional(t.String()),
				destinationCountry: t.Optional(t.String()),
				period: t.Optional(t.String()),
			}),
		},
	)
	.patch(
		"/:id/rombel",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);
			const targetRombel = (body.rombel || "Kelas A").trim();

			await db
				.update(students)
				.set({
					rombel: targetRombel,
					updatedAt: new Date(),
				})
				.where(eq(students.id, id));

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return {
				success: true,
				message: `Rombel berhasil diubah menjadi ${targetRombel}`,
			};
		},
		{
			body: t.Object({
				rombel: t.String(),
			}),
		},
	)
	.post(
		"/:id/profile-photo",
		async ({ params, body, set, user, request }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);
			const file = body.file as File;

			if (!file) {
				set.status = 400;
				return { success: false, message: "Tidak ada file yang diupload" };
			}

			const prevStudent = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: {
					id: true,
					name: true,
					studentUserId: true,
					profilePhotoUrl: true,
				},
			});

			// Upload foto profil via FileService
			let fileUrl: string;
			try {
				const uploadResult = await fileService.uploadFile({
					file,
					studentId: id,
					category: "profile",
					panel: "pmb",
					documentKey: "profile_photo",
					uploadedBy: user.id,
					visibility: "public",
				});
				fileUrl = `/files/${uploadResult.id}/download`;
			} catch (err) {
				const error = err as Error;
				set.status = 400;
				return { success: false, message: error.message };
			}

			await db
				.update(students)
				.set({ profilePhotoUrl: fileUrl, updatedAt: new Date() })
				.where(eq(students.id, id));

			if (prevStudent?.studentUserId) {
				await db
					.update(users)
					.set({ profilePhotoUrl: fileUrl, updatedAt: new Date() })
					.where(eq(users.id, prevStudent.studentUserId));
			}

			await recordFileAudit({
				user,
				studentId: id,
				panel: "pmb",
				action: "PROFILE_PHOTO_UPDATED",
				entity: "student",
				entityId: id,
				targetLabel: `Foto Profil — ${file.name}`,
				beforeData: prevStudent?.profilePhotoUrl
					? { profilePhotoUrl: prevStudent.profilePhotoUrl }
					: null,
				afterData: {
					profilePhotoUrl: fileUrl,
					fileName: file.name,
					fileSize: file.size,
				},
				summary: `Mengunggah foto profil "${file.name}"`,
				request,
			});

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
			]);

			return { success: true, url: fileUrl };
		},
		{
			body: t.Object({
				file: t.File(),
			}),
		},
	)
	.patch("/:id/archive", async ({ params, set, user, request }: any) => {
		if (!hasRole(user, "superadmin", "pmb", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = parseInt(params.id, 10);
		const prevStudent = await db.query.students.findFirst({
			where: eq(students.id, id),
			columns: { id: true, name: true, nim: true, isArchived: true },
		});
		await db
			.update(students)
			.set({ isArchived: true, updatedAt: new Date() })
			.where(eq(students.id, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "akademik",
			action: "STUDENT_ARCHIVED",
			entity: "student_status",
			entityId: id,
			targetLabel: `Arsip Mahasiswa — ${prevStudent?.name || id}`,
			beforeData: { isArchived: Boolean(prevStudent?.isArchived) },
			afterData: { isArchived: true },
			summary: `Mengarsipkan mahasiswa ${prevStudent?.name || `#${id}`}`,
			request,
		});

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:list:*"),
			cacheInvalidatePattern(`cache:mahasiswa:*`),
		]);

		return { success: true, message: "Berhasil mengarsipkan mahasiswa" };
	})
	.post("/:id/generate-account", async ({ params, set, user }: any) => {
		if (!hasRole(user, "superadmin", "pmb", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = parseInt(params.id, 10);

		const studentData = await db.query.students.findFirst({
			where: eq(students.id, id),
		});

		if (!studentData) {
			set.status = 404;
			return { success: false, message: "Mahasiswa tidak ditemukan" };
		}

		if (studentData.studentUserId) {
			set.status = 400;
			return { success: false, message: "Mahasiswa sudah memiliki akun" };
		}

		// Generate account (Default password: DDMMYYYY tanggal lahir, wajib diganti saat pertama masuk)
		const defaultPassword = formatBirthDateToPassword(studentData.birthDate);
		const passwordHash = await hashPassword(defaultPassword);

		const [newUser] = await db
			.insert(users)
			.values({
				username:
					studentData.nim || studentData.email || `mhs_${studentData.id}`,
				passwordHash,
				fullName: studentData.name,
				role: "mahasiswa",
				mustChangePassword: true,
			})
			.returning();

		await db
			.update(students)
			.set({ studentUserId: newUser.id, updatedAt: new Date() })
			.where(eq(students.id, id));

		return {
			success: true,
			message: `Akun mahasiswa berhasil dibuat dengan password default: ${defaultPassword}`,
		};
	})
	.patch("/:id/unarchive", async ({ params, set, user, request }: any) => {
		if (!hasRole(user, "superadmin", "pmb", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = parseInt(params.id, 10);
		const prevStudent = await db.query.students.findFirst({
			where: eq(students.id, id),
			columns: { id: true, name: true, nim: true, isArchived: true },
		});
		await db
			.update(students)
			.set({ isArchived: false, updatedAt: new Date() })
			.where(eq(students.id, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "akademik",
			action: "STUDENT_UNARCHIVED",
			entity: "student_status",
			entityId: id,
			targetLabel: `Pemulihan Arsip — ${prevStudent?.name || id}`,
			beforeData: { isArchived: Boolean(prevStudent?.isArchived) },
			afterData: { isArchived: false },
			summary: `Memulihkan mahasiswa ${prevStudent?.name || `#${id}`} dari arsip`,
			request,
		});

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:list:*"),
			cacheInvalidatePattern(`cache:mahasiswa:*`),
		]);

		return {
			success: true,
			message: "Berhasil memulihkan mahasiswa dari arsip",
		};
	})
	.delete("/:id", async ({ params, set, user }: any) => {
		if (!hasRole(user, "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message:
					"Forbidden: Hanya Superadmin yang memiliki izin menghapus data mahasiswa secara permanen",
			};
		}
		const id = parseInt(params.id, 10);

		const student = await db.query.students.findFirst({
			where: eq(students.id, id),
		});

		if (!student) {
			set.status = 404;
			return {
				success: false,
				message: "Mahasiswa tidak ditemukan",
			};
		}

		// Hapus seluruh data relasional dalam transaksi database
		try {
			await db.transaction(async (tx) => {
				// 1. PMB Relations
				await tx
					.delete(pmbFeeDisbursements)
					.where(eq(pmbFeeDisbursements.studentId, id));
				await tx
					.delete(feeShareRecipients)
					.where(eq(feeShareRecipients.studentId, id));
				await tx.delete(pmbPaymentPlan).where(eq(pmbPaymentPlan.studentId, id));
				await tx.delete(pmbDocuments).where(eq(pmbDocuments.studentId, id));
				await tx.delete(pmbData).where(eq(pmbData.studentId, id));

				// 2. Personal & Health & Parents
				await tx.delete(studentHealth).where(eq(studentHealth.studentId, id));
				await tx.delete(studentParents).where(eq(studentParents.studentId, id));

				// 3. CRM Relations
				await tx.delete(crmDocuments).where(eq(crmDocuments.studentId, id));
				await tx.delete(crmLogs).where(eq(crmLogs.studentId, id));
				await tx.delete(crmData).where(eq(crmData.studentId, id));

				// 4. Finance Relations
				await tx
					.delete(financeDocuments)
					.where(eq(financeDocuments.studentId, id));
				const sems = await tx
					.select({ id: financeSemesters.id })
					.from(financeSemesters)
					.where(eq(financeSemesters.studentId, id));
				if (sems.length > 0) {
					await tx.delete(financeSemesterInstallments).where(
						inArray(
							financeSemesterInstallments.semesterId,
							sems.map((s) => s.id),
						),
					);
				}
				await tx
					.delete(financeSemesters)
					.where(eq(financeSemesters.studentId, id));
				await tx
					.delete(financeCustomFields)
					.where(eq(financeCustomFields.studentId, id));
				await tx
					.delete(financeTalanganInstallments)
					.where(eq(financeTalanganInstallments.studentId, id));
				await tx.delete(financeData).where(eq(financeData.studentId, id));

				// 5. Academic & Grades Relations
				await tx
					.delete(academicAttitudeLogs)
					.where(eq(academicAttitudeLogs.studentId, id));
				await tx
					.delete(courseGradeDocuments)
					.where(eq(courseGradeDocuments.studentId, id));
				await tx.delete(courseGrades).where(eq(courseGrades.studentId, id));
				await tx
					.delete(academicDocuments)
					.where(eq(academicDocuments.studentId, id));
				await tx.delete(academicData).where(eq(academicData.studentId, id));

				// 6. PA Relations
				await tx.delete(vocabLogs).where(eq(vocabLogs.studentId, id));
				await tx.delete(counselingLogs).where(eq(counselingLogs.studentId, id));
				await tx
					.delete(paInterviewLogs)
					.where(eq(paInterviewLogs.studentId, id));
				await tx
					.delete(paTripartiteLogs)
					.where(eq(paTripartiteLogs.studentId, id));
				await tx.delete(paDocuments).where(eq(paDocuments.studentId, id));
				await tx.delete(paData).where(eq(paData.studentId, id));

				// 7. Magang / Internship & Decisions Relations
				await tx
					.delete(postInternshipDocs)
					.where(eq(postInternshipDocs.studentId, id));
				await tx
					.delete(entrepreneurshipRecords)
					.where(eq(entrepreneurshipRecords.studentId, id));
				await tx
					.delete(internshipDocuments)
					.where(eq(internshipDocuments.studentId, id));
				await tx.delete(internshipData).where(eq(internshipData.studentId, id));
				await tx.delete(finalDecision).where(eq(finalDecision.studentId, id));
				await tx.delete(internalNotes).where(eq(internalNotes.studentId, id));
				// Pertahankan jejak audit historis dengan melepaskan FK studentId agar tidak error saat hard delete
				await tx
					.update(auditLogs)
					.set({
						studentId: null,
						targetLabel: `${student.name}${student.nim ? ` (${student.nim})` : ""} [Dihapus]`,
					})
					.where(
						or(
							eq(auditLogs.studentId, id),
							and(eq(auditLogs.entity, "student"), eq(auditLogs.entityId, id)),
						),
					);

				// Relasi lain yang juga merujuk mahasiswa
				const assessments = await tx
					.select({ id: departureAssessments.id })
					.from(departureAssessments)
					.where(eq(departureAssessments.studentId, id));
				if (assessments.length > 0) {
					await tx.delete(departureAssessmentNotes).where(
						inArray(
							departureAssessmentNotes.assessmentId,
							assessments.map((a) => a.id),
						),
					);
				}
				for (const table of [
					departureAssessments,
					overseasProgramChecklists,
					academicKhsTranscripts,
					weeklyEvents,
					courseMeetingAttendances,
					courseEnrollments,
					internshipMonitoringSchedule,
					paHafalanSessions,
					paStudentNotes,
					selfieFraudFlags,
					attendanceRecords,
					odsAttendanceRecords,
					pramagangAttendanceRecords,
					morningAssemblyRecords,
				]) {
					await tx.delete(table).where(eq(table.studentId, id));
				}

				// Formulir pendaftaran & berkas disimpan sebagai arsip: lepas relasinya
				await tx
					.update(pmbFormResponses)
					.set({ studentId: null })
					.where(eq(pmbFormResponses.studentId, id));
				await tx
					.update(files)
					.set({ studentId: null, updatedAt: new Date() })
					.where(eq(files.studentId, id));

				// 8. Hapus data utama mahasiswa
				await tx.delete(students).where(eq(students.id, id));

				// 9. Hapus user login mahasiswa jika ada
				if (student.studentUserId) {
					await tx.delete(users).where(eq(users.id, student.studentUserId));
				}
			});
		} catch (dbErr: any) {
			console.error("[DELETE /students/:id] Transaction error:", dbErr);
			set.status = 500;
			return {
				success: false,
				message: `Gagal menghapus mahasiswa: ${dbErr?.message || "Kesalahan database"}`,
			};
		}

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:list:*"),
			cacheInvalidatePattern(`cache:mahasiswa:*`),
		]);

		return {
			success: true,
			message: "Berhasil menghapus mahasiswa beserta seluruh data terkait",
		};
	})
	.get("/cohorts", async () => {
		const cohortsResult = await db
			.selectDistinct({ cohort: students.cohort })
			.from(students)
			.where(
				and(
					eq(students.isArchived, false),
					sql`${students.cohort} IS NOT NULL`,
				),
			)
			.orderBy(sql`${students.cohort} desc`);

		const cohortList = cohortsResult
			.map((c) => c.cohort)
			.filter((c): c is number => typeof c === "number" && !Number.isNaN(c));

		return { success: true, data: cohortList };
	})
	.get("/:id", async (context) => {
		const { params, set } = context;
		const id = parseInt(params.id, 10);
		if (Number.isNaN(id)) {
			set.status = 400;
			return { success: false, message: "Invalid ID" };
		}
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;

		const cacheKey = `cache:student:${id}`;
		const responseData = await cacheFetch(
			cacheKey,
			async () => {
				const student = await db.query.students.findFirst({
					where: eq(students.id, id),
					with: {
						pa: { columns: { id: true, fullName: true, username: true } },
					},
				});

				if (!student) {
					return null;
				}

				const [
					pmb,
					pmbPayment,
					crm,
					finance,
					academic,
					pa,
					internship,
					decision,
					grades,
					parents,
					friendContacts,
					health,
				] = await Promise.all([
					db.query.pmbData.findFirst({
						where: eq(pmbData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.pmbPaymentPlan.findFirst({
						where: eq(pmbPaymentPlan.studentId, id),
					}),
					db.query.crmData.findFirst({
						where: eq(crmData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.financeData.findFirst({
						where: eq(financeData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.academicData.findFirst({
						where: eq(academicData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.paData.findFirst({
						where: eq(paData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.internshipData.findFirst({
						where: eq(internshipData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.finalDecision.findFirst({
						where: eq(finalDecision.studentId, id),
					}),
					db.query.courseGrades.findMany({
						where: eq(courseGrades.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.studentParents.findMany({
						where: eq(studentParents.studentId, id),
					}),
					db.query.studentFriendContacts.findMany({
						where: eq(studentFriendContacts.studentId, id),
					}),
					db.query.studentHealth.findFirst({
						where: eq(studentHealth.studentId, id),
					}),
				]);

				return {
					student,
					pmb: pmb ? { ...pmb, paymentPlan: pmbPayment, finance } : null,
					crm,
					finance,
					academic,
					pa,
					internship,
					decision,
					courseGrades: grades,
					parents,
					friendContacts,
					health,
				};
			},
			CACHE_TTL_DETAIL,
		);

		if (!responseData) {
			set.status = 404;
			return { success: false, message: "Student not found" };
		}

		// Data pribadi Magang (ahli waris, paspor) hanya untuk tim Magang dan
		// mahasiswa itu sendiri (akses mahasiswa sudah dibatasi ke datanya)
		const viewer = (context as any).user;
		const isStudentViewer = getUserRoles(viewer).every(
			(role) => role === "mahasiswa",
		);
		const internship =
			responseData.internship && !isStudentViewer
				? redactInternshipFor(responseData.internship, viewer)
				: responseData.internship;

		return {
			success: true,
			data: { ...responseData, internship },
		};
	})
	.get("/:id/health", async (context: any) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const data = await db.query.studentHealth.findFirst({
			where: eq(studentHealth.studentId, id),
		});
		return { success: true, data };
	})
	.get("/:id/parents", async (context: any) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const data = await db.query.studentParents.findMany({
			where: eq(studentParents.studentId, id),
		});
		return { success: true, data };
	})
	// GET list of all PA users (for dropdown)
	.get("/pa-list", async ({ set, user }: any) => {
		if (!hasRole(user, "superadmin", "pmb", "akademik", "pa")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		// Hanya role PA. Dulu role "dosen" ikut terdaftar sehingga Dosen Pengajar
		// tercampur di dropdown Dosen PA dan mudah salah pilih.
		const paUsers = await db
			.select({ id: users.id, fullName: users.fullName })
			.from(users)
			.where(or(eq(users.role, "pa"), sql`${users.roles} @> '["pa"]'::jsonb`)!)
			.orderBy(users.fullName);
		return { success: true, data: paUsers };
	})
	// PATCH student status (Hanya Akademik & Superadmin - Task L-1)
	.patch(
		"/:id/student-status",
		async ({ params, body, set, user, request }: any) => {
			if (!hasRole(user, "superadmin", "akademik")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya Akademik dan Superadmin yang berhak mengubah status mahasiswa",
				};
			}
			const id = parseInt(params.id, 10);
			const waitingErr = await checkWaitingStatusChange(
				id,
				body.studentStatus,
				user,
			);
			if (waitingErr) {
				set.status = 400;
				return { success: false, message: waitingErr };
			}
			const prevStudent = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: { id: true, name: true, nim: true, studentStatus: true },
			});
			await db
				.update(students)
				.set({ studentStatus: body.studentStatus, updatedAt: new Date() })
				.where(eq(students.id, id));

			if (!prevStudent || prevStudent.studentStatus !== body.studentStatus) {
				await recordGraduationStatusAudit({
					user,
					studentId: id,
					panel: "akademik",
					action: "STUDENT_STATUS_UPDATED",
					entity: "student_status",
					entityId: id,
					targetLabel: `Status Mahasiswa — ${prevStudent?.name || `#${id}`}`,
					beforeData: { studentStatus: prevStudent?.studentStatus ?? null },
					afterData: { studentStatus: body.studentStatus },
					reason: body.reason || null,
					summary: `Mengubah status mahasiswa ${prevStudent?.name || `#${id}`} dari "${prevStudent?.studentStatus || "-"}" menjadi "${body.studentStatus}"`,
					request,
				});
			}

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true, message: "Status mahasiswa berhasil diperbarui" };
		},
		{
			body: t.Object({
				studentStatus: t.String(),
				reason: t.Optional(t.String()),
			}),
		},
	)
	// PATCH student NIM
	.patch(
		"/:id/nim",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);

			// Jika body.generateAuto true atau body.nim kosong, gunakan penerbitan otomatis
			if (body.generateAuto || !body.nim) {
				const validUserId = await getValidUserId(user);
				const autoRes = await autoIssueStudentNim(id, validUserId ?? undefined);
				if (!autoRes.success) {
					set.status = 400;
					return autoRes;
				}
				return autoRes;
			}

			// Check clearance (Wajib Registrasi Awal / DP Lunas dan Terverifikasi Finance)
			if (body.nim && !hasRole(user, "superadmin")) {
				const [finRecord, planRecord] = await Promise.all([
					db.query.financeData.findFirst({
						where: eq(financeData.studentId, id),
					}),
					db.query.pmbPaymentPlan.findFirst({
						where: eq(pmbPaymentPlan.studentId, id),
					}),
				]);
				const isFinanceLunas = Boolean(
					finRecord?.registrasiStatus ||
						(finRecord as any)?.registrationPaid ||
						planRecord?.statusDp,
				);
				if (!isFinanceLunas) {
					set.status = 400;
					return {
						success: false,
						message:
							"NIM mahasiswa tidak dapat di-input atau diedit: Pembayaran registrasi awal (DP) belum lunas dan belum diverifikasi oleh Finance.",
					};
				}
			}

			// Check for duplicate NIM (exclude self)
			if (body.nim) {
				const existing = await db.query.students.findFirst({
					where: eq(students.nim, body.nim),
				});
				if (existing && existing.id !== id) {
					set.status = 400;
					return {
						success: false,
						message: "NIM sudah digunakan oleh mahasiswa lain",
					};
				}
			}
			await db
				.update(students)
				.set({ nim: body.nim || null, updatedAt: new Date() })
				.where(eq(students.id, id));

			// Sinkronisasi username user mahasiswa jika ada
			const studentRec = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: { studentUserId: true },
			});
			if (studentRec?.studentUserId && body.nim) {
				await db
					.update(users)
					.set({ username: body.nim, updatedAt: new Date() })
					.where(eq(users.id, studentRec.studentUserId));
			}

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true, message: "NIM mahasiswa berhasil diperbarui" };
		},
		{
			body: t.Object({
				nim: t.Optional(t.String()),
				generateAuto: t.Optional(t.Boolean()),
			}),
		},
	)
	// POST trigger generate NIM otomatis setelah clearance registrasi awal (Segmen 5 & 12)
	.post("/:id/generate-nim", async ({ params, set, user }: any) => {
		if (!hasRole(user, "superadmin", "akademik", "finance")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = parseInt(params.id, 10);
		const validUserId = await getValidUserId(user);
		const result = await autoIssueStudentNim(id, validUserId ?? undefined);
		if (!result.success) {
			set.status = 400;
		}
		return result;
	})
	// PATCH student PA assignment (Hanya Akademik & Superadmin - Task L-2)
	.patch(
		"/:id/pa",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "akademik")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya Akademik dan Superadmin yang berhak menentukan Dosen PA",
				};
			}
			const id = parseInt(params.id, 10);
			await db
				.update(students)
				.set({ paId: body.paId ?? null, updatedAt: new Date() })
				.where(eq(students.id, id));

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true, message: "PA mahasiswa berhasil diperbarui" };
		},
		{
			body: t.Object({
				paId: t.Optional(t.Nullable(t.Number())),
			}),
		},
	)
	// GET clearance status untuk Gatekeeper Rilis NIM (Task M-1)
	.get("/:id/clearance-status", async (context: any) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const [pmb, fin, plan] = await Promise.all([
			db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, id),
				columns: { isAcc: true, status: true },
			}),
			db.query.financeData.findFirst({
				where: eq(financeData.studentId, id),
				columns: { registrasiStatus: true },
			}),
			db.query.pmbPaymentPlan.findFirst({
				where: eq(pmbPaymentPlan.studentId, id),
				columns: { statusDp: true },
			}),
		]);

		const pmbCleared = Boolean(pmb?.isAcc || pmb?.status === "ACC");
		const financeCleared = Boolean(
			fin?.registrasiStatus || (fin as any)?.registrationPaid || plan?.statusDp,
		);
		const canReleaseNim = financeCleared;

		return {
			success: true,
			data: {
				pmbCleared,
				financeCleared,
				canReleaseNim,
			},
		};
	})
	// GET student friend contacts (Task N-4, P-2)
	.get("/:id/friend-contacts", async (context: any) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const contacts = await db.query.studentFriendContacts.findMany({
			where: eq(studentFriendContacts.studentId, id),
			orderBy: [desc(studentFriendContacts.createdAt)],
		});
		return { success: true, data: contacts };
	})
	// POST add friend contact (Task N-2)
	.post(
		"/:id/friend-contacts",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "crm")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);
			const items = Array.isArray(body) ? body : [body];
			const recordsToInsert = items
				.filter((i: any) => i && i.name && i.phone)
				.map((i: any) => ({
					studentId: id,
					name: i.name,
					phone: i.phone,
					schoolOrRelation: i.schoolOrRelation || null,
					followUpStatus: i.followUpStatus || "Belum Dihubungi",
				}));

			if (recordsToInsert.length > 0) {
				await db.insert(studentFriendContacts).values(recordsToInsert);
			}
			return { success: true, message: "Kontak teman berhasil ditambahkan" };
		},
		{
			body: t.Any(),
		},
	)
	// PATCH update follow-up status per contact (Task P-3)
	.patch(
		"/:id/friend-contacts/:contactId",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "crm", "pmb")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const contactId = parseInt(params.contactId, 10);
			const updated = await db
				.update(studentFriendContacts)
				.set({ followUpStatus: body.followUpStatus })
				.where(
					and(
						eq(studentFriendContacts.id, contactId),
						eq(studentFriendContacts.studentId, parseInt(params.id, 10)),
					),
				)
				.returning({ id: studentFriendContacts.id });
			if (updated.length === 0) {
				set.status = 404;
				return { success: false, message: "Kontak teman tidak ditemukan" };
			}

			return { success: true, message: "Status follow-up berhasil diperbarui" };
		},
		{
			body: t.Object({
				followUpStatus: t.String(),
			}),
		},
	);
