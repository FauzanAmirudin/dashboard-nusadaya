import { and, eq, inArray } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { OTP_CONFIG } from "../config/otp.config";
import { db } from "../db";
import { auditLogs, students, users } from "../db/schema";
import { normalizeEmail } from "../lib/normalize";
import { hasRole } from "../lib/permissions";
import { invalidateAllUserSessions } from "../lib/session";

/** Peran staf yang boleh dikelola akademik (selain superadmin). */
const AKADEMIK_STAFF_ROLES = ["pa", "dosen"];
/**
 * Akun mahasiswa dibuat lewat alur PMB dan tersambung ke data mahasiswa,
 * jadi di sini hanya boleh dilihat & diubah (username, email, WA, password).
 * Nama, peran, tambah, dan hapus ditolak.
 */
const STUDENT_ROLE = "mahasiswa";

export const usersRoutes = new Elysia({ prefix: "/manage-users" })
	.derive((context) => {
		const user = (context as any).user;
		return { user };
	})
	.get("/", async ({ user, set }: any) => {
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}
		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		let whereClause;
		const isSuperadmin = hasRole(user, "superadmin");
		if (!isSuperadmin && hasRole(user, "akademik")) {
			// Akademik melihat PA, Dosen, dan Mahasiswa
			whereClause = inArray(users.role, ["pa", "dosen", "mahasiswa"]);
		}

		const data = await db.query.users.findMany({
			where: whereClause,
			columns: {
				id: true,
				username: true,
				fullName: true,
				role: true,
				roles: true,
				email: true,
				phone: true,
				profilePhotoUrl: true,
				createdAt: true,
			},
			orderBy: (users, { desc }) => [desc(users.createdAt)],
		});

		// NIM untuk akun mahasiswa (dari tabel students)
		// shortcut: semua akun dimuat sekaligus tanpa paginasi, upgrade bila mahasiswa > ±500
		const studentUserIds = data
			.filter((u) => u.role === STUDENT_ROLE)
			.map((u) => u.id);
		const nimRows =
			studentUserIds.length > 0
				? await db
						.select({ userId: students.studentUserId, nim: students.nim })
						.from(students)
						.where(inArray(students.studentUserId, studentUserIds))
				: [];
		const nimByUser = new Map(nimRows.map((r) => [r.userId, r.nim]));

		return {
			success: true,
			data: data.map((u) =>
				u.role === STUDENT_ROLE
					? { ...u, nim: nimByUser.get(u.id) ?? null }
					: u,
			),
		};
	})
	.post(
		"/",
		async ({ body, set, user }: any) => {
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const input = body as any;
			const isSuperadmin = hasRole(user, "superadmin");

			if (
				input.role === STUDENT_ROLE ||
				(Array.isArray(input.roles) && input.roles.includes(STUDENT_ROLE))
			) {
				set.status = 403;
				return {
					success: false,
					message: "Akun mahasiswa dibuat otomatis lewat pendaftaran PMB.",
				};
			}

			if (
				!isSuperadmin &&
				hasRole(user, "akademik") &&
				!AKADEMIK_STAFF_ROLES.includes(input.role)
			) {
				set.status = 403;
				return {
					success: false,
					message: "Akademik hanya dapat menambahkan role PA atau Dosen",
				};
			}

			const existingUser = await db.query.users.findFirst({
				where: eq(users.username, input.username),
			});
			if (existingUser) {
				set.status = 400;
				return { success: false, message: "Username sudah terdaftar" };
			}

			const userRoles =
				input.roles && Array.isArray(input.roles) && input.roles.length > 0
					? input.roles
					: [input.role];
			const primaryRole = input.role || userRoles[0];

			const normalizedEmail = normalizeEmail(input.email);
			const isStaff = OTP_CONFIG.ENFORCED_ROLES.includes(primaryRole);
			if (isStaff && !normalizedEmail) {
				set.status = 400;
				return {
					success: false,
					message: `Akun dengan role ${primaryRole.toUpperCase()} wajib memiliki alamat email untuk verifikasi login OTP.`,
				};
			}

			if (normalizedEmail) {
				const existingEmailUser = await db.query.users.findFirst({
					where: eq(users.email, normalizedEmail),
				});
				if (existingEmailUser) {
					set.status = 400;
					return {
						success: false,
						message: "Alamat email ini sudah terdaftar untuk akun lain.",
					};
				}
			}

			const passwordHash = await Bun.password.hash(input.password);

			const [newUser] = await db
				.insert(users)
				.values({
					username: input.username,
					passwordHash,
					fullName: input.fullName,
					role: primaryRole,
					roles: userRoles,
					email: normalizedEmail,
					phone: input.phone || null,
					profilePhotoUrl: input.profilePhotoUrl || null,
				})
				.returning({
					id: users.id,
					username: users.username,
					fullName: users.fullName,
					role: users.role,
					roles: users.roles,
				});

			return { success: true, data: newUser };
		},
		{
			body: t.Object({
				username: t.String(),
				password: t.String(),
				fullName: t.String(),
				role: t.String(),
				roles: t.Optional(t.Array(t.String())),
				email: t.Optional(t.String()),
				phone: t.Optional(t.String()),
				profilePhotoUrl: t.Optional(t.String()),
			}),
		},
	)
	.patch(
		"/:id",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const isSuperadmin = hasRole(user, "superadmin");
			const id = Number(params.id);
			const targetUser = await db.query.users.findFirst({
				where: eq(users.id, id),
			});

			if (!targetUser) {
				set.status = 404;
				return { success: false, message: "User not found" };
			}

			const isStudentAccount = targetUser.role === STUDENT_ROLE;

			if (
				!isSuperadmin &&
				hasRole(user, "akademik") &&
				!isStudentAccount &&
				!AKADEMIK_STAFF_ROLES.includes(targetUser.role)
			) {
				set.status = 403;
				return {
					success: false,
					message:
						"Akademik hanya dapat mengubah akun PA, Dosen, atau Mahasiswa",
				};
			}

			const input = body as any;

			if (isStudentAccount) {
				const roleChanged =
					(input.role !== undefined && input.role !== STUDENT_ROLE) ||
					(Array.isArray(input.roles) &&
						input.roles.some((r: string) => r !== STUDENT_ROLE));
				if (roleChanged) {
					set.status = 403;
					return {
						success: false,
						message: "Peran akun mahasiswa tidak dapat diubah.",
					};
				}
				if (
					input.fullName !== undefined &&
					input.fullName !== targetUser.fullName
				) {
					set.status = 400;
					return {
						success: false,
						message:
							"Nama mahasiswa mengikuti data akademik dan tidak dapat diubah di sini.",
					};
				}
			} else if (
				!isSuperadmin &&
				hasRole(user, "akademik") &&
				input.role &&
				!AKADEMIK_STAFF_ROLES.includes(input.role)
			) {
				set.status = 403;
				return {
					success: false,
					message: "Akademik tidak dapat mengubah role di luar PA atau Dosen",
				};
			}

			if (input.username && input.username !== targetUser.username) {
				const existingUser = await db.query.users.findFirst({
					where: eq(users.username, input.username),
				});
				if (existingUser) {
					set.status = 400;
					return { success: false, message: "Username sudah terdaftar" };
				}
			}

			let userRoles = targetUser.roles;
			if (input.roles !== undefined) {
				userRoles = Array.isArray(input.roles)
					? input.roles
					: [input.role || targetUser.role];
			}
			const primaryRole =
				input.role !== undefined
					? input.role
					: userRoles && userRoles.length > 0
						? userRoles[0]
						: targetUser.role;

			const newEmail =
				input.email !== undefined
					? normalizeEmail(input.email)
					: targetUser.email;
			const isStaff = OTP_CONFIG.ENFORCED_ROLES.includes(primaryRole);
			if (isStaff && !newEmail) {
				set.status = 400;
				return {
					success: false,
					message: `Akun staf dengan role ${primaryRole.toUpperCase()} wajib memiliki alamat email untuk verifikasi login OTP.`,
				};
			}

			if (newEmail && newEmail !== targetUser.email) {
				const existingEmailUser = await db.query.users.findFirst({
					where: eq(users.email, newEmail),
				});
				if (existingEmailUser && existingEmailUser.id !== targetUser.id) {
					set.status = 400;
					return {
						success: false,
						message: "Alamat email ini sudah digunakan oleh akun lain.",
					};
				}
			}

			const updateData: any = {
				fullName:
					input.fullName !== undefined ? input.fullName : targetUser.fullName,
				username:
					input.username !== undefined ? input.username : targetUser.username,
				role: primaryRole,
				roles: userRoles,
				email: newEmail,
				phone: input.phone !== undefined ? input.phone : targetUser.phone,
				profilePhotoUrl:
					input.profilePhotoUrl !== undefined
						? input.profilePhotoUrl
						: targetUser.profilePhotoUrl,
				updatedAt: new Date(),
			};

			const emailChanged = newEmail !== targetUser.email;
			const passwordChanged = !!input.password;

			if (input.password) {
				updateData.passwordHash = await Bun.password.hash(input.password);
			}

			const [updatedUser] = await db
				.update(users)
				.set(updateData)
				.where(eq(users.id, id))
				.returning({
					id: users.id,
					username: users.username,
					fullName: users.fullName,
					role: users.role,
					roles: users.roles,
				});

			// Cabut seluruh sesi aktif akun jika kredensial / email diubah oleh admin (T7.5)
			if (emailChanged || passwordChanged) {
				await invalidateAllUserSessions(id, "admin_credential_updated");
			}

			try {
				await db.insert(auditLogs).values({
					userId: user.id,
					action: "user.updated_by_admin",
					entity: "users",
					entityId: id,
					details: {
						targetUsername: targetUser.username,
						emailChanged,
						passwordChanged,
						timestamp: new Date().toISOString(),
					},
				});
			} catch (auditErr) {
				console.error("[Users] Audit log error:", auditErr);
			}

			return { success: true, data: updatedUser };
		},
		{
			body: t.Object({
				username: t.Optional(t.String()),
				password: t.Optional(t.String()),
				fullName: t.Optional(t.String()),
				role: t.Optional(t.String()),
				roles: t.Optional(t.Array(t.String())),
				email: t.Optional(t.String()),
				phone: t.Optional(t.String()),
				profilePhotoUrl: t.Optional(t.String()),
			}),
		},
	)
	.delete("/:id", async ({ params, set, user }: any) => {
		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const isSuperadmin = hasRole(user, "superadmin");
		const id = Number(params.id);
		const targetUser = await db.query.users.findFirst({
			where: eq(users.id, id),
		});

		if (!targetUser) {
			set.status = 404;
			return { success: false, message: "User not found" };
		}

		if (targetUser.role === STUDENT_ROLE) {
			set.status = 403;
			return {
				success: false,
				message:
					"Akun mahasiswa tidak dapat dihapus karena tersambung ke data mahasiswa.",
			};
		}

		if (
			!isSuperadmin &&
			hasRole(user, "akademik") &&
			!AKADEMIK_STAFF_ROLES.includes(targetUser.role)
		) {
			set.status = 403;
			return {
				success: false,
				message: "Akademik hanya dapat menghapus role PA atau Dosen",
			};
		}

		await db.delete(users).where(eq(users.id, id));
		return { success: true };
	});
