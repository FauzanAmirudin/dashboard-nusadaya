import { hostname, networkInterfaces } from "node:os";
import { cookie } from "@elysiajs/cookie";
import { cors } from "@elysiajs/cors";
import { jwt as elysiaJwt } from "@elysiajs/jwt";

import { swagger } from "@elysiajs/swagger";
import { sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { validateOtpConfigOnStartup } from "./config/otp.config";
import { db, ensureDatabaseSchema } from "./db";
import { loadCrmRules, watchCrmRules } from "./lib/crm-rules";
import { hasRole } from "./lib/permissions";
import { isRedisReady } from "./lib/redis";
import { AccessError, toAccessErrorResponse } from "./middleware/access-error";
import { studentDataGuard } from "./middleware/attendance-access";
import { crmDocumentDeleteGuard } from "./middleware/crm-document-delete-guard";
import { notificationObserver } from "./middleware/notification-observer";
import { profileChangeGuard } from "./middleware/profile-change-guard";
import { requireRole } from "./middleware/rbac";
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
import { mahasiswaRouter } from "./routes/mahasiswa";
import { mahasiswaPortalRouter } from "./routes/mahasiswa-portal";
import { paRouter } from "./routes/pa";
import { pasFotoContohRoutes } from "./routes/pas-foto-contoh";
import { piketStatusAttendanceRoutes } from "./routes/piket-status-attendance";
import { profileRequestsRouter } from "./routes/profile-requests";
import { realtimeRoutes } from "./routes/realtime";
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

// Router jadwal, presensi, kurikulum & pengguna. Dikelompokkan agar rantai
// .use() di app tidak terlalu panjang bagi TypeScript (TS2589); guard yang
// dipasang di app sebelum kelompok ini tetap berlaku untuk semua rutenya.
const academicOperationsRoutes = new Elysia()
	.use(schedulingRoutes)
	.use(attendanceRoutes)
	.use(selfieAttendanceRoutes)
	.use(kuliahStatusAttendanceRoutes)
	.use(piketStatusAttendanceRoutes)
	.use(kuliahDosenCheckRoutes)
	.use(usersRoutes)
	.use(auditRoutes)
	.use(coursesRoutes)
	.use(curriculumRouter)
	.use(krsReviewRouter)
	.use(studentStatusRouter)
	.use(regionsRoutes);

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
	.use(elysiaJwt({ name: "jwt", secret: JWT_SECRET, exp: "7d" }))
	.use(cookie())
	// Auth derive: runs on EVERY request via shared resolveAuthContext
	.derive(async ({ jwt, cookie: { auth }, request, query }) =>
		resolveAuthContext({ jwt, cookieAuth: auth, request, query }),
	)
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

	// Semua router di bawah ini wajib login (kecuali daftar publik di accessGuard)
	.onBeforeHandle(accessGuard)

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
	.use(academicOperationsRoutes)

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
// Aturan ACC CRM dari Pengaturan; instance lain memuat ulang saat berubah
await loadCrmRules();
watchCrmRules();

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
