import { eq } from "drizzle-orm";
import { db } from "../db";
import { auditLogs, finalDecision } from "../db/schema";
import { notifyStudent } from "../modules/notifications/notify.service";
import { hasRole } from "./permissions";

const LABEL: Record<string, string> = {
	pmb: "PMB",
	crm: "CRM",
	finance: "Keuangan",
	akademik: "Akademik",
	pa: "PA",
	magang: "Magang",
};

/**
 * Dipanggil sebelum ACC sebuah panel dibatalkan.
 * - Bila direktur sudah menyetujui keberangkatan, hanya superadmin yang boleh membuka ACC.
 * - Pembukaan ACC dicatat di audit log (beserta alasan bila diisi) dan mahasiswa diberi tahu.
 * Mengembalikan pesan error bila ditolak, atau null bila boleh lanjut.
 */
export async function beforeAccRevoke(params: {
	studentId: number;
	panel: keyof typeof LABEL;
	user: { id: number; role?: string; roles?: string[] | null };
	reason?: string;
}): Promise<{ status: 403; message: string } | null> {
	const { studentId, panel, user } = params;
	const decision = await db.query.finalDecision.findFirst({
		where: eq(finalDecision.studentId, studentId),
		columns: { isApprovedByDirector: true },
	});
	if (decision?.isApprovedByDirector && !hasRole(user as never, "superadmin")) {
		return {
			status: 403,
			message:
				"Direktur sudah menyetujui keberangkatan. ACC hanya dapat dibuka oleh Superadmin.",
		};
	}
	const reason = params.reason?.trim().slice(0, 500) || null;
	await db.insert(auditLogs).values({
		entity: "student",
		entityId: studentId,
		userId: user.id,
		action: `acc_revoked_${panel}`,
		details: { panel, reason },
	});
	await notifyStudent(studentId, {
		title: `ACC ${LABEL[panel]} dibuka kembali`,
		body: reason ?? "Petugas membuka kembali persetujuan panel ini.",
		link:
			panel === "crm" ? "/mahasiswa/panel/crm" : `/mahasiswa/panel/${panel}`,
	});
	return null;
}
