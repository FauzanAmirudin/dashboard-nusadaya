import { cookie } from "@elysiajs/cookie";
import { jwt as elysiaJwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { OTP_CONFIG } from "../../../config/otp.config";
import { db } from "../../../db";
import { auditLogs, users } from "../../../db/schema";
import { getClientIp } from "../../../lib/client-ip";
import {
	sendEmailChangeAlert,
	sendPasswordChangedAlert,
} from "../../../lib/email";
import { normalizeEmail } from "../../../lib/normalize";
import {
	hashPassword,
	validatePasswordStrength,
	verifyPassword,
} from "../../../lib/password.service";
import {
	invalidateAllUserSessions,
	invalidateSession,
	listUserSessions,
	SESSION_CONFIG,
	validateAndTouchSession,
} from "../../../lib/session";
import {
	buildUnauthorizedResponse,
	JWT_SECRET,
} from "../../../middleware/auth";
import {
	issueFileAccessToken,
	processLogin,
	processResendOtp,
	processVerifyOtp,
} from "../service/auth.service";
import {
	PasswordResetError,
	requestPasswordReset,
	resetPasswordWithToken,
} from "../service/password-reset.service";

export const authRoutes = new Elysia({ prefix: "/auth" })
	.use(cookie())
	.use(elysiaJwt({ name: "jwt", secret: JWT_SECRET, exp: "7d" }))

	// 1. POST /login
	.post(
		"/login",
		async ({ body, jwt, cookie: { auth }, request, set }) => {
			return processLogin({
				body,
				request,
				jwt,
				cookieAuth: auth,
				set,
			});
		},
		{
			body: t.Object({
				email: t.Optional(t.String()),
				username: t.Optional(t.String()),
				password: t.String({ minLength: 1 }),
			}),
		},
	)

	// 2. POST /verify-otp
	.post(
		"/verify-otp",
		async ({ body, jwt, cookie: { auth }, request, set }) => {
			return processVerifyOtp({
				body,
				request,
				jwt,
				cookieAuth: auth,
				set,
			});
		},
		{
			body: t.Object({
				tempToken: t.String({ minLength: 10 }),
				otp: t.String({ minLength: 6, maxLength: 6 }),
			}),
		},
	)

	// 3. POST /resend-otp
	.post(
		"/resend-otp",
		async ({ body, request, set }) => {
			return processResendOtp({
				body,
				request,
				set,
			});
		},
		{
			body: t.Object({
				tempToken: t.String({ minLength: 10 }),
			}),
		},
	)

	// 3b. POST /forgot-password — kirim tautan reset ke email (respons selalu sama)
	.post(
		"/forgot-password",
		async ({ body, request, set }) => {
			try {
				const result = await requestPasswordReset({
					identifier: body.identifier,
					ip: getClientIp(request),
					userAgent: request.headers.get("user-agent") || undefined,
				});
				return { success: true, message: result.message };
			} catch (err) {
				if (err instanceof PasswordResetError) {
					set.status = err.status;
					return { success: false, message: err.message };
				}
				throw err;
			}
		},
		{
			body: t.Object({
				identifier: t.String({ minLength: 1, maxLength: 254 }),
			}),
		},
	)

	// 3c. POST /reset-password — pakai token dari email untuk kata sandi baru
	.post(
		"/reset-password",
		async ({ body, request, set }) => {
			try {
				const result = await resetPasswordWithToken({
					token: body.token,
					newPassword: body.newPassword,
					ip: getClientIp(request),
				});
				return { success: true, message: result.message };
			} catch (err) {
				if (err instanceof PasswordResetError) {
					set.status = err.status;
					return { success: false, message: err.message };
				}
				throw err;
			}
		},
		{
			body: t.Object({
				token: t.String({ minLength: 64, maxLength: 64 }),
				newPassword: t.String({ minLength: 1, maxLength: 200 }),
			}),
		},
	)

	// 4. POST /logout
	.post("/logout", async (context: any) => {
		const {
			cookie: { auth },
			user,
			sessionId,
		} = context;
		const activeSessionId = sessionId || user?.sessionId;
		if (activeSessionId) {
			await invalidateSession(activeSessionId, user?.id, "user_logout");
		}
		auth.remove();
		return { success: true, message: "Berhasil logout." };
	})

	// 5. POST /touch (Perpanjang sesi aktif)
	.post("/touch", async (context: any) => {
		const { user, sessionId, sessionStatus, set } = context;
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}

		const activeSessionId = sessionId || user.sessionId;
		if (activeSessionId) {
			const check = await validateAndTouchSession(activeSessionId);
			if (!check.valid) {
				set.status = 401;
				return buildUnauthorizedResponse(check.reason, "Sesi tidak valid.");
			}
			return {
				success: true,
				remainingSeconds: check.remainingSeconds,
				message: "Sesi berhasil diperbarui.",
			};
		}

		return { success: true, message: "Sesi aktif." };
	})

	// 6. GET /me (Current User Info)
	.get("/me", async (context: any) => {
		const { user, set } = context;
		if (!user) {
			set.status = 401;
			return { error: "Unauthorized" };
		}
		const dbUser = await db.query.users.findFirst({
			where: eq(users.id, user.id),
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
			},
		});
		if (dbUser) {
			const userRoles =
				dbUser.roles && Array.isArray(dbUser.roles) && dbUser.roles.length > 0
					? dbUser.roles
					: [dbUser.role];
			return { user: { ...dbUser, roles: userRoles } };
		}
		return { user };
	})

	// 7. GET /profile
	.get("/profile", async (context: any) => {
		const { user, set } = context;
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}
		const dbUser = await db.query.users.findFirst({
			where: eq(users.id, user.id),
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
				updatedAt: true,
			},
		});
		if (!dbUser) {
			set.status = 404;
			return { success: false, message: "User not found" };
		}
		const userRoles =
			dbUser.roles && Array.isArray(dbUser.roles) && dbUser.roles.length > 0
				? dbUser.roles
				: [dbUser.role];
		return { success: true, data: { ...dbUser, roles: userRoles } };
	})

	// 8. PUT /profile (Dengan proteksi perubahan email)
	.put(
		"/profile",
		async (context: any) => {
			const { user, body, set } = context;
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const currentUser = await db.query.users.findFirst({
				where: eq(users.id, user.id),
			});
			if (!currentUser) {
				set.status = 404;
				return { success: false, message: "User not found" };
			}

			const input = body as {
				fullName?: string;
				username?: string;
				email?: string;
				phone?: string;
				profilePhotoUrl?: string;
				currentPassword?: string;
			};

			// Username uniqueness check
			if (input.username && input.username !== currentUser.username) {
				const existing = await db.query.users.findFirst({
					where: eq(users.username, input.username.trim().toLowerCase()),
				});
				if (existing) {
					set.status = 400;
					return {
						success: false,
						message: "Username sudah digunakan oleh akun lain.",
					};
				}
			}

			// Proteksi Perubahan Email (T7.2, T7.3, T7.5)
			let newEmail = currentUser.email;
			let emailChanged = false;
			if (input.email !== undefined) {
				newEmail = normalizeEmail(input.email);
				emailChanged = newEmail !== currentUser.email;

				if (emailChanged) {
					// 1. Staf dilarang mengosongkan email
					const isStaff = OTP_CONFIG.ENFORCED_ROLES.includes(currentUser.role);
					if (isStaff && !newEmail) {
						set.status = 400;
						return {
							success: false,
							message: `Akun staf dengan role ${currentUser.role.toUpperCase()} wajib memiliki alamat email untuk verifikasi login OTP.`,
						};
					}

					// 2. Wajib verifikasi password saat ini
					if (!input.currentPassword) {
						set.status = 400;
						return {
							success: false,
							message:
								"Kata sandi saat ini wajib diisi untuk mengubah alamat email akun.",
						};
					}

					const isPasswordValid = await verifyPassword(
						input.currentPassword,
						currentUser.passwordHash,
					);
					if (!isPasswordValid) {
						set.status = 400;
						return {
							success: false,
							message: "Kata sandi saat ini salah.",
						};
					}

					// 3. Email uniqueness check
					if (newEmail) {
						const existingUser = await db.query.users.findFirst({
							where: eq(users.email, newEmail),
						});
						if (existingUser && existingUser.id !== currentUser.id) {
							set.status = 400;
							return {
								success: false,
								message: "Alamat email ini sudah digunakan oleh akun lain.",
							};
						}
					}
				}
			}

			const updatePayload: Record<string, any> = {
				updatedAt: new Date(),
			};
			if (input.fullName !== undefined)
				updatePayload.fullName = input.fullName.trim();
			if (input.username !== undefined)
				updatePayload.username = input.username.trim().toLowerCase();
			if (input.email !== undefined) updatePayload.email = newEmail;
			if (input.phone !== undefined)
				updatePayload.phone = input.phone ? input.phone.trim() : null;
			if (input.profilePhotoUrl !== undefined)
				updatePayload.profilePhotoUrl = input.profilePhotoUrl || null;

			const [updated] = await db
				.update(users)
				.set(updatePayload)
				.where(eq(users.id, user.id))
				.returning({
					id: users.id,
					username: users.username,
					fullName: users.fullName,
					role: users.role,
					roles: users.roles,
					email: users.email,
					phone: users.phone,
					profilePhotoUrl: users.profilePhotoUrl,
					updatedAt: users.updatedAt,
				});

			// Jika email diubah, cabut seluruh sesi lain & kirim alert ke email lama (T7.3, T7.5)
			if (emailChanged) {
				const activeSessionId = context.sessionId || user.sessionId;
				await invalidateAllUserSessions(
					user.id,
					"email_changed",
					activeSessionId,
				);
				if (currentUser.email && newEmail) {
					sendEmailChangeAlert({
						to: currentUser.email,
						name: currentUser.fullName,
						newEmail,
						requestIp: getClientIp(context.request),
						userAgent: context.request.headers.get("user-agent") || undefined,
					}).catch((err) =>
						console.error("[Profile] Failed to send email change alert:", err),
					);
				}

				try {
					await db.insert(auditLogs).values({
						userId: user.id,
						action: "auth.email_changed",
						entity: "users",
						entityId: user.id,
						details: {
							oldEmail: currentUser.email,
							newEmail,
							timestamp: new Date().toISOString(),
						},
					});
				} catch (auditErr) {
					console.error("[Profile] Audit error:", auditErr);
				}
			}

			const userRoles =
				updated.roles &&
				Array.isArray(updated.roles) &&
				updated.roles.length > 0
					? updated.roles
					: [updated.role];

			return {
				success: true,
				message: "Profil berhasil diperbarui.",
				data: { ...updated, roles: userRoles },
			};
		},
		{
			body: t.Object({
				fullName: t.Optional(t.String()),
				username: t.Optional(t.String()),
				email: t.Optional(t.String()),
				phone: t.Optional(t.String()),
				profilePhotoUrl: t.Optional(t.String()),
				currentPassword: t.Optional(t.String()),
			}),
		},
	)

	// 9. POST /change-password
	.post(
		"/change-password",
		async (context: any) => {
			const { user, body, set, request } = context;
			if (!user) {
				set.status = 401;
				return buildUnauthorizedResponse(context.sessionStatus, "Unauthorized");
			}

			const { currentPassword, newPassword, confirmNewPassword } = body;
			if (!currentPassword || !newPassword) {
				set.status = 400;
				return {
					success: false,
					message: "Password saat ini dan password baru wajib diisi.",
				};
			}

			if (
				confirmNewPassword !== undefined &&
				newPassword !== confirmNewPassword
			) {
				set.status = 400;
				return {
					success: false,
					code: "PASSWORD_MISMATCH",
					message: "Konfirmasi password baru tidak cocok.",
				};
			}

			const dbUser = await db.query.users.findFirst({
				where: eq(users.id, user.id),
			});
			if (!dbUser) {
				set.status = 404;
				return { success: false, message: "User not found" };
			}

			const isMatch = await verifyPassword(
				currentPassword,
				dbUser.passwordHash,
			);
			if (!isMatch) {
				set.status = 400;
				return { success: false, message: "Password saat ini salah." };
			}

			if (newPassword === currentPassword) {
				set.status = 400;
				return {
					success: false,
					code: "PASSWORD_REUSE_FORBIDDEN",
					message:
						"Kata sandi baru tidak boleh sama dengan kata sandi saat ini.",
				};
			}

			const strength = validatePasswordStrength(newPassword, {
				username: dbUser.username,
				email: dbUser.email,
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

			const newHash = await hashPassword(newPassword);
			const now = new Date();
			await db
				.update(users)
				.set({
					passwordHash: newHash,
					mustChangePassword: false,
					passwordChangedAt: now,
					updatedAt: now,
				})
				.where(eq(users.id, user.id));

			// Cabut semua sesi lain demi keamanan sambil mempertahankan sesi aktif saat ini (T7.5)
			const activeSessionId = context.sessionId || user.sessionId;
			const revokedOthersCount = await invalidateAllUserSessions(
				user.id,
				"password_changed",
				activeSessionId,
			);

			if (dbUser.email) {
				sendPasswordChangedAlert({
					to: dbUser.email,
					name: dbUser.fullName,
					method: "change_password",
					requestIp: getClientIp(request),
					userAgent: request.headers.get("user-agent") || undefined,
				}).catch(() => {});
			}

			try {
				await db.insert(auditLogs).values({
					userId: user.id,
					action: "auth.password_changed",
					entity: "auth",
					entityId: user.id,
					details: {
						revokedOthersCount,
						timestamp: now.toISOString(),
					},
				});
			} catch (auditErr) {
				console.error("[Auth] Audit error:", auditErr);
			}

			return {
				success: true,
				revokedOthersCount,
				passwordChangedAt: now.toISOString(),
				message: "Password berhasil diubah. Seluruh sesi lain telah dicabut.",
			};
		},
		{
			body: t.Object({
				currentPassword: t.String(),
				newPassword: t.String({ minLength: 8 }),
				confirmNewPassword: t.Optional(t.String()),
			}),
		},
	)

	// 10. GET /session-status
	.get("/session-status", async (context: any) => {
		const { user, sessionId, sessionStatus } = context;
		if (!user) {
			const unauth = buildUnauthorizedResponse(sessionStatus, "Unauthorized");
			return {
				valid: false,
				status: sessionStatus || "unauthenticated",
				code: unauth.code,
				idleTimeoutSeconds: SESSION_CONFIG.IDLE_TIMEOUT_SECONDS,
			};
		}

		let sessionCheck: any = { valid: true };
		const activeSessionId = sessionId || user.sessionId;
		if (activeSessionId) {
			sessionCheck = await validateAndTouchSession(activeSessionId);
		}

		return {
			valid: sessionCheck.valid,
			status: sessionCheck.valid ? "active" : sessionCheck.reason || "invalid",
			code: sessionCheck.valid
				? "ACTIVE"
				: buildUnauthorizedResponse(sessionCheck.reason).code,
			currentSessionId: activeSessionId || null,
			user: {
				id: user.id,
				username: user.username,
				role: user.role,
				roles: user.roles,
			},
			remainingSeconds: sessionCheck.remainingSeconds,
			idleTimeoutSeconds: SESSION_CONFIG.IDLE_TIMEOUT_SECONDS,
		};
	})

	// 11. GET /file-token — terbitkan token jangka pendek khusus baca/pratinjau berkas
	.get("/file-token", async (context: any) => {
		const { user, sessionId, sessionStatus, jwt, set } = context;
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
		const activeSessionId = sessionId || user.sessionId;
		const fileToken = await issueFileAccessToken({
			user,
			sessionId: activeSessionId,
			jwt,
		});
		return {
			success: true,
			fileToken,
			expiresInSeconds: 3600,
		};
	})

	// 12. GET /sessions — daftar semua perangkat/sesi aktif milik pengguna saat ini
	.get("/sessions", async (context: any) => {
		const { user, sessionId, sessionStatus, set } = context;
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
		const activeSessionId = sessionId || user.sessionId;
		const sessions = await listUserSessions(user.id, activeSessionId);
		return {
			success: true,
			data: sessions,
			currentSessionId: activeSessionId || null,
		};
	})

	// 13. DELETE /sessions/:sessionId — cabut satu sesi perangkat milik sendiri
	.delete("/sessions/:sessionId", async (context: any) => {
		const { user, params, sessionId, sessionStatus, set, request } = context;
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
		const targetSessionId = String(params.sessionId || "").trim();
		const activeSessionId = sessionId || user.sessionId;
		if (!targetSessionId) {
			set.status = 400;
			return { success: false, message: "Session ID tidak valid." };
		}

		const ownSessions = await listUserSessions(user.id, activeSessionId);
		const targetSession = ownSessions.find(
			(s) => s.sessionId === targetSessionId,
		);
		if (!targetSession) {
			set.status = 404;
			return {
				success: false,
				message: "Sesi tidak ditemukan atau sudah berakhir.",
			};
		}

		await invalidateSession(targetSessionId, user.id, "revoked");

		try {
			await db.insert(auditLogs).values({
				userId: user.id,
				action: "auth.session_revoked",
				entity: "auth",
				entityId: user.id,
				details: {
					revokedSessionId: targetSessionId,
					revokedIp: targetSession.ip,
					revokedDevice: targetSession.deviceLabel,
					requestedByIp: getClientIp(request),
					timestamp: new Date().toISOString(),
				},
			});
		} catch (auditErr) {
			console.error("[Auth] Session revoke audit error:", auditErr);
		}

		return {
			success: true,
			revokedCurrent: targetSessionId === activeSessionId,
			message: "Sesi perangkat berhasil diputuskan.",
		};
	})

	// 14. POST /sessions/revoke-others — putus semua sesi di perangkat lain kecuali sesi ini
	.post("/sessions/revoke-others", async (context: any) => {
		const { user, sessionId, sessionStatus, set, request } = context;
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
		const activeSessionId = sessionId || user.sessionId;
		const revokedCount = await invalidateAllUserSessions(
			user.id,
			"revoked",
			activeSessionId,
		);

		try {
			await db.insert(auditLogs).values({
				userId: user.id,
				action: "auth.sessions_revoked_others",
				entity: "auth",
				entityId: user.id,
				details: {
					excludedSessionId: activeSessionId,
					revokedCount,
					requestedByIp: getClientIp(request),
					timestamp: new Date().toISOString(),
				},
			});
		} catch (auditErr) {
			console.error("[Auth] Revoke others audit error:", auditErr);
		}

		return {
			success: true,
			revokedCount,
			message:
				revokedCount > 0
					? `${revokedCount} sesi di perangkat lain berhasil diputuskan.`
					: "Tidak ada sesi aktif lain di perangkat lain.",
		};
	});
