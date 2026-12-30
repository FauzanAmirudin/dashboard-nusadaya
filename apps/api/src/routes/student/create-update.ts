import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	auditLogs,
	pmbData,
	studentHealth,
	studentParents,
	students,
} from "../../db/schema";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { academicYearFromCohort } from "../../lib/cohort";
import { normalizeEmergencyContacts } from "../../lib/emergency-contacts";
import { hasRole } from "../../lib/permissions";
import { checkWaitingStatusChange } from "../../lib/student-activation";
import { createStudentPipeline } from "./create-student";

// Pendidikan terakhir wajib jenjang SMA/MA/SMK/Paket C (kosong = tidak diisi).
const LastEducation = t.Union([
	t.Literal(""),
	t.Literal("SMA"),
	t.Literal("MA"),
	t.Literal("SMK"),
	t.Literal("Paket C"),
]); // sinkron dengan LAST_EDUCATION_OPTIONS (lib/extra-data.ts)

/** Tambah & ubah data mahasiswa. Digabung ke coreRoutes di core.ts. */
export const studentWriteRoutes = new Elysia()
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
				rumahJuang: t.Optional(t.Boolean()),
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
			if (body.email) {
				const existingEmail = await db.query.students.findFirst({
					where: eq(students.email, body.email),
				});
				if (existingEmail && existingEmail.id !== id) {
					set.status = 400;
					return { success: false, message: "Email sudah terdaftar" };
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

			// 2. Update student
			await db
				.update(students)
				.set({
					nim: body.nim || null,
					name: body.name,
					nickname: body.nickname,
					cohort: body.cohort,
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
					addressNo: body.addressNo,
					addressVillage: body.addressVillage,
					addressDistrict: body.addressDistrict,
					addressCity: body.addressCity,
					addressProvince: body.addressProvince,
					livingWith: body.livingWith,
					schoolOrigin: body.schoolOrigin,
					schoolAddress: body.schoolAddress,
					schoolMajor: body.schoolMajor,
					...(body.lastEducation !== undefined
						? { lastEducation: body.lastEducation || null }
						: {}),
					...(body.priorCollege !== undefined
						? { priorCollege: body.priorCollege || null }
						: {}),
					graduationYear: body.graduationYear,
					classType: body.classType,
					// Tahun ajaran mengikuti angkatan; tanpa angkatan di body, nilai lama dipertahankan
					...(body.cohort !== undefined && body.cohort !== null
						? { academicYear: academicYearFromCohort(Number(body.cohort)) }
						: {}),
					batch: body.batch,
					phone: body.phone,
					email: body.email,
					profilePhotoUrl: body.profilePhotoUrl,
					paId: body.paId,
					// Tanpa status di body, status lama dipertahankan (jangan mengaktifkan waiting list)
					...(body.studentStatus ? { studentStatus: body.studentStatus } : {}),
					destinationCountry: body.destinationCountry,
					period: body.period,
					...(body.emergencyContacts !== undefined ||
					body.emergencyContactName !== undefined ||
					body.emergencyContactPhone !== undefined ||
					body.emergencyContactRelation !== undefined
						? normalizeEmergencyContacts(body)
						: {}),
					...(body.rombel !== undefined ? { rombel: body.rombel } : {}),
					updatedAt: new Date(),
				})
				.where(eq(students.id, id));

			// 3. Update Student Health
			const healthData = {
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
				updatedAt: new Date(),
			};
			await db
				.insert(studentHealth)
				.values({
					studentId: id,
					...healthData,
				})
				.onConflictDoUpdate({
					target: studentHealth.studentId,
					set: healthData,
				});

			// 4. Update Student Parents (Ayah, Ibu, Wali)
			await db.delete(studentParents).where(eq(studentParents.studentId, id));

			if (body.parents && body.parents.length > 0) {
				const parentInserts = body.parents.map((p: any) => ({
					studentId: id,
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
					status: p.status,
					guardianRelation: p.guardianRelation,
				}));
				await db.insert(studentParents).values(parentInserts);
			}

			// 5. Update PMB Data
			await db
				.update(pmbData)
				.set({
					rekomendasi: body.rekomendasi,
					timVisit: body.timVisit,
					timSosialisasi: body.timSosialisasi,
					roReferral: body.roReferral,
					mitraSponsor: body.mitraSponsor,
					koordinator: body.koordinator,
					...(body.referralCategory !== undefined
						? { referralCategory: body.referralCategory }
						: {}),
					...(body.referralInstitutionName !== undefined
						? { referralInstitutionName: body.referralInstitutionName }
						: {}),
					...(body.referralContactName !== undefined
						? { referralContactName: body.referralContactName }
						: {}),
					...(body.referralContactPhone !== undefined
						? { referralContactPhone: body.referralContactPhone }
						: {}),
					...(body.recommendedBy !== undefined
						? { recommendedBy: body.recommendedBy }
						: {}),
					...(body.recommenderName !== undefined
						? { recommenderName: body.recommenderName }
						: {}),
					updatedAt: new Date(),
				})
				.where(eq(pmbData.studentId, id));

			// 6. Catat di auditLogs
			await db.insert(auditLogs).values({
				userId: user.id,
				action: "UPDATE_STUDENT",
				entity: "students",
				entityId: id,
				details: { nim: body.nim, name: body.name },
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
				nim: t.Optional(t.String()),
				name: t.String(),
				nickname: t.Optional(t.String()),
				gender: t.Optional(t.String()),
				birthPlace: t.Optional(t.String()),
				birthDate: t.Optional(t.String()),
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
							type: t.String(),
							name: t.Optional(t.String()),
							birthPlace: t.Optional(t.String()),
							birthDate: t.Optional(t.String()),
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
				rumahJuang: t.Optional(t.Boolean()),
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
			}),
		},
	);
