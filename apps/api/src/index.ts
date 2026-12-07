import { cookie } from "@elysiajs/cookie";
import { cors } from "@elysiajs/cors";
import { jwt as elysiaJwt } from "@elysiajs/jwt";

import { swagger } from "@elysiajs/swagger";
import { sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { validateOtpConfigOnStartup } from "./config/otp.config";
import { db, ensureDatabaseSchema } from "./db";
import { hasRole } from "./lib/permissions";
import { isRedisReady } from "./lib/redis";
import { authRoutes } from "./modules/auth";

// Validasi fail-closed environment variables saat startup produksi (T3.2, T4.1)
validateOtpConfigOnStartup();

import { accessGuard } from "./middleware/access-guard";
// Auth Middleware & Security
import {
	buildUnauthorizedResponse,
	JWT_SECRET,
	resolveAuthContext,
} from "./middleware/auth";
import { backupModule } from "./modules/backup";
import { exportModule } from "./modules/export";
// Modul Storage Baru
import { fileModule } from "./modules/file";
import { fileService } from "./modules/file/service/file.service";
import { academicCalendarRoutes } from "./routes/academic-calendar";
import { academicGradesRouter } from "./routes/academic-grades";
import { akademikPaRouter } from "./routes/akademik-pa";
import { attendanceRoutes } from "./routes/attendance";
import { auditRoutes } from "./routes/audit";
import { coursesRoutes } from "./routes/courses";
import { curriculumRouter } from "./routes/curriculum";
import { dashboardRoutes } from "./routes/dashboard";
import { dosenRouter } from "./routes/dosen";
import { financeRouter } from "./routes/finance";
import { formRegisterRoutes } from "./routes/form-register";
import { healthRoutes } from "./routes/health";
import { magangRouter } from "./routes/magang";
import { mahasiswaRouter } from "./routes/mahasiswa";
import { paRouter } from "./routes/pa";
import { realtimeRoutes } from "./routes/realtime";
import { regionsRoutes } from "./routes/regions";
import { schedulingRoutes } from "./routes/scheduling";
import { selfieAttendanceRoutes } from "./routes/selfie-attendance";
import { settingsRoutes } from "./routes/settings";
import { studentsRouter } from "./routes/student";
import { usersRoutes } from "./routes/users";
import { vocationalRouter } from "./routes/vocational";
// Workers
import { startBackupWorker } from "./workers/backup.worker";
import { startExportWorker } from "./workers/export.worker";
import { startFileWorker } from "./workers/file.worker";
import { startPdfWorker } from "./workers/pdf.worker";
import { startScheduledWorker } from "./workers/scheduled.worker";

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
			const allowedOrigins = process.env.ALLOWED_ORIGINS
				? process.env.ALLOWED_ORIGINS.split(",")
						.map((s) => s.trim())
						.join(" ")
				: "http://localhost:3000 http://127.0.0.1:3000 http://localhost:3001 http://127.0.0.1:3001";
			set.headers["Content-Security-Policy"] =
				`frame-ancestors 'self' ${allowedOrigins}`;
		} else {
			set.headers["X-Frame-Options"] = "SAMEORIGIN";
		}
	})
	// CORS Configuration
	.use(
		cors({
			origin: process.env.ALLOWED_ORIGINS
				? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim())
				: true,
			credentials: true,
		}),
	)
	// JWT and cookie must be used before derive
	.use(elysiaJwt({ name: "jwt", secret: JWT_SECRET, exp: "7d" }))
	.use(cookie())
	// Auth derive: runs on EVERY request via shared resolveAuthContext
	.derive(async ({ jwt, cookie: { auth }, request, query }) =>
		resolveAuthContext({ jwt, cookieAuth: auth, request, query }),
	)
	.onError(({ code, error, set }) => {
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
		const statusCode = (error as any)?.status || 500;
		set.status = statusCode;
		const isProd = process.env.NODE_ENV === "production";
		return {
			success: false,
			message:
				isProd && statusCode >= 500
					? "Terjadi kesalahan internal pada server"
					: (error as any)?.message || "Terjadi kesalahan internal pada server",
		};
	})
	.get("/", () => "Nusadaya API is running")

	// Auth routes (Modular)
	.use(authRoutes)
	// Pemberitahuan perubahan data (Server-Sent Events)
	.use(realtimeRoutes)

	.get("/users", async ({ query, user, sessionStatus, set }: any) => {
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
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
	})

	// Semua router di bawah ini wajib login (kecuali daftar publik di accessGuard)
	.onBeforeHandle(accessGuard)

	// Module Routers (existing)
	.use(dashboardRoutes)
	.use(studentsRouter)
	.use(academicGradesRouter)
	.use(formRegisterRoutes)
	.use(dosenRouter)
	.use(paRouter)
	.use(akademikPaRouter)
	.use(magangRouter)
	.use(financeRouter)
	.use(settingsRoutes)
	.use(vocationalRouter)
	.use(mahasiswaRouter)
	.use(academicCalendarRoutes)
	.use(schedulingRoutes)
	.use(attendanceRoutes)
	.use(selfieAttendanceRoutes)
	.use(usersRoutes)
	.use(auditRoutes)
	.use(coursesRoutes)
	.use(curriculumRouter)
	.use(regionsRoutes)

	// Module Routers (storage system baru)
	.use(fileModule)
	.use(backupModule)
	.use(exportModule)

	// Health check
	.use(healthRoutes)
	.get("/debug", async ({ user, sessionStatus, set }: any) => {
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
		if (!hasRole(user, "superadmin")) {
			set.status = 403;
			return {
				success: false,
				code: "FORBIDDEN",
				message: "Hanya Superadmin yang dapat mengakses endpoint diagnostik.",
			};
		}
		try {
			await db.execute(sql`SELECT 1 as num`);
			return {
				success: true,
				environment: process.env.NODE_ENV || "development",
				port: process.env.PORT || "3001",
				db_status: "connected",
				redis_status: isRedisReady() ? "connected" : "offline",
			};
		} catch (err: any) {
			set.status = 500;
			return {
				success: false,
				db_status: "error",
				redis_status: isRedisReady() ? "connected" : "offline",
				...(process.env.NODE_ENV !== "production"
					? { error: err?.message }
					: {}),
			};
		}
	});

// Skema harus siap sebelum request pertama; menjalankannya bersamaan dengan
// request bisa memicu deadlock atau kolom yang belum ada setelah update.
await ensureDatabaseSchema();

app.listen(process.env.PORT || 3001, async () => {
	console.log(
		`🦊 Nusadaya API is running at http://localhost:${process.env.PORT || 3001}`,
	);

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
