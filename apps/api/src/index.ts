import { hostname, networkInterfaces } from "node:os";
import { cookie } from "@elysiajs/cookie";
import { cors } from "@elysiajs/cors";
import { jwt as elysiaJwt } from "@elysiajs/jwt";

import { swagger } from "@elysiajs/swagger";
import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { validateOtpConfigOnStartup } from "./config/otp.config";
import { db, ensureDatabaseSchema } from "./db";
import { auditLogs, users } from "./db/schema";
import { AccessError, toAccessErrorResponse } from "./middleware/access-error";
import { studentDataGuard } from "./middleware/attendance-access";
import { crmDocumentDeleteGuard } from "./middleware/crm-document-delete-guard";
import { notificationObserver } from "./middleware/notification-observer";
import { profileChangeGuard } from "./middleware/profile-change-guard";
import { requireRole } from "./middleware/rbac";
import { authRoutes } from "./modules/auth";

// Validasi fail-closed environment variables saat startup produksi (T3.2, T4.1)
validateOtpConfigOnStartup();

import { checkRateLimit } from "./lib/rate-limiter";
import { redis } from "./lib/redis";
import {
	createSession,
	invalidateSession,
	isRedisReady,
	rehydrateDevSession,
	SESSION_CONFIG,
	validateAndTouchSession,
} from "./lib/session";

// Auth Middleware & Security
import { JWT_SECRET } from "./middleware/auth";
import { backupModule } from "./modules/backup";
import { exportModule } from "./modules/export";
// Modul Storage Baru
import { fileModule } from "./modules/file";
import { fileService } from "./modules/file/service/file.service";
import { academicCalendarRoutes } from "./routes/academic-calendar";
import { academicGradesRouter } from "./routes/academic-grades";
import { akademikPaRouter } from "./routes/akademik-pa";
import { attendanceRoutes } from "./routes/attendance";
import { coursesRoutes } from "./routes/courses";
import { curriculumRouter } from "./routes/curriculum";
import { dashboardRoutes } from "./routes/dashboard";
import { documentRejectRouter } from "./routes/document-reject";
import { dosenRouter } from "./routes/dosen";
import { financeRouter } from "./routes/finance";
import { financeMasterRouter } from "./routes/finance-master";
import { financeWaitingListBuktiRouter } from "./routes/finance-waiting-list-bukti";
import { formRegisterRoutes } from "./routes/form-register";
import { healthRoutes } from "./routes/health";
import { krsReviewRouter } from "./routes/krs-review";
import { kuliahDosenCheckRoutes } from "./routes/kuliah-dosen-check";
import { kuliahStatusAttendanceRoutes } from "./routes/kuliah-status-attendance";
import { magangRouter } from "./routes/magang";
import { mahasiswaRouter } from "./routes/mahasiswa";
import { mahasiswaPortalRouter } from "./routes/mahasiswa-portal";
import { paRouter } from "./routes/pa";
import { pasFotoContohRoutes } from "./routes/pas-foto-contoh";
import { piketStatusAttendanceRoutes } from "./routes/piket-status-attendance";
import { profileRequestsRouter } from "./routes/profile-requests";
import { regionsRoutes } from "./routes/regions";
import { schedulingRoutes } from "./routes/scheduling";
import { selfieAttendanceRoutes } from "./routes/selfie-attendance";
import { settingsRoutes } from "./routes/settings";
import { studentsRouter } from "./routes/student";
import { studentStatusRouter } from "./routes/student-status";
import { usersRoutes } from "./routes/users";
import { vocationalRouter } from "./routes/vocational";
// Workers
import { startBackupWorker } from "./workers/backup.worker";
import { startExportWorker } from "./workers/export.worker";
import { startFileWorker } from "./workers/file.worker";
import { startPdfWorker } from "./workers/pdf.worker";
import { startScheduledWorker } from "./workers/scheduled.worker";

const devLanOrigins =
	process.env.NODE_ENV !== "production"
		? [
				...Object.values(networkInterfaces())
					.flat()
					.filter((n): n is NonNullable<typeof n> =>
						Boolean(n && n.family === "IPv4" && !n.internal),
					)
					.map((n) => `http://${n.address}:3000`),
				`http://${hostname().toLowerCase()}:3000`,
			]
		: [];

const configuredOrigins = process.env.ALLOWED_ORIGINS
	? Array.from(
			new Set([
				...process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()),
				...devLanOrigins,
			]),
		)
	: null;

