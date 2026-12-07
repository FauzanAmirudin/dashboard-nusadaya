import { type AuthUser, getUserRoles } from "../lib/permissions";
import { canReadStudent } from "../lib/student-access";
import { buildUnauthorizedResponse } from "./auth";

/**
 * Penjaga akses untuk semua router yang dipasang sesudahnya di index.ts.
 *
 * 1. Wajib login, kecuali daftar publik di bawah.
 * 2. Data per mahasiswa: akun mahasiswa hanya untuk dirinya sendiri.
 * 3. Akun mahasiswa tidak membaca rekap staf dan hanya boleh mengubah data
 *    lewat endpoint portalnya sendiri.
 *
 * Pemeriksaan peran staf yang lebih rinci tetap di masing-masing route.
 */

/** Route yang memang terbuka tanpa login */
function isPublic(method: string, path: string): boolean {
	if (path === "/" || path === "/health") return true;
	// Formulir pendaftaran publik (akses dibatasi oleh token formulir)
	if (path.startsWith("/form/")) return true;
	// Data wilayah: referensi umum
	if (method === "GET" && path.startsWith("/regions/")) return true;
	// Route unduh berkas memeriksa sendiri: foto profil boleh publik
	if (method === "GET" && /^\/files\/[^/]+\/download$/.test(path)) return true;
	return false;
}

/** Id mahasiswa yang dituju path, bila path milik satu mahasiswa */
function targetStudentId(path: string): number | null {
	const match =
		path.match(/^\/students\/(\d+)(?:\/|$)/) ??
		path.match(/^\/attendance\/mahasiswa\/(\d+)(?:\/|$)/) ??
		path.match(/^\/krs\/student\/(\d+)(?:\/|$)/) ??
		path.match(/^\/exports\/student\/(\d+)(?:\/|$)/);
	return match ? Number(match[1]) : null;
}

/** Rekap dan pengelolaan staf: tidak untuk akun mahasiswa */
const STAFF_ONLY_PREFIXES = [
	"/dashboard",
	"/finance",
	"/pmb",
	"/magang",
	"/pa",
	"/akademik",
	"/academic",
	"/dosen",
	"/vocational",
	"/manage-users",
	"/audit-logs",
	"/backups",
	"/exports",
	"/courses",
	"/academic-rollover",
];

/**
 * Endpoint staf per mahasiswa yang memuat catatan internal (catatan CRM,
 * catatan PMB/Finance/PA). Portal memakai /mahasiswa/panel/* yang sudah disaring.
 */
const STAFF_ONLY_STUDENT_READS = [/^\/students\/\d+\/crm(?:\/logs)?$/];

/** Bacaan presensi yang dipakai portal mahasiswa (sisanya rekap staf) */
const STUDENT_ATTENDANCE_READS = [
	"/attendance/baris-pagi/today",
	"/attendance/baris-pagi/my-records",
	"/attendance/checkpoint-config/active",
];

const hasPrefix = (path: string, prefix: string) =>
	path === prefix || path.startsWith(`${prefix}/`);

/** Mutasi yang boleh dilakukan akun mahasiswa */
function isStudentWrite(path: string): boolean {
	if (hasPrefix(path, "/mahasiswa")) return true;
	// Presensi mandiri: self-checkin dan selfie-checkin
	if (path.startsWith("/attendance/") && path.endsWith("checkin")) return true;
	// Unggah/hapus dokumen sendiri (route dokumen memeriksa jenis berkasnya)
	if (/^\/students\/\d+\/[^/]+\/documents(?:\/|$)/.test(path)) return true;
	return false;
}

function forbidden(context: any, message = "Forbidden") {
	context.set.status = 403;
	return { success: false, code: "FORBIDDEN", message };
}

export async function accessGuard(context: any) {
	const method: string = context.request.method;
	if (method === "OPTIONS") return;
	const path = new URL(context.request.url).pathname.replace(/\/+$/, "") || "/";
	if (isPublic(method, path)) return;

	const user = context.user as AuthUser;
	if (!user) {
		context.set.status = 401;
		return buildUnauthorizedResponse(context.sessionStatus, "Unauthorized");
	}

	const studentId = targetStudentId(path);
	if (studentId !== null && !(await canReadStudent(user, studentId))) {
		return forbidden(context);
	}

	const roles = getUserRoles(user);
	const studentOnly = roles.length > 0 && roles.every((r) => r === "mahasiswa");
	if (!studentOnly) return;

	if (method !== "GET" && method !== "HEAD") {
		if (!isStudentWrite(path)) {
			return forbidden(
				context,
				"Akun mahasiswa tidak dapat mengubah data ini.",
			);
		}
		return;
	}

	// Daftar seluruh mahasiswa bukan untuk akun mahasiswa
	if (
		path === "/students" ||
		(path.startsWith("/students/") && studentId === null)
	) {
		return forbidden(context);
	}
	if (STAFF_ONLY_PREFIXES.some((prefix) => hasPrefix(path, prefix))) {
		return forbidden(context);
	}
	if (STAFF_ONLY_STUDENT_READS.some((pattern) => pattern.test(path))) {
		return forbidden(context);
	}
	if (
		hasPrefix(path, "/attendance") &&
		studentId === null &&
		!STUDENT_ATTENDANCE_READS.includes(path)
	) {
		return forbidden(context);
	}
}
