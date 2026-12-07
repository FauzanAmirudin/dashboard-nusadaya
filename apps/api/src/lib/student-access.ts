import { eq } from "drizzle-orm";
import { db } from "../db";
import { students } from "../db/schema";
import { type AuthUser, getUserRoles } from "./permissions";

/** Semua staf boleh membaca; mahasiswa hanya datanya sendiri. */
export async function canReadStudent(
	user: AuthUser,
	studentId: number,
): Promise<boolean> {
	if (!user) return false;
	if (getUserRoles(user).some((role) => role !== "mahasiswa")) return true;
	const own = await db.query.students.findFirst({
		where: eq(students.id, studentId),
		columns: { studentUserId: true },
	});
	return own?.studentUserId === user.id;
}

/**
 * Balasan 401/403 bila tidak berhak; null bila boleh lanjut. Balasan penolakan
 * diberi `as never` agar tidak mengubah tipe respons route di klien Eden.
 */
export async function denyStudentRead(context: any, studentId: number) {
	const user = context.user as AuthUser;
	if (!user) {
		context.set.status = 401;
		return {
			success: false,
			code: "UNAUTHORIZED",
			message: "Unauthorized",
		} as never;
	}
	if (!(await canReadStudent(user, studentId))) {
		context.set.status = 403;
		return { success: false, code: "FORBIDDEN", message: "Forbidden" } as never;
	}
	return null;
}