const app = new Elysia()
	.use(
		swagger({
			path: "/docs",
			documentation: {
				info: {
					title: "Nusadaya Dashboard API",
					version: "1.0.0",
				},
			},
		}),
	)
	// Standard Security Headers
	.onRequest(({ set, request }) => {
		set.headers["X-Content-Type-Options"] = "nosniff";
		set.headers["X-XSS-Protection"] = "1; mode=block";
		set.headers["Referrer-Policy"] = "strict-origin-when-cross-origin";

		// Untuk pratinjau dokumen / PDF di iframe dari frontend (localhost:3000, dll.)
		// X-Frame-Options: SAMEORIGIN memblokir iframe lintas-port (3000 vs 3001)
		// Kita gunakan CSP frame-ancestors untuk mengizinkan embedding dari frontend
		const isFileOrViewer =
			request.url.includes("/files/") ||
			request.url.includes("/documents") ||
			request.url.includes("/invoice") ||
			request.url.includes("/file-view") ||
			request.url.includes("/download") ||
			request.url.includes("/preview");

		if (isFileOrViewer) {
			const allowedOrigins = configuredOrigins
				? configuredOrigins.join(" ")
				: [
						"http://localhost:3000",
						"http://127.0.0.1:3000",
						"http://localhost:3001",
						"http://127.0.0.1:3001",
						...devLanOrigins,
					].join(" ");
			set.headers["Content-Security-Policy"] =
				`frame-ancestors 'self' ${allowedOrigins}`;
		} else {
			set.headers["X-Frame-Options"] = "SAMEORIGIN";
		}
	})
	// CORS Configuration
	.use(
		cors({
			origin: configuredOrigins ?? true,
			credentials: true,
		}),
	)
	// JWT and cookie must be used before derive
	.use(elysiaJwt({ name: "jwt", secret: JWT_SECRET }))
	.use(cookie())
	// Auth derive: runs on EVERY request — reads Bearer token OR cookie OR query
	// Must be defined inline at root level (not inside a plugin) so it propagates to all sub-routes
	.derive(async ({ jwt, cookie: { auth }, request, query }) => {
		let token: string | null = null;
		// 1. Authorization: Bearer <token> header (used for cross-origin dev requests)
		const authHeader = request.headers.get("authorization");
		if (
			authHeader?.startsWith("Bearer ") &&
			authHeader.slice(7) !== "null" &&
			authHeader.slice(7) !== "undefined" &&
			authHeader.slice(7).trim() !== ""
		) {
			token = authHeader.slice(7).trim();
		} else if (auth?.value) {
			// 2. Fallback: httpOnly cookie (same-origin)
			token = auth.value as string;
		} else if (query?.token) {
			// 3. Fallback: Query string (used for cross-origin iframe / file downloads)
			token = query.token as string;
		}

		if (!token) {
			return {
				user: null,
				sessionStatus: "unauthenticated" as const,
				sessionId: null,
			};
		}

		const profile = await jwt.verify(token);
		if (!profile) {
			return {
				user: null,
				sessionStatus: "invalid_token" as const,
				sessionId: null,
			};
		}

		const payload = profile as {
			id: number;
			username: string;
			role: string;
			roles?: string[];
			sessionId?: string;
		};

		// 4. Validate session in Redis if sessionId exists
		if (payload.sessionId) {
			const sessionValidation = await validateAndTouchSession(
				payload.sessionId,
			);
			if (!sessionValidation.valid) {
				// Resilient dev fallback: jika Redis offline pada lingkungan lokal,
				// restart watch server menghapus in-memory sessions. Re-hydrate session dari JWT yang valid.
				if (
					process.env.NODE_ENV !== "production" &&
					sessionValidation.reason === "not_found"
				) {
					rehydrateDevSession(
						payload.sessionId,
						{
							id: payload.id,
							username: payload.username,
							role: payload.role,
							roles: payload.roles,
						},
						{
							ip: request.headers.get("x-forwarded-for") || undefined,
							userAgent: request.headers.get("user-agent") || undefined,
						},
					);
					if (isRedisReady()) {
						redis
							.set(
								`session:${payload.sessionId}`,
								JSON.stringify({
									sessionId: payload.sessionId,
									userId: payload.id,
									username: payload.username,
									role: payload.role,
									roles: payload.roles || [payload.role],
									lastActivity: Date.now(),
									createdAt: Date.now(),
								}),
								"EX",
								SESSION_CONFIG.MAX_SESSION_TTL_SECONDS,
							)
							.catch(() => {});
					}
					return {
						user: payload,
						sessionStatus: "valid" as const,
						sessionId: payload.sessionId,
					};
				}

				return {
					user: null,
					sessionStatus: sessionValidation.reason || "invalid_session",
					sessionId: payload.sessionId,
				};
			}
		}

		return {
			user: payload,
			sessionStatus: "valid" as const,
			sessionId: payload.sessionId || null,
		};
	})
	.onError(({ code, error, set }) => {
		// Penolakan akses dari guard: bukan error server, jangan dicatat sebagai error
		if (error instanceof AccessError) {
			set.status = error.status;
			return toAccessErrorResponse(error);
		}
		console.error(`[API Error] ${code}:`, error);
		if ((code as string) === "NOT_FOUND") {
			set.status = 404;
			return { success: false, message: "Resource tidak ditemukan" };
		}
		if ((code as string) === "VALIDATION") {
			set.status = 400;
			let cleanMsg = "Data input tidak valid";
			try {
				const raw = (error as any)?.message;
				if (typeof raw === "string" && raw.trim().startsWith("{")) {
					const parsed = JSON.parse(raw);
					cleanMsg =
						parsed?.summary ||
						parsed?.message ||
						"Format input data tidak valid";
				} else if (typeof raw === "string") {
					cleanMsg = raw;
				}
			} catch {
				cleanMsg = "Data input tidak valid";
			}
			return {
				success: false,
				message: cleanMsg,
			};
		}
		if ((code as string) === "PARSE") {
			set.status = 400;
			return { success: false, message: "Gagal memproses body request" };
		}
		set.status = (error as any)?.status || 500;
		return {
			success: false,
			message:
				(error as any)?.message || "Terjadi kesalahan internal pada server",
		};
	})
	.get("/", () => "Nusadaya API is running")

	// Auth routes (Modular)
	.use(authRoutes)

	// Daftar pengguna (pilihan dosen/PA di form staf) — wajib login sebagai staf (AKD-018)
	.use(
		new Elysia()
			.use(
				requireRole([
					"superadmin",
					"pmb",
					"crm",
					"finance",
					"akademik",
					"dosen",
					"pa",
					"magang",
					"evaluator",
				]),
			)
			.get("/users", async ({ query }: any) => {
				const { role } = query;
				const result = await db.query.users.findMany({
					columns: { id: true, fullName: true, role: true, roles: true },
				});
				if (role) {
					const filtered = result.filter((u) => {
						if (u.role === role) return true;
						if (u.roles && Array.isArray(u.roles) && u.roles.includes(role))
							return true;
						return false;
					});
					return { success: true, data: filtered };
				}
				return { success: true, data: result };
			}),
	)

	// Module Routers (existing)
	// P3: notifikasi untuk keputusan di berkas route besar (setelah respons sukses)
	.use(notificationObserver)
	.use(dashboardRoutes)
	// Mahasiswa boleh menghapus laporan CRM miliknya selama belum diverifikasi
	.use(crmDocumentDeleteGuard)
	.use(studentsRouter)
	.use(academicGradesRouter)
	.use(formRegisterRoutes)
	.use(dosenRouter)
	.use(paRouter)
	.use(akademikPaRouter)
	.use(magangRouter)
	.use(financeRouter)
	.use(financeMasterRouter)
	.use(financeWaitingListBuktiRouter)
	.use(settingsRoutes)
	.use(pasFotoContohRoutes)
	.use(vocationalRouter)
	// P4: tanggal lahir & nama orang tua lewat ACC Akademik
	.use(profileChangeGuard)
	.use(mahasiswaRouter)
	.use(mahasiswaPortalRouter)
	.use(profileRequestsRouter)
	.use(documentRejectRouter)
	.use(academicCalendarRoutes)
	// Penjaga Panel Mahasiswa (Fase 0): mahasiswa hanya data & kelasnya sendiri
	.use(studentDataGuard)
	.use(schedulingRoutes)
	.use(attendanceRoutes)
	.use(selfieAttendanceRoutes)
	.use(kuliahStatusAttendanceRoutes)
	.use(piketStatusAttendanceRoutes)
	.use(kuliahDosenCheckRoutes)
	.use(usersRoutes)
	.use(coursesRoutes)
	.use(curriculumRouter)
	.use(krsReviewRouter)
	.use(studentStatusRouter)
	.use(regionsRoutes)

	// Module Routers (storage system baru)
	.use(fileModule)
	.use(backupModule)
	.use(exportModule)

	// Health check
	.use(healthRoutes);

// ─────────────────────────────────────────────────────────────────────────────
// STARTUP
// ─────────────────────────────────────────────────────────────────────────────

app.listen(process.env.PORT || 3001, async () => {
	console.log(
		`🦊 Nusadaya API is running at http://localhost:${process.env.PORT || 3001}`,
	);

	// 1. Inisialisasi skema database (auto migration column baru)
	await ensureDatabaseSchema();

	// 2. Inisialisasi direktori storage
	await fileService.ensureDirectories();

	// 3. Jalankan background workers non-blocking
	setTimeout(() => {
		// File Worker (cleanup lokal setiap 1 jam)
		startFileWorker();

		// Backup Worker (proses backup queue & DB fallback)
		startBackupWorker();

		// Export Worker (proses export ZIP)
		startExportWorker();

		// PDF Worker (proses generate dokumen)
		startPdfWorker();

		// Scheduled Worker (cron jobs: daily midnight backup, retention)
		startScheduledWorker();
	}, 1500);
});

export { app };
export type App = typeof app;
