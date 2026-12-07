import { and, eq, inArray, not } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { OTP_CONFIG } from "../config/otp.config";
import { db } from "../db";
import { auditLogs, users } from "../db/schema";
import { getClientIp } from "../lib/client-ip";
import { sendPasswordChangedAlert } from "../lib/email";
import { normalizeEmail } from "../lib/normalize";
import {
	hashPassword,
	validatePasswordStrength,
} from "../lib/password.service";
import { hasRole } from "../lib/permissions";
import {
	getActiveSessionCounts,
	invalidateAllUserSessions,
	invalidateSession,
	listUserSessions,
} from "../lib/session";
import { buildUnauthorizedResponse } from "../middleware/auth";

export const usersRoutes = new Elysia({ prefix: "/manage-users" })
	.derive((context) => {
		const user = (context as any).user;
		const sessionStatus = (context as any).sessionStatus;
		return { user, sessionStatus };
	})
	.get("/", async ({ user, sessionStatus, set }: any) => {
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		let whereClause;
		const isSuperadmin = hasRole(user, "superadmin");
		if (!isSuperadmin && hasRole(user, "akademik")) {
			// Akademik can only see PA and Dosen
			whereClause = inArray(users.role, ["pa", "dosen"]);
		} else {
			// Superadmin can see everyone except mahasiswa
			whereClause = not(eq(users.role, "mahasiswa"));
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
				mustChangePassword: true,
				passwordChangedAt: true,
				createdAt: true,
			},
			orderBy: (users, { desc }) => [desc(users.createdAt)],
		});

		if (isSuperadmin && data.length > 0) {
			const counts = await getActiveSessionCounts(data.map((u) => u.id));
			return {
				success: true,
				data: data.map((u) => ({
					...u,
					activeSessionCount: counts[u.id] || 0,
				})),
			};
		}

		return { success: true, data };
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
				!isSuperadmin &&
				hasRole(user, "akademik") &&
				!["pa", "dosen"].includes(input.role)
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

			const strength = validatePasswordStrength(input.password, {
				username: input.username,
				email: normalizedEmail,
			});
			if (!strength.valid) {
				set.status = 400;
				return {
					success: false,
					code: "WEAK_PASSWORD",
					message: strength.message,
					errors: strength.errors,
				};
			}

			const passwordHash = await hashPassword(input.password);
			const now = new Date();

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
					mustChangePassword: Boolean(input.mustChangePassword),
					passwordChangedAt: now,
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
				mustChangePassword: t.Optional(t.Boolean()),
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

			if (
				!isSuperadmin &&
				hasRole(user, "akademik") &&
				!["pa", "dosen"].includes(targetUser.role)
			) {
				set.status = 403;
				return {
					success: false,
					message: "Akademik hanya dapat mengubah data role PA atau Dosen",
				};
			}

			const input = body as any;

			if (
				!isSuperadmin &&
				hasRole(user, "akademik") &&
				input.role &&
				!["pa", "dosen"].includes(input.role)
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
				const strength = validatePasswordStrength(input.password, {
					username: updateData.username,
					email: newEmail,
				});
				if (!strength.valid) {
					set.status = 400;
					return {
						success: false,
						code: "WEAK_PASSWORD",
						message: strength.message,
						errors: strength.errors,
					};
				}
				updateData.passwordHash = await hashPassword(input.password);
				updateData.passwordChangedAt = new Date();
			}
			if (input.mustChangePassword !== undefined) {
				updateData.mustChangePassword = Boolean(input.mustChangePassword);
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
				mustChangePassword: t.Optional(t.Boolean()),
			}),
		},
	)
	.post(
		"/:id/reset-password",
		async ({ params, body, user, sessionStatus, set, request }: any) => {
			if (!user) {
				set.status = 401;
				return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
			}
			if (!hasRole(user, "superadmin")) {
				set.status = 403;
				return {
					success: false,
					message: "Hanya Superadmin yang dapat mereset kata sandi akun staf.",
				};
			}

			const id = Number(params.id);
			const targetUser = await db.query.users.findFirst({
				where: eq(users.id, id),
			});
			if (!targetUser) {
				set.status = 404;
				return { success: false, message: "User not found" };
			}

			const strength = validatePasswordStrength(body.newPassword, {
				username: targetUser.username,
				email: targetUser.email,
			});
			if (!strength.valid) {
				set.status = 400;
				return {
					success: false,
					code: "WEAK_PASSWORD",
					message: strength.message,
					errors: strength.errors,
				};
			}

			const now = new Date();
			const passwordHash = await hashPassword(body.newPassword);
			const forceChange = body.mustChangePassword ?? true;

			await db
				.update(users)
				.set({
					passwordHash,
					mustChangePassword: forceChange,
					passwordChangedAt: now,
					updatedAt: now,
				})
				.where(eq(users.id, id));

			const revokedCount = await invalidateAllUserSessions(
				id,
				"admin_credential_updated",
			);

			if (targetUser.email) {
				sendPasswordChangedAlert({
					to: targetUser.email,
					name: targetUser.fullName,
					method: "admin_reset",
					requestIp: getClientIp(request),
					userAgent: request.headers.get("user-agent") || undefined,
				}).catch(() => {});
			}

			try {
				await db.insert(auditLogs).values({
					userId: user.id,
					action: "user.password_reset_by_admin",
					entity: "users",
					entityId: id,
					details: {
						targetUsername: targetUser.username,
						mustChangePassword: forceChange,
						revokedSessionsCount: revokedCount,
						timestamp: now.toISOString(),
					},
				});
			} catch (auditErr) {
				console.error("[Users] Reset password audit error:", auditErr);
			}

			return {
				success: true,
				revokedCount,
				message: `Kata sandi ${targetUser.fullName} berhasil direset dan ${revokedCount} sesi aktif diputuskan.`,
			};
		},
		{
			body: t.Object({
				newPassword: t.String(),
				mustChangePassword: t.Optional(t.Boolean()),
			}),
		},
	)
	.get("/:id/sessions", async ({ params, user, sessionStatus, set }: any) => {
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
		if (!hasRole(user, "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message: "Hanya Superadmin yang dapat memantau sesi staf.",
			};
		}
		const id = Number(params.id);
		const targetUser = await db.query.users.findFirst({
			where: eq(users.id, id),
			columns: { id: true, username: true, fullName: true, role: true },
		});
		if (!targetUser) {
			set.status = 404;
			return { success: false, message: "User not found" };
		}
		const sessions = await listUserSessions(id);
		return { success: true, user: targetUser, data: sessions };
	})
	.delete(
		"/:id/sessions",
		async ({ params, user, sessionStatus, set }: any) => {
			if (!user) {
				set.status = 401;
				return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
			}
			if (!hasRole(user, "superadmin")) {
				set.status = 403;
				return {
					success: false,
					message: "Hanya Superadmin yang dapat memutus sesi staf.",
				};
			}
			const id = Number(params.id);
			const targetUser = await db.query.users.findFirst({
				where: eq(users.id, id),
				columns: { id: true, username: true, fullName: true },
			});
			if (!targetUser) {
				set.status = 404;
				return { success: false, message: "User not found" };
			}

			const revokedCount = await invalidateAllUserSessions(
				id,
				"admin_force_logout",
			);

			try {
				await db.insert(auditLogs).values({
					userId: user.id,
					action: "auth.force_logout_by_admin",
					entity: "users",
					entityId: id,
					details: {
						targetUsername: targetUser.username,
						revokedCount,
						timestamp: new Date().toISOString(),
					},
				});
			} catch (auditErr) {
				console.error("[Users] Force logout audit error:", auditErr);
			}

			return {
				success: true,
				revokedCount,
				message:
					revokedCount > 0
						? `${revokedCount} sesi aktif ${targetUser.fullName} berhasil diputuskan.`
						: "Pengguna tidak memiliki sesi aktif.",
			};
		},
	)
	.delete(
		"/:id/sessions/:sessionId",
		async ({ params, user, sessionStatus, set }: any) => {
			if (!user) {
				set.status = 401;
				return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
			}
			if (!hasRole(user, "superadmin")) {
				set.status = 403;
				return {
					success: false,
					message: "Hanya Superadmin yang dapat memutus sesi staf.",
				};
			}
			const id = Number(params.id);
			const targetSessionId = String(params.sessionId || "").trim();
			const targetSessions = await listUserSessions(id);
			const found = targetSessions.find((s) => s.sessionId === targetSessionId);
			if (!found) {
				set.status = 404;
				return { success: false, message: "Sesi aktif tidak ditemukan." };
			}

			await invalidateSession(targetSessionId, id, "admin_force_logout");

			try {
				await db.insert(auditLogs).values({
					userId: user.id,
					action: "auth.force_logout_by_admin",
					entity: "users",
					entityId: id,
					details: {
						revokedSessionId: targetSessionId,
						targetUsername: found.username,
						revokedIp: found.ip,
						revokedDevice: found.deviceLabel,
						timestamp: new Date().toISOString(),
					},
				});
			} catch (auditErr) {
				console.error("[Users] Force logout audit error:", auditErr);
			}

			return {
				success: true,
				message: "Sesi perangkat staf berhasil diputuskan.",
			};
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

		if (
			!isSuperadmin &&
			hasRole(user, "akademik") &&
			!["pa", "dosen"].includes(targetUser.role)
		) {
			set.status = 403;
			return {
				success: false,
				message: "Akademik hanya dapat menghapus role PA atau Dosen",
			};
		}

		await invalidateAllUserSessions(id, "user_deleted");
		await db.delete(users).where(eq(users.id, id));
		return { success: true };
	});
