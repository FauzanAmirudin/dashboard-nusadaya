import { beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq } from "drizzle-orm";
import { db } from "../src/db";
import {
	attendanceCheckpointConfig,
	selfieFraudFlags,
	students,
	users,
} from "../src/db/schema";
import {
	calculateDistanceMeters,
	detectGpsSpoofingRisk,
	getCheckpointForSession,
	isWithinRadius,
} from "../src/lib/geolocation";
import { isRedisReady, redis } from "../src/lib/redis";
import { JWT_SECRET } from "../src/middleware/auth";

const API_BASE = "http://127.0.0.1:3001";

describe("Sistem Absensi Selfie + GPS (Kuliah, Piket, ODS)", () => {
	let adminToken: string;
	let studentToken: string;
	let testStudent: any;
	let testUser: any;

	beforeAll(async () => {
		const signer = jwt({ name: "jwt", secret: JWT_SECRET });

		// Superadmin nyata: checkpoint menyimpan created_by (FK ke users)
		const superAdmin = await db.query.users.findFirst({
			where: eq(users.role, "superadmin"),
		});

		// 1. Ambil data mahasiswa untuk testing
		testStudent = await db.query.students.findFirst({
			where: eq(students.cohort, 16),
		});
		if (!testStudent) {
			testStudent = await db.query.students.findFirst();
		}

		if (!testStudent) {
			throw new Error("Data mahasiswa untuk test tidak ditemukan di database.");
		}

		// 2. Hubungkan mahasiswa dengan user auth
		if (testStudent.studentUserId) {
			testUser = await db.query.users.findFirst({
				where: eq(users.id, testStudent.studentUserId),
			});
		}
		if (!testUser) {
			testUser = await db.query.users.findFirst({
				where: eq(users.role, "mahasiswa"),
			});
		}

		if (testUser && testStudent.studentUserId !== testUser.id) {
			await db
				.update(students)
				.set({ studentUserId: testUser.id })
				.where(eq(students.id, testStudent.id));
		}

		const studentUserId = testUser ? testUser.id : 999;
		const studentUsername = testStudent.nim || "mhs_selfie_test";

		// 3. Generate tokens
		const mockApp = new (await import("elysia")).Elysia()
			.use(signer)
			.get("/sign-admin", ({ jwt }: any) =>
				jwt.sign({
					id: superAdmin?.id,
					username: superAdmin?.username ?? "superadmin",
					role: "superadmin",
				}),
			)
			.get("/sign-student", ({ jwt }: any) =>
				jwt.sign({
					id: studentUserId,
					username: studentUsername,
					role: "mahasiswa",
				}),
			);

		const resAdmin = await mockApp.handle(
			new Request("http://localhost/sign-admin"),
		);
		adminToken = await resAdmin.text();

		const resStudent = await mockApp.handle(
			new Request("http://localhost/sign-student"),
		);
		studentToken = await resStudent.text();
	});

	// =========================================================================
	// 1. UNIT TEST: FUNGSI GEOLOKASI & DETEKSI SPOOFING
	// =========================================================================
	describe("1. Geolocation & Spoofing Risk Utilities", () => {
		it("menghitung jarak 0 meter jika koordinat identik", () => {
			const dist = calculateDistanceMeters(
				-5.40145,
				105.2114,
				-5.40145,
				105.2114,
			);
			expect(dist).toBe(0);
		});

		it("menghitung jarak Haversine antar 2 titik di Bandar Lampung dengan presisi wajar", () => {
			// Titik Kampus (-5.40145, 105.2114) ke Tugu Adipura Bandar Lampung (-5.4211, 105.2585) ~ 5.6km
			const dist = calculateDistanceMeters(
				-5.40145,
				105.2114,
				-5.4211,
				105.2585,
			);
			expect(dist).toBeGreaterThan(5000);
			expect(dist).toBeLessThan(6500);
		});

		it("mengecek radius secara tepat (isWithinRadius)", () => {
			const center = { latitude: -5.40145, longitude: 105.2114 };
			const near = { latitude: -5.4015, longitude: 105.21145 }; // ~8 meter
			const far = { latitude: -5.45, longitude: 105.26 }; // ~7.5 km

			expect(isWithinRadius(near, center, 150)).toBe(true);
			expect(isWithinRadius(far, center, 150)).toBe(false);
		});

		it("mendeteksi koordinat normal di Indonesia dengan akurasi wajar", () => {
			const result = detectGpsSpoofingRisk(12, -5.40145, 105.2114);
			expect(result.isSuspicious).toBe(false);
		});

		it("menandai anomali bila akurasi GPS terlalu rendah (> 500m)", () => {
			const result = detectGpsSpoofingRisk(650, -5.40145, 105.2114);
			expect(result.isSuspicious).toBe(true);
			expect(result.reason).toBe("gps_accuracy_too_low");
		});

		it("menandai anomali bila akurasi GPS tidak valid (<= 0 atau NaN)", () => {
			const res1 = detectGpsSpoofingRisk(0, -5.40145, 105.2114);
			expect(res1.isSuspicious).toBe(true);

			const res2 = detectGpsSpoofingRisk(-5, -5.40145, 105.2114);
			expect(res2.isSuspicious).toBe(true);
		});

		it("menandai anomali bila koordinat berada di luar wilayah Indonesia", () => {
			// London: 51.5074, -0.1278
			const result = detectGpsSpoofingRisk(10, 51.5074, -0.1278);
			expect(result.isSuspicious).toBe(true);
			expect(result.reason).toBe("gps_spoofing_suspected");
		});

		it("mengambil checkpoint aktif dari database atau fallback kampus default", async () => {
			const checkpoint = await getCheckpointForSession("kuliah", 16);
			expect(checkpoint).toBeDefined();
			expect(typeof checkpoint.latitude).toBe("number");
			expect(typeof checkpoint.longitude).toBe("number");
			expect(checkpoint.radiusMeters).toBeGreaterThan(0);
		});
	});

	// =========================================================================
	// 2. CHECKPOINT CONFIGURATION CRUD API
	// =========================================================================
	describe("2. Checkpoint Configuration API", () => {
		let createdConfigId: number;

		it("GET /attendance/checkpoint-config/active mengembalikan checkpoint aktif", async () => {
			// Wajib login (accessGuard); portal mahasiswa memanggilnya dengan token
			const res = await fetch(
				`${API_BASE}/attendance/checkpoint-config/active?type=kuliah&cohort=16`,
				{ headers: { Authorization: `Bearer ${adminToken}` } },
			);
			const json = await res.json();
			expect(res.status).toBe(200);
			expect(json.success).toBe(true);
			expect(json.data).toBeDefined();
			expect(json.data.radiusMeters).toBeGreaterThan(0);
		});

		it("GET /attendance/checkpoint-config (Staff) mengembalikan daftar checkpoint", async () => {
			const res = await fetch(`${API_BASE}/attendance/checkpoint-config`, {
				headers: { Authorization: `Bearer ${adminToken}` },
			});
			const json = await res.json();
			expect(res.status).toBe(200);
			expect(json.success).toBe(true);
			expect(Array.isArray(json.data)).toBe(true);
		});

		it("POST /attendance/checkpoint-config membuat titik checkpoint baru", async () => {
			const res = await fetch(`${API_BASE}/attendance/checkpoint-config`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${adminToken}`,
				},
				body: JSON.stringify({
					type: "kuliah",
					label: "Gedung Teori A Test",
					latitude: -8.671,
					longitude: 115.213,
					radiusMeters: 100,
					isActive: true,
					notes: "Dibuat via automated test",
				}),
			});
			const json = await res.json();
			expect([200, 201]).toContain(res.status);
			expect(json.success).toBe(true);
			expect(json.data.id).toBeDefined();
			createdConfigId = json.data.id;
		});

		it("DELETE /attendance/checkpoint-config/:id menghapus checkpoint test", async () => {
			if (!createdConfigId) return;
			const res = await fetch(
				`${API_BASE}/attendance/checkpoint-config/${createdConfigId}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${adminToken}` },
				},
			);
			const json = await res.json();
			expect(res.status).toBe(200);
			expect(json.success).toBe(true);
		});
	});

	// =========================================================================
	// 5. KEAMANAN & AUTHORIZATION
	// =========================================================================
	describe("5. Security & Authorization Constraints", () => {
		it("menolak akses live feed tanpa login (401 Unauthorized)", async () => {
			const res = await fetch(
				`${API_BASE}/attendance/selfie/live-feed?type=kuliah`,
			);
			expect([401, 403]).toContain(res.status);
		});

		it("menolak akses endpoint verifikasi untuk role selain staff/akademik/superadmin (403 Forbidden)", async () => {
			const res = await fetch(`${API_BASE}/attendance/selfie/999/verify`, {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${studentToken}`, // Role mahasiswa mencoba verifikasi
				},
				body: JSON.stringify({
					attendanceType: "kuliah",
					action: "approve",
				}),
			});
			expect(res.status).toBe(403);
		});

		it("menolak perubahan konfigurasi checkpoint oleh role mahasiswa (403 Forbidden)", async () => {
			const res = await fetch(`${API_BASE}/attendance/checkpoint-config`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${studentToken}`,
				},
				body: JSON.stringify({
					type: "kuliah",
					label: "Test Hacking Checkpoint",
					latitude: 0,
					longitude: 0,
				}),
			});
			expect(res.status).toBe(403);
		});
	});
});
