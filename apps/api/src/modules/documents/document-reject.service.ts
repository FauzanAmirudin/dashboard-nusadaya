import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import {
	academicDocuments,
	crmData,
	crmDocuments,
	internshipDocuments,
	pmbDocuments,
	postInternshipDocs,
} from "../../db/schema";
import {
	applyDocumentFlag,
	isPanelLockedByAcc,
	reopenDocumentFlag,
} from "../../lib/document-flags";
import {
	invalidateMagangCaches,
	upsertInternshipFlags,
} from "../../lib/magang-sync";
import { hasRole } from "../../lib/permissions";
import { isStudentUploadKey as isNewPanelKey } from "../../lib/student-upload-policy";
import { invalidateCrmCaches } from "../../routes/student/crm";
import { invalidatePmbCache } from "../../routes/student/pmb";
import { notifyStudent } from "../notifications/notify.service";
import { ReviewError } from "../student-portal/profile-requests.service";

/**
 * Penolakan berkas yang diunggah mahasiswa sendiri: laporan ODS/pra-magang/
 * Tri Dharma (CRM) dan 3 berkas kepulangan (Magang). Penanda "selesai" yang
 * terpasang otomatis saat unggah dibuka lagi agar mahasiswa bisa unggah ulang.
 */
export type RejectPanel =
	| "crm"
	| "post-internship"
	| "pmb"
	| "magang"
	| "akademik";

const PANEL_ROLE = {
	crm: "crm",
	"post-internship": "magang",
	pmb: "pmb",
	magang: "magang",
	akademik: "akademik",
} as const;

const TABLES = {
	crm: crmDocuments,
	"post-internship": postInternshipDocs,
	pmb: pmbDocuments,
	magang: internshipDocuments,
	akademik: academicDocuments,
} as const;

const PANEL_LINK: Record<RejectPanel, string> = {
	crm: "/mahasiswa/panel/crm",
	"post-internship": "/mahasiswa/panel/magang",
	pmb: "/mahasiswa/panel/pmb",
	magang: "/mahasiswa/panel/magang",
	akademik: "/mahasiswa/panel/akademik",
};

const POST_FLAG: Record<
	string,
	"logbookReady" | "laporanAkhirReady" | "videoDokumentasiReady"
> = {
	logbook: "logbookReady",
	laporan_akhir: "laporanAkhirReady",
	video_portofolio: "videoDokumentasiReady",
};
const POST_LABEL: Record<string, string> = {
	logbook: "Logbook",
	laporan_akhir: "Laporan akhir magang",
	video_portofolio: "Video portofolio",
};

/** ods_report/ods_1/ods_1_report → 1; selain laporan ODS → null. */
function odsNumber(key: string) {
	if (key === "ods_report") return 1;
	const m = key.match(/^ods_(10|[1-9])(_report)?$/);
	return m ? Number(m[1]) : null;
}

export function documentLabel(panel: RejectPanel, key: string) {
	if (panel === "pmb" || panel === "magang" || panel === "akademik")
		return `Berkas ${key.replace(/_/g, " ")}`;
	if (panel === "post-internship")
		return POST_LABEL[key] ?? "Berkas kepulangan";
	const ods = odsNumber(key);
	if (ods) return `Laporan ODS ${ods}`;
	if (key === "ods_documentation") return "Dokumentasi ODS";
	if (key.startsWith("pramagang")) return "Laporan pra-magang";
	return "Laporan Tri Dharma";
}

export function isStudentUploadKey(panel: RejectPanel, key: string) {
	if (panel === "pmb" || panel === "magang" || panel === "akademik")
		return isNewPanelKey(panel, key);
	return panel === "post-internship"
		? key in POST_FLAG
		: /^(ods|pramagang|tri_dharma)/.test(key);
}

async function reopenCrmFlags(studentId: number, key: string) {
	const crm = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, studentId),
	});
	if (!crm) return;
	if (crm.isAcc) {
		throw new ReviewError(
			409,
			"Panel CRM sudah ACC. Berkas tidak dapat ditolak.",
		);
	}
	const ods = odsNumber(key);
	const set: Partial<typeof crmData.$inferInsert> = {};
	if (ods) {
		const raw =
			typeof crm.odsDetails === "string"
				? JSON.parse(crm.odsDetails || "[]")
				: crm.odsDetails;
		const list: Record<string, unknown>[] = Array.isArray(raw) ? [...raw] : [];
		if (list[ods - 1]) list[ods - 1] = { ...list[ods - 1], isDone: false };
		Object.assign(set, {
			...(ods <= 5 ? { [`isOds${ods}Report`]: false } : {}),
			isOdsReport: false,
			odsDetails: list,
		});
	} else if (key === "ods_documentation") set.odsDocumentation = false;
	else if (key === "pramagang_documentation")
		set.isPrammagangDocumentation = false;
	else if (key.startsWith("pramagang")) set.isPrammagangReport = false;
	// Tri Dharma punya alur periksa sendiri (review-tri-dharma): penanda tidak diubah.
	if (Object.keys(set).length > 0) {
		await db
			.update(crmData)
			.set({ ...set, updatedAt: new Date() })
			.where(eq(crmData.studentId, studentId));
	}
}

