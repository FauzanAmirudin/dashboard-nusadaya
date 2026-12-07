import { computeObjectDiff, recordAuditEvent } from "./audit.service";
import type { AuthUser } from "./permissions";

export const PMB_TEXT_FIELDS = [
	"notes",
	"rekomendasi",
	"timVisit",
	"timSosialisasi",
	"roReferral",
	"mitraSponsor",
	"koordinator",
];

export const PAYMENT_PLAN_FIELDS = [
	"totalBiaya",
	"pendaftaranDp",
	"totalDp",
	"pembayaranAwalDp",
	"statusDp",
	"janjiTahap2",
	"janjiTahap2Nominal",
	"janjiTahap2Notes",
	"janjiTahap3",
	"janjiTahap3Nominal",
	"janjiTahap3Notes",
	"pengajuanDanaTalangan",
];

export const FEE_RECIPIENT_FIELDS = [
	"kategori",
	"namaReferral",
	"namaInstitusi",
	"noHp",
	"noRekening",
	"namaBank",
	"nominalFee",
	"statusPencairan",
	"tanggalCair",
];

/**
 * Catat perubahan data PMB ke audit trail (siapa, kapan, nilai sebelum dan
 * sesudah). Tidak mencatat apa pun bila tidak ada kolom yang berubah.
 * Kegagalan pencatatan tidak menggagalkan perubahan (recordAuditEvent menangkapnya).
 */
export async function recordPmbChange(options: {
	user: AuthUser;
	request?: Request;
	studentId: number;
	panel?: "pmb" | "finance" | "crm";
	action: string;
	entity: string;
	entityId?: number | null;
	label: string;
	before: Record<string, unknown> | null | undefined;
	after: Record<string, unknown> | null | undefined;
	fields: string[];
}) {
	const diff = computeObjectDiff(options.before, options.after, options.fields);
	if (!diff.changed) return;
	await recordAuditEvent({
		user: options.user,
		request: options.request,
		studentId: options.studentId,
		category: "student",
		panel: options.panel ?? "pmb",
		action: options.action,
		entity: options.entity,
		entityId: options.entityId ?? null,
		targetLabel: options.label,
		beforeData: diff.beforeData,
		afterData: diff.afterData,
		summary: `${options.label}: ${diff.changedKeys.join(", ")}`,
	});
}
