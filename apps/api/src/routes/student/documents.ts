import { and, desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	academicAttitudeLogs,
	academicData,
	academicDocuments,
	counselingLogs,
	courseGradeDocuments,
	courseGrades,
	crmData,
	crmDocuments,
	crmLogs,
	entrepreneurshipRecords,
	feeShareRecipients,
	financeData,
	financeDocuments,
	internalNotes,
	type internshipData,
	internshipDocuments,
	paData,
	paDocuments,
	paInterviewLogs,
	paTripartiteLogs,
	pmbData,
	pmbDocuments,
	pmbFeeDisbursements,
	pmbPaymentPlan,
	postInternshipDocs,
	students,
	users,
	vocabLogs,
	weeklyEvents,
} from "../../db/schema";
import { recordFileAudit } from "../../lib/audit.service";
import { ODS_TOTAL } from "../../lib/crm-checklist";
import { CRM_WAITING_MESSAGE } from "../../lib/crm-content";
import { withCrmRow } from "../../lib/crm-store";
import {
	isPanelLockedByAcc,
	magangDocFieldMap,
} from "../../lib/document-flags";
import { canManageInternship } from "../../lib/internship-rules";
import {
	invalidateMagangCaches,
	recalculateInternshipStatus,
	syncPmbIdentityToMagang,
	upsertInternshipFlags,
} from "../../lib/magang-sync";
import {
	isPasFotoKey,
	isPasFotoLengkap,
	PAS_FOTO_EXT,
	PAS_FOTO_MIME,
	PAS_FOTO_TYPES,
} from "../../lib/pas-foto";
import { hasRole } from "../../lib/permissions";
import {
	checkPmbItemOnUpload,
	uncheckPmbItemIfNoFile,
} from "../../lib/pmb-checklist";
import { denyStudentRead } from "../../lib/student-access";
import { kurangBayarDp } from "../../lib/student-activation";
import {
	checkUploadContent,
	isStudentUploadKey,
	isStudentUploadPanel,
} from "../../lib/student-upload-policy";
import { fileService } from "../../modules/file/service/file.service";
import { invalidateCrmCaches } from "./crm";
import { invalidateFinanceCaches } from "./finance";
import { invalidatePmbCache } from "./pmb";

/** Jenis berkas CRM yang dipakai layar staf (termasuk key lama) */
const CRM_STAFF_DOC_KEYS = new Set([
	"ods_report",
	"ods_documentation",
	"pramagang",
	"pramagang_report",
	"pramagang_documentation",
	"parent_follow_up",
	"industry_monitoring",
	"vocab_book",
	"practice_attendance",
	...Array.from({ length: ODS_TOTAL }, (_, i) => i + 1).flatMap((n) => [
		`ods_${n}`,
		`ods_${n}_report`,
	]),
]);

function isCrmDocumentKey(key: unknown): boolean {
	if (typeof key !== "string") return false;
	return (
		CRM_STAFF_DOC_KEYS.has(key) || /^tri_dharma(_[A-Za-z0-9-]+)*$/.test(key)
	);
}

/** Berkas CRM mengikuti aturan waiting list yang sama dengan data CRM */
async function denyCrmWrite(studentId: number, set: any) {
	const student = await db.query.students.findFirst({
		where: eq(students.id, studentId),
		columns: { studentStatus: true },
	});
	if (!student) {
		set.status = 404;
		return { success: false, message: "Mahasiswa tidak ditemukan" };
	}
	if (student.studentStatus === "menunggu_pembayaran") {
		set.status = 400;
		return { success: false, message: CRM_WAITING_MESSAGE };
	}
	return null;
}

const AGENCY_PAYMENT_DOC_KEYS = ["agen_dp", "agen_pelunasan"];
const isAgencyDocKey = (key: string) =>
	AGENCY_PAYMENT_DOC_KEYS.includes(key) || key.startsWith("agen_bayar_");