export async function rejectStudentDocument(params: {
	actor: { id: number; role?: string; roles?: string[] | null };
	actorId: number | null;
	studentId: number;
	panel: RejectPanel;
	docId: number;
	note: string;
}) {
	const { panel, studentId, docId } = params;
	if (!hasRole(params.actor as never, PANEL_ROLE[panel], "superadmin")) {
		throw new ReviewError(403, "Forbidden");
	}
	const note = params.note.trim();
	if (!note) throw new ReviewError(400, "Tulis alasan penolakan.");

	const table = TABLES[panel];
	const [doc] = await db
		.select()
		.from(table)
		.where(and(eq(table.id, docId), eq(table.studentId, studentId)));
	if (!doc) throw new ReviewError(404, "Berkas tidak ditemukan.");
	if (!isStudentUploadKey(panel, doc.documentKey)) {
		throw new ReviewError(
			400,
			"Hanya berkas unggahan mahasiswa yang dapat ditolak.",
		);
	}
	if (doc.rejectedAt) throw new ReviewError(409, "Berkas ini sudah ditolak.");

	if (panel === "crm") await reopenCrmFlags(studentId, doc.documentKey);
	else if (panel === "pmb" || panel === "magang" || panel === "akademik") {
		if (await isPanelLockedByAcc(panel, studentId)) {
			throw new ReviewError(
				409,
				"Panel sudah ACC. Berkas tidak dapat ditolak.",
			);
		}
		await reopenDocumentFlag(panel, studentId, doc.documentKey, params.actorId);
	}

	const [updated] = await db
		.update(table)
		.set({
			rejectNote: note,
			rejectedAt: new Date(),
			rejectedBy: params.actorId,
			isVerified: false,
		})
		.where(eq(table.id, docId))
		.returning();

	if (panel === "crm") await invalidateCrmCaches(studentId);
	else if (panel === "pmb") await invalidatePmbCache(studentId);
	else if (panel === "magang") await invalidateMagangCaches(studentId);
	else if (panel === "akademik") await invalidateMagangCaches(studentId);
	else
		await upsertInternshipFlags(studentId, {
			[POST_FLAG[doc.documentKey]]: false,
		});

	await notifyStudent(studentId, {
		title: `${documentLabel(panel, doc.documentKey)} ditolak`,
		body: note,
		link: PANEL_LINK[panel],
	});
	return updated;
}

/** Staf menyetujui berkas unggahan mahasiswa: tandai terverifikasi + pasang penanda selesai. */
export async function approveStudentDocument(params: {
	actor: { id: number; role?: string; roles?: string[] | null };
	actorId: number | null;
	studentId: number;
	panel: "pmb" | "magang" | "akademik";
	docId: number;
}) {
	const { panel, studentId, docId } = params;
	if (!hasRole(params.actor as never, PANEL_ROLE[panel], "superadmin")) {
		throw new ReviewError(403, "Forbidden");
	}
	const table = TABLES[panel];
	const [doc] = await db
		.select()
		.from(table)
		.where(and(eq(table.id, docId), eq(table.studentId, studentId)));
	if (!doc) throw new ReviewError(404, "Berkas tidak ditemukan.");
	if (!isNewPanelKey(panel, doc.documentKey)) {
		throw new ReviewError(
			400,
			"Hanya berkas unggahan mahasiswa yang dapat disetujui.",
		);
	}
	if (doc.isVerified) return doc;
	const [updated] = await db
		.update(table)
		.set({
			isVerified: true,
			verifiedAt: new Date(),
			verifiedBy: params.actorId,
			rejectNote: null,
			rejectedAt: null,
			rejectedBy: null,
		})
		.where(eq(table.id, docId))
		.returning();
	await applyDocumentFlag(panel, studentId, doc.documentKey, params.actorId);
	if (panel === "pmb") await invalidatePmbCache(studentId);
	else if (panel === "magang") await invalidateMagangCaches(studentId);
	else await invalidateMagangCaches(studentId);
	await notifyStudent(studentId, {
		title: `${documentLabel(panel, doc.documentKey)} disetujui`,
		body: "Berkas Anda sudah diperiksa dan diterima.",
		link: PANEL_LINK[panel],
	});
	return updated;
}
