import { eq, or } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	auditLogs,
	pmbData,
	studentHealth,
	studentParents,
	students,
	users,
} from "../../db/schema";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { academicYearFromCohort } from "../../lib/cohort";
import { normalizeEmergencyContacts } from "../../lib/emergency-contacts";
import { hasRole } from "../../lib/permissions";
import { checkWaitingStatusChange } from "../../lib/student-activation";
import {
	createStudentPipeline,
	isTrue,
	mergeParents,
	PRE_MCU_FLAGS,
} from "./create-student";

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
				rumahJuang: t.Optional(t.Boolean()),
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
	);