export const documentsRoutes = new Elysia()
	.get("/:id/:panel/documents", async (context) => {
		const { params, set } = context;
		const studentId = Number(params.id);
		const panel = params.panel as string;

		set.headers["cache-control"] = "no-store, no-cache, must-revalidate";
		const denied = await denyStudentRead(context, studentId);
		if (denied) return denied;

		let table: any;
		switch (panel) {
			case "pmb":
				table = pmbDocuments;
				break;
			case "crm":
				table = crmDocuments;
				break;
			case "finance":
				table = financeDocuments;
				break;
			case "akademik":
				table = academicDocuments;
				break;
			case "pa":
				table = paDocuments;
				break;
			case "magang":
				table = internshipDocuments;
				break;
			case "post-internship":
				table = postInternshipDocs;
				break;
			default:
				return { success: false, message: "Invalid panel" };
		}

		const docs = await db
			.select()
			.from(table)
			.where(eq(table.studentId, studentId));
		return { success: true, data: docs };
	})
	.post(
		"/:id/:panel/documents",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const studentId = Number(params.id);
			const panel = params.panel as string;
			const documentKey = (body as any).documentKey;
			const file = (body as any).file as File;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			// Akun mahasiswa diperiksa terpisah di bawah (berkas milik sendiri saja)
			const isStudentAccount =
				user.role === "mahasiswa" && !hasRole(user, "superadmin");

			// Dokumen PMB milik staf hanya boleh diunggah tim PMB
			if (panel === "pmb" && !isStudentAccount && !hasRole(user, "pmb")) {
				set.status = 403;
				return {
					success: false,
					message: "Dokumen PMB hanya dapat diunggah oleh tim PMB",
				};
			}

			// Berkas Magang dan pasca-magang dari staf hanya diunggah tim Magang
			// (bukti pembayaran agensi: khusus Finance, diperiksa di bawah)
			if (
				(panel === "magang" || panel === "post-internship") &&
				!isStudentAccount &&
				!isAgencyDocKey(documentKey) &&
				!canManageInternship(user)
			) {
				set.status = 403;
				return {
					success: false,
					message: "Dokumen Magang hanya dapat diunggah oleh tim Magang",
				};
			}

			// Berkas CRM dari staf: hanya tim CRM, dengan jenis dokumen resmi.
			if (panel === "crm" && !isStudentAccount) {
				if (!hasRole(user, "crm", "superadmin")) {
					set.status = 403;
					return {
						success: false,
						message: "Dokumen CRM hanya dapat diunggah oleh tim CRM",
					};
				}
				if (!isCrmDocumentKey(documentKey)) {
					set.status = 400;
					return { success: false, message: "Jenis dokumen CRM tidak dikenal" };
				}
			}

			// Pas foto, KTP, dan KK boleh berupa gambar; selain itu tetap PDF
			const isAllowedImage =
				panel === "pmb" &&
				["pas_foto", "ktp", "kk"].includes(documentKey) &&
				["image/jpeg", "image/png"].includes(file?.type);

			if (
				isAgencyDocKey(documentKey) &&
				!hasRole(user, "finance", "superadmin")
			) {
				set.status = 403;
				return {
					success: false,
					message: "Bukti pembayaran agensi hanya dapat diunggah oleh Finance",
				};
			}

			if (isPasFotoKey(documentKey)) {
				const okFoto =
					PAS_FOTO_MIME.includes(file?.type) ||
					(!file?.type && PAS_FOTO_EXT.test(file?.name ?? ""));
				if (!okFoto || !PAS_FOTO_EXT.test(file?.name ?? "")) {
					set.status = 400;
					return {
						success: false,
						message: "Pas foto wajib berformat gambar JPG, JPEG, atau PNG",
					};
				}
			} else if (
				!isAllowedImage &&
				file?.type !== "application/pdf" &&
				!file?.name?.toLowerCase().endsWith(".pdf")
			) {
				set.status = 400;
				return {
					success: false,
					message:
						"Seluruh dokumen keuangan dan administrasi wajib berformat PDF sesuai standar sistem",
				};
			}
			if (file.size > 5 * 1024 * 1024) {
				set.status = 400;
				return { success: false, message: "Ukuran file maksimal 5MB" };
			}
			// Periksa isi berkas asli, supaya ekstensi yang sekadar diganti ditolak.
			const contentError = await checkUploadContent(
				file,
				isPasFotoKey(documentKey) || isAllowedImage ? "image" : "pdf",
			);
			if (contentError) {
				set.status = 400;
				return { success: false, message: contentError };
			}

			let table: any;
			switch (panel) {
				case "pmb":
					table = pmbDocuments;
					break;
				case "crm":
					table = crmDocuments;
					break;
				case "finance":
					table = financeDocuments;
					break;
				case "akademik":
					table = academicDocuments;
					break;
				case "pa":
					table = paDocuments;
					break;
				case "magang":
					table = internshipDocuments;
					break;
				case "post-internship":
					table = postInternshipDocs;
					break;
				default:
					set.status = 400;
					return { success: false, message: "Invalid panel" };
			}

			// === Guard untuk role mahasiswa ===
			if (user && user.role === "mahasiswa" && !hasRole(user, "superadmin")) {
				// Mahasiswa hanya bisa upload ke data miliknya sendiri
				const studentRow = await db.query.students.findFirst({
					where: eq(students.id, studentId),
					columns: { studentUserId: true },
				});
				if (!studentRow || studentRow.studentUserId !== user.id) {
					set.status = 403;
					return {
						success: false,
						message: "Anda tidak diizinkan mengunggah dokumen mahasiswa lain",
					};
				}
				// Mahasiswa diizinkan upload ke panel CRM (dokumen tertentu) atau panel post-internship (3 berkas kepulangan)
				if (panel === "post-internship") {
					const postAllowedKeys = [
						"logbook",
						"laporan_akhir",
						"video_portofolio",
					];
					if (!postAllowedKeys.includes(documentKey)) {
						set.status = 403;
						return {
							success: false,
							message: "Jenis berkas kepulangan tidak valid",
						};
					}
				} else if (isStudentUploadPanel(panel)) {
					if (!isStudentUploadKey(panel, documentKey)) {
						set.status = 403;
						return {
							success: false,
							message: "Jenis dokumen tidak diizinkan untuk diunggah mahasiswa",
						};
					}
					const locked = await isPanelLockedByAcc(panel, studentId);
					if (locked) {
						set.status = 403;
						return {
							success: false,
							message: `Panel ${panel.toUpperCase()} sudah disetujui (ACC). Berkas tidak dapat diunggah.`,
						};
					}
					// Berkas versi terbaru yang sudah disetujui staf tidak bisa diganti mahasiswa.
					const [latest] = await db
						.select()
						.from(table)
						.where(
							and(
								eq(table.studentId, studentId),
								eq(table.documentKey, documentKey),
							),
						)
						.orderBy(desc(table.uploadedAt))
						.limit(1);
					if (latest?.isVerified && !latest.rejectedAt) {
						set.status = 403;
						return {
							success: false,
							message: "Berkas sudah disetujui dan tidak dapat diganti.",
						};
					}
				} else if (panel !== "crm") {
					set.status = 403;
					return {
						success: false,
						message: "Anda tidak diizinkan mengunggah dokumen di panel ini",
					};
				}

				if (panel === "crm") {
					const crmAllowedKeys = [
						"ods_1_report",
						"ods_2_report",
						"ods_3_report",
						"ods_4_report",
						"ods_5_report",
						"ods_6_report",
						"ods_7_report",
						"ods_8_report",
						"ods_9_report",
						"ods_10_report",
						"ods_report",
						"ods_1",
						"ods_2",
						"ods_3",
						"ods_4",
						"ods_5",
						"ods_documentation",
						"pramagang_report",
						"pramagang",
						"pramagang_documentation",
						"tri_dharma_report",
						"tri_dharma_pkm_report",
						"tri_dharma_penelitian_report",
						"tri_dharma_documentation",
					];
					const isAllowedKey =
						crmAllowedKeys.includes(documentKey) ||
						documentKey.startsWith("tri_dharma");
					if (!isAllowedKey) {
						set.status = 403;
						return {
							success: false,
							message: "Jenis dokumen tidak diizinkan untuk diupload mahasiswa",
						};
					}

					const currentCrm = await db.query.crmData.findFirst({
						where: eq(crmData.studentId, studentId),
					});
					if (currentCrm?.isAcc) {
						set.status = 403;
						return {
							success: false,
							message:
								"Panel CRM telah disetujui resmi (ACC). Dokumen tidak dapat diunggah.",
						};
					}
				}
			}

			if (panel === "crm") {
				const denied = await denyCrmWrite(studentId, set);
				if (denied) return denied;
			}

			// Upload file via FileService — tidak boleh akses filesystem langsung
			let uploadResult: { id: string; storagePath: string } | null = null;
			try {
				uploadResult = await fileService.uploadFile({
					file,
					studentId,
					category: panel,
					panel,
					documentKey,
					uploadedBy: user.id,
				});
			} catch (err) {
				const error = err as Error;
				set.status = 400;
				return { success: false, message: error.message };
			}

			const fileUrl = `/files/${uploadResult.id}/download`;
			const originalName = file.name;

			// Allow multiple files per documentKey by NOT deleting the old ones

			// Berkas PMB yang diunggah staf PMB langsung terverifikasi (tidak ada tombol verifikasi terpisah).
			const studentUploader =
				user.role === "mahasiswa" && !hasRole(user, "superadmin");
			const autoVerify =
				(panel === "pmb" && hasRole(user, "pmb", "superadmin")) ||
				(panel === "magang" && hasRole(user, "magang", "superadmin")) ||
				(panel === "akademik" && hasRole(user, "akademik", "superadmin"))
					? { isVerified: true, verifiedAt: new Date(), verifiedBy: user.id }
					: {};

			await db.insert(table).values({
				studentId,
				documentKey,
				fileName: originalName,
				fileUrl,
				fileSize: file.size,
				mimeType: file.type,
				uploadedBy: user.id,
				...autoVerify,
			});

			// Jika panel finance: simpan bukti bayar, dan tandai LUNAS hanya bila
			// nominal tagihannya > 0. Dulu unggah bukti selalu menandai "Lunas"
			// walau nominal Rp 0, sehingga pos tanpa tagihan ikut terhitung lunas.
			if (panel === "finance") {
				const financeDocMap: Record<
					string,
					{
						status: string;
						url: string;
						paidDate?: string;
						nominal: string;
					}
				> = {
					registrasi: {
						status: "registrasiStatus",
						url: "registrasiBuktiBayarUrl",
						paidDate: "registrasiPaidDate",
						nominal: "registrasiNominal",
					},
					mandiri_interview: {
						status: "mandiriInterviewStatus",
						url: "mandiriInterviewBuktiBayarUrl",
						paidDate: "mandiriInterviewPaidDate",
						nominal: "mandiriInterviewNominal",
					},
					mandiri_kontrak_magang: {
						status: "kontrakMagangStatus",
						url: "kontrakMagangBuktiBayarUrl",
						paidDate: "kontrakMagangPaidDate",
						nominal: "mandiriInterviewNominal",
					},
					kontrak_magang: {
						status: "kontrakMagangStatus",
						url: "kontrakMagangBuktiBayarUrl",
						paidDate: "kontrakMagangPaidDate",
						nominal: "mandiriInterviewNominal",
					},
					mandiri_suhan: {
						status: "suhanStatus",
						url: "suhanBuktiBayarUrl",
						paidDate: "suhanPaidDate",
						nominal: "mandiriInterviewNominal",
					},
					suhan: {
						status: "suhanStatus",
						url: "suhanBuktiBayarUrl",
						paidDate: "suhanPaidDate",
						nominal: "mandiriInterviewNominal",
					},
					t1_interview: {
						status: "t1InterviewStatus",
						url: "t1InterviewBuktiBayarUrl",
						paidDate: "t1InterviewPaidDate",
						nominal: "t1InterviewNominal",
					},
					mandiri_keberangkatan: {
						status: "mandiriKeberangkatanStatus",
						url: "mandiriKeberangkatanBuktiBayarUrl",
						paidDate: "mandiriKeberangkatanPaidDate",
						nominal: "mandiriKeberangkatanNominal",
					},
					penempatan_keberangkatan: {
						status: "mandiriKeberangkatanStatus",
						url: "mandiriKeberangkatanBuktiBayarUrl",
						paidDate: "mandiriKeberangkatanPaidDate",
						nominal: "mandiriKeberangkatanNominal",
					},
					t2_keberangkatan: {
						status: "t2KeberangkatanStatus",
						url: "t2KeberangkatanBuktiBayarUrl",
						paidDate: "t2KeberangkatanPaidDate",
						nominal: "t2KeberangkatanNominal",
					},
					admin_talangan: {
						status: "adminTalaganStatus",
						url: "adminTalaganBuktiBayarUrl",
						nominal: "adminTalaganNominal",
					},
					toeic: {
						status: "toeicStatus",
						url: "toeicBuktiBayarUrl",
						nominal: "toeicNominal",
					},
					paspor: {
						status: "pasporStatus",
						url: "pasporBuktiBayarUrl",
						nominal: "pasporNominal",
					},
					rumah_juang: {
						status: "rumahJuangStatus",
						url: "rumahJuangBuktiBayarUrl",
						nominal: "rumahJuangNominal",
					},
				};

				const mapping = financeDocMap[documentKey];
				if (mapping) {
					const finRow = await db.query.financeData.findFirst({
						where: eq(financeData.studentId, studentId),
					});
					const nominal = Number(
						(finRow as Record<string, unknown> | undefined)?.[
							mapping.nominal
						] ?? 0,
					);
					// Bukti cicilan DP belum melunasi registrasi
					const isBilled =
						nominal > 0 &&
						!(documentKey === "registrasi" && (await kurangBayarDp(studentId)));
					const update: Record<string, unknown> = {
						[mapping.url]: fileUrl,
						updatedAt: new Date(),
					};
					if (isBilled) {
						update[mapping.status] = true;
						if (mapping.paidDate) update[mapping.paidDate] = new Date();
					}
					await db
						.update(financeData)
						.set(update)
						.where(eq(financeData.studentId, studentId));
				}

				await invalidateFinanceCaches(studentId);
			}

			// Jika panel crm, update flag checklist & odsDetails terkait
			if (panel === "crm") {
				const crmUpdate: Record<string, any> = { updatedAt: new Date() };

				const odsIndexMap: Record<string, number> = {
					ods_1_report: 0,
					ods_1: 0,
					ods_report: 0,
					ods_2_report: 1,
					ods_2: 1,
					ods_3_report: 2,
					ods_3: 2,
					ods_4_report: 3,
					ods_4: 3,
					ods_5_report: 4,
					ods_5: 4,
					ods_6_report: 5,
					ods_7_report: 6,
					ods_8_report: 7,
					ods_9_report: 8,
					ods_10_report: 9,
				};

				// Unggah laporan ODS TIDAK lagi langsung menandai sesi selesai:
				// sesi baru selesai bila tanggal & nama industri juga terisi
				// (divalidasi saat simpan odsDetails di routes/student/crm.ts).
				// Unggahan mahasiswa menunggu review CRM: tidak mencentang checklist.
				// Unggahan tim CRM tetap langsung dianggap selesai seperti sebelumnya.
				if (!isStudentAccount) {
					if (
						documentKey === "pramagang_report" ||
						documentKey === "pramagang"
					) {
						crmUpdate.isPrammagangReport = true;
					} else if (documentKey.startsWith("tri_dharma")) {
						crmUpdate.isTriDharma = true;
					}
				}

				await withCrmRow(
					studentId,
					{ user, request: context.request, reason: "unggah berkas CRM" },
					async (tx, currentCrm) => {
						const odsList: any[] = Array.isArray(currentCrm.odsDetails)
							? [...(currentCrm.odsDetails as any[])]
							: [];
						while (odsList.length < ODS_TOTAL) {
							odsList.push({ date: "", industry: "", isDone: false });
						}

						if (odsIndexMap[documentKey] !== undefined) {
							const idx = odsIndexMap[documentKey];
							const row = odsList[idx] || {};
							// Unggahan mahasiswa hanya menandai "ada laporan"; sesi tetap
							// menunggu centang review tim CRM. Unggahan tim CRM: selesai
							// bila tanggal & nama industri sudah terisi (seperti sebelumnya).
							const isDone = isStudentAccount
								? Boolean(row.isDone)
								: Boolean(row.date) && String(row.industry ?? "").trim() !== "";
							odsList[idx] = {
								...row,
								hasReport: true,
								isDone,
								// Laporan baru/perbaikan dari mahasiswa masuk antrean review CRM
								reviewStatus: isDone
									? "DISETUJUI"
									: isStudentAccount
										? "MENUNGGU_REVIEW"
										: (row.reviewStatus ?? null),
							};
							crmUpdate.odsDetails = odsList;
							// Kolom flag hanya ada untuk ODS 1–5
							if (idx < 5) crmUpdate[`isOds${idx + 1}Report`] = isDone;
						}

						await tx
							.update(crmData)
							.set(crmUpdate)
							.where(eq(crmData.studentId, studentId));
					},
				);

				await invalidateCrmCaches(studentId);
			}

			// Jika panel pmb, update field checklist terkait & invalidate cache
			if (panel === "pmb" && !studentUploader) {
				// Lewat applyPmbChecklist: riwayat checklist & ACC ikut diperbarui
				await checkPmbItemOnUpload(studentId, documentKey, user.id);

				if (PAS_FOTO_TYPES.some((p) => p.key === documentKey)) {
					const row = await db.query.pmbData.findFirst({
						where: eq(pmbData.studentId, studentId),
					});
					if (row && isPasFotoLengkap(row)) {
						await checkPmbItemOnUpload(studentId, "pas_foto", user.id);
					}
				}

				if (
					[
						"pas_foto",
						...PAS_FOTO_TYPES.map((p) => p.key),
						"ktp",
						"kk",
						"ijazah",
					].includes(documentKey)
				) {
					await syncPmbIdentityToMagang(studentId);
				}

				await invalidatePmbCache(studentId);
			}

			await recordFileAudit({
				user,
				studentId,
				panel,
				action: "DOCUMENT_UPLOADED",
				entity: `${panel}_document`,
				entityId: studentId,
				targetLabel: `${originalName} (${panel} / ${documentKey})`,
				beforeData: null,
				afterData: {
					documentKey,
					fileName: originalName,
					fileUrl,
					fileSize: file.size,
					mimeType: file.type,
				},
				summary: `Mengunggah berkas "${originalName}" (${documentKey}) pada panel ${panel.toUpperCase()}`,
				request: context.request,
			});

			// Jika panel magang: otomatis centang checklist yang sesuai dengan dokumen PDF yang diunggah
			if (panel === "magang" && !studentUploader) {
				const internshipUpdate: Partial<typeof internshipData.$inferInsert> = {
					...(magangDocFieldMap[documentKey] ?? {}),
				};

				if (
					documentKey === "asesmen_kompetensi" ||
					documentKey === "surat_pernyataan_keberangkatan"
				) {
					const studentInternDocs = await db
						.select({ documentKey: internshipDocuments.documentKey })
						.from(internshipDocuments)
						.where(eq(internshipDocuments.studentId, studentId));
					const keySet = new Set(studentInternDocs.map((d) => d.documentKey));
					if (documentKey === "surat_pernyataan_keberangkatan") {
						internshipUpdate.asesmenPernyataanReady = true;
					}
					if (
						keySet.has("asesmen_kompetensi") &&
						keySet.has("surat_pernyataan_keberangkatan")
					) {
						internshipUpdate.asesmenReady = true;
						internshipUpdate.pdtReady = true;
					}
				}

				if (Object.keys(internshipUpdate).length > 0) {
					await upsertInternshipFlags(studentId, internshipUpdate);
				} else {
					await recalculateInternshipStatus(studentId);
				}
			}

			// Jika panel post-internship: otomatis centang checklist syarat akhir saat berkas diunggah
			if (panel === "post-internship") {
				const postDocFieldMap: Record<
					string,
					Partial<typeof internshipData.$inferInsert>
				> = {
					logbook: { logbookReady: true },
					laporan_akhir: { laporanAkhirReady: true },
					video_portofolio: { videoDokumentasiReady: true },
				};

				const postUpdate = postDocFieldMap[documentKey];
				if (postUpdate) {
					await upsertInternshipFlags(studentId, postUpdate);
				}
			}

			return { success: true, message: "Dokumen berhasil diunggah", fileUrl };
		},
		{
			body: t.Object({
				documentKey: t.String(),
				file: t.File(),
			}),
		},
	)
	.delete("/:id/:panel/documents/:docId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const studentId = Number(params.id);
		const panel = params.panel as string;
		const docId = Number(params.docId);

		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		let table: any;
		switch (panel) {
			case "pmb":
				table = pmbDocuments;
				break;
			case "crm":
				table = crmDocuments;
				break;
			case "finance":
				table = financeDocuments;
				break;
			case "akademik":
				table = academicDocuments;
				break;
			case "pa":
				table = paDocuments;
				break;
			case "magang":
				table = internshipDocuments;
				break;
			case "post-internship":
				table = postInternshipDocs;
				break;
			default:
				set.status = 400;
				return { success: false, message: "Invalid panel" };
		}

		const [targetDoc] = await db
			.select()
			.from(table)
			.where(and(eq(table.studentId, studentId), eq(table.id, docId)))
			.limit(1);

		const isAgencyPaymentDoc = Boolean(
			targetDoc && isAgencyDocKey(targetDoc.documentKey),
		);
		if (isAgencyPaymentDoc && !hasRole(user, "finance", "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message: "Bukti pembayaran agensi hanya dapat dihapus oleh Finance",
			};
		}

		if (panel === "pmb" && !hasRole(user, "pmb")) {
			set.status = 403;
			return {
				success: false,
				message: "Dokumen PMB hanya dapat dihapus oleh tim PMB",
			};
		}

		const isStudentAccount =
			user.role === "mahasiswa" && !hasRole(user, "superadmin");
		// Berkas Magang dari staf: tim Magang (bukti pembayaran agensi: Finance, di atas).
		// Mahasiswa diperiksa di bawah (hanya berkas kepulangan miliknya).
		if (
			(panel === "magang" || panel === "post-internship") &&
			!isStudentAccount &&
			!isAgencyPaymentDoc &&
			!canManageInternship(user)
		) {
			set.status = 403;
			return {
				success: false,
				message: "Dokumen Magang hanya dapat dihapus oleh tim Magang",
			};
		}

		if (
			panel === "crm" &&
			!isStudentAccount &&
			!hasRole(user, "crm", "superadmin")
		) {
			set.status = 403;
			return {
				success: false,
				message: "Dokumen CRM hanya dapat dihapus oleh tim CRM",
			};
		}

		// === Guard untuk role mahasiswa saat hapus dokumen ===
		if (isStudentAccount) {
			if (panel !== "crm" && panel !== "post-internship") {
				set.status = 403;
				return {
					success: false,
					message:
						"Mahasiswa hanya diizinkan menghapus dokumen CRM atau berkas kepulangan magang",
				};
			}
			// Verifikasi kepemilikan
			const studentRow = await db.query.students.findFirst({
				where: eq(students.id, studentId),
				columns: { studentUserId: true },
			});
			if (!studentRow || studentRow.studentUserId !== user.id) {
				set.status = 403;
				return {
					success: false,
					message: "Anda tidak diizinkan menghapus dokumen mahasiswa lain",
				};
			}
			// Cek apakah progress terkait sudah di-checklist (selesai)
			const docToCheck = await db.query.crmDocuments.findFirst({
				where: and(
					eq(crmDocuments.studentId, studentId),
					eq(crmDocuments.id, docId),
				),
			});
			if (docToCheck) {
				const crmRow = await db.query.crmData.findFirst({
					where: eq(crmData.studentId, studentId),
				});
				if (crmRow?.isAcc) {
					set.status = 403;
					return {
						success: false,
						message:
							"Panel CRM telah disetujui resmi (ACC). Dokumen tidak dapat dihapus.",
					};
				}
				const docKey = docToCheck.documentKey;
				// Map documentKey ke field checklist
				const odsKeyMap: Record<
					string,
					{ flagField?: string; odsIndex: number }
				> = {
					ods_1_report: { flagField: "isOds1Report", odsIndex: 0 },
					ods_2_report: { flagField: "isOds2Report", odsIndex: 1 },
					ods_3_report: { flagField: "isOds3Report", odsIndex: 2 },
					ods_4_report: { flagField: "isOds4Report", odsIndex: 3 },
					ods_5_report: { flagField: "isOds5Report", odsIndex: 4 },
					ods_6_report: { odsIndex: 5 },
					ods_7_report: { odsIndex: 6 },
					ods_8_report: { odsIndex: 7 },
					ods_9_report: { odsIndex: 8 },
					ods_10_report: { odsIndex: 9 },
				};
				if (docKey === "pramagang_report") {
					if (crmRow?.isPrammagangReport) {
						set.status = 403;
						return {
							success: false,
							message:
								"Laporan Pra-Magang tidak dapat dihapus karena sudah dinyatakan selesai oleh tim CRM",
						};
					}
				} else if (odsKeyMap[docKey]) {
					const { flagField, odsIndex } = odsKeyMap[docKey];
					let odsList: any[] = [];
					if (crmRow?.odsDetails) {
						try {
							odsList =
								typeof crmRow.odsDetails === "string"
									? JSON.parse(crmRow.odsDetails)
									: (crmRow.odsDetails as any[]);
						} catch {}
					}
					const isChecked =
						Boolean(flagField && (crmRow as any)?.[flagField]) ||
						Boolean(odsList[odsIndex]?.isDone);
					if (isChecked) {
						set.status = 403;
						return {
							success: false,
							message: `Laporan ODS ${odsIndex + 1} tidak dapat dihapus karena sudah dinyatakan selesai oleh tim CRM`,
						};
					}
				}
			}
		}

		let deletedPostDocKey: string | null = null;
		if (panel === "crm") {
			const denied = await denyCrmWrite(studentId, set);
			if (denied) return denied;
		}

		const deletedDoc = targetDoc;
		if (panel === "crm" && !deletedDoc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		let deletedCrmDocKey: string | null = null;
		const deletedFileUrl: string | null = deletedDoc?.fileUrl ?? null;
		if (panel === "crm" && deletedDoc) {
			deletedCrmDocKey = deletedDoc.documentKey ?? null;
		} else if (panel === "post-internship" && deletedDoc) {
			deletedPostDocKey = deletedDoc.documentKey;
		}

		await db
			.delete(table)
			.where(and(eq(table.studentId, studentId), eq(table.id, docId)));

		if (deletedFileUrl) {
			const match = deletedFileUrl.match(/\/files\/([^/]+)\/download/);
			if (match?.[1]) {
				await fileService.deleteFile(match[1]).catch(() => {});
			}
		}

		if (panel === "crm" && deletedCrmDocKey) {
			const remainingDocs = await db.query.crmDocuments.findMany({
				where: and(
					eq(crmDocuments.studentId, studentId),
					eq(crmDocuments.documentKey, deletedCrmDocKey),
				),
			});
			if (remainingDocs.length === 0) {
				const flagMap: Record<string, string> = {
					ods_report: "isOds1Report",
					ods_1_report: "isOds1Report",
					ods_1: "isOds1Report",
					ods_2_report: "isOds2Report",
					ods_2: "isOds2Report",
					ods_3_report: "isOds3Report",
					ods_3: "isOds3Report",
					ods_4_report: "isOds4Report",
					ods_4: "isOds4Report",
					ods_5_report: "isOds5Report",
					ods_5: "isOds5Report",
					pramagang_report: "isPrammagangReport",
					ods_documentation: "odsDocumentation",
					pramagang_documentation: "isPrammagangDocumentation",
					tri_dharma_report: "isTriDharma",
					tri_dharma: "isTriDharma",
				};
				const crmUpdate: Record<string, any> = { updatedAt: new Date() };
				// Mahasiswa menghapus berkasnya sendiri tidak boleh membatalkan
				// persetujuan Tri Dharma yang diberikan tim CRM
				const flag = flagMap[deletedCrmDocKey];
				if (flag && !(isStudentAccount && flag === "isTriDharma")) {
					crmUpdate[flag] = false;
				}
				const odsIdxMap: Record<string, number> = {
					ods_1_report: 0,
					ods_1: 0,
					ods_report: 0,
					ods_2_report: 1,
					ods_2: 1,
					ods_3_report: 2,
					ods_3: 2,
					ods_4_report: 3,
					ods_4: 3,
					ods_5_report: 4,
					ods_5: 4,
					ods_6_report: 5,
					ods_7_report: 6,
					ods_8_report: 7,
					ods_9_report: 8,
					ods_10_report: 9,
				};
				await withCrmRow(
					studentId,
					{ user, request: context.request, reason: "hapus berkas CRM" },
					async (tx, crmRow) => {
						if (odsIdxMap[deletedCrmDocKey] !== undefined) {
							const odsList: any[] = Array.isArray(crmRow.odsDetails)
								? [...(crmRow.odsDetails as any[])]
								: [];
							const idx = odsIdxMap[deletedCrmDocKey];
							if (odsList[idx]) {
								odsList[idx] = {
									...odsList[idx],
									isDone: false,
									hasReport: false,
									// Persetujuan gugur bersama laporannya; catatan revisi tetap
									reviewStatus:
										odsList[idx].reviewStatus === "PERLU_REVISI"
											? "PERLU_REVISI"
											: null,
								};
								crmUpdate.odsDetails = odsList;
							}
						}
						await tx
							.update(crmData)
							.set(crmUpdate)
							.where(eq(crmData.studentId, studentId));
					},
				);
			}
		}

		if (panel === "finance") {
			await invalidateFinanceCaches(studentId);
		}

		if (panel === "crm") {
			await invalidateCrmCaches(studentId);
		}

		if (panel === "pmb") {
			if (deletedDoc?.documentKey) {
				await uncheckPmbItemIfNoFile(
					studentId,
					deletedDoc.documentKey,
					user?.id,
				);
			}
			await invalidatePmbCache(studentId);
		}

		if (panel === "post-internship") {
			if (deletedPostDocKey) {
				const remainingPostDocs = await db
					.select()
					.from(postInternshipDocs)
					.where(
						and(
							eq(postInternshipDocs.studentId, studentId),
							eq(postInternshipDocs.documentKey, deletedPostDocKey),
						),
					);
				const postFlagMap: Record<
					string,
					Partial<typeof internshipData.$inferInsert>
				> = {
					logbook: { logbookReady: false },
					laporan_akhir: { laporanAkhirReady: false },
					video_portofolio: { videoDokumentasiReady: false },
				};
				if (remainingPostDocs.length === 0 && postFlagMap[deletedPostDocKey]) {
					await upsertInternshipFlags(
						studentId,
						postFlagMap[deletedPostDocKey],
					);
				} else {
					await invalidateMagangCaches(studentId);
				}
			} else {
				await invalidateMagangCaches(studentId);
			}
		}

		await recordFileAudit({
			user,
			studentId,
			panel,
			action: "DOCUMENT_DELETED",
			entity: `${panel}_document`,
			entityId: docId,
			targetLabel: `${deletedDoc?.fileName || `Doc #${docId}`} (${panel}${deletedDoc?.documentKey ? ` / ${deletedDoc.documentKey}` : ""})`,
			beforeData: deletedDoc
				? {
						documentKey: deletedDoc.documentKey,
						fileName: deletedDoc.fileName,
						fileUrl: deletedDoc.fileUrl,
						fileSize: deletedDoc.fileSize,
						isVerified: deletedDoc.isVerified ?? false,
					}
				: null,
			afterData: null,
			summary: `Menghapus berkas "${deletedDoc?.fileName || `#${docId}`}" pada panel ${panel.toUpperCase()}`,
			request: context.request,
		});

		return { success: true, message: "Dokumen berhasil dihapus" };
	});
