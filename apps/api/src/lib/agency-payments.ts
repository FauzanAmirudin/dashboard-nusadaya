import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { agencyPayments, financeDocuments, internshipData } from "../db/schema";

export const agencyProofKey = (paymentId: number) => `agen_bayar_${paymentId}`;

/** `db` atau transaksi `tx`, supaya ringkasan bisa dibaca di dalam transaksi. */
export type DbExecutor = Pick<typeof db, "select" | "query">;

/** Ringkasan pembayaran agensi: hanya pembayaran yang punya bukti yang dihitung. */
export async function getAgencyLedger(studentId: number, ex: DbExecutor = db) {
	const [row, pays] = await Promise.all([
		ex.query.internshipData.findFirst({
			where: eq(internshipData.studentId, studentId),
			columns: { agenTotalNominal: true },
		}),
		ex
			.select()
			.from(agencyPayments)
			.where(eq(agencyPayments.studentId, studentId))
			.orderBy(agencyPayments.paidDate, agencyPayments.id),
	]);
	const keys = pays.map((p) => agencyProofKey(p.id));
	const docs = keys.length
		? await ex
				.select()
				.from(financeDocuments)
				.where(
					and(
						eq(financeDocuments.studentId, studentId),
						inArray(financeDocuments.documentKey, keys),
					),
				)
		: [];
	const payments = pays.map((p) => {
		const doc = docs.find((d) => d.documentKey === agencyProofKey(p.id));
		return {
			id: p.id,
			nominal: p.nominal,
			paidDate: p.paidDate,
			proof: doc ? { fileName: doc.fileName, fileUrl: doc.fileUrl } : null,
		};
	});
	const total = row?.agenTotalNominal ?? 0;
	const terbayar = payments.reduce((n, p) => (p.proof ? n + p.nominal : n), 0);
	return {
		total,
		terbayar,
		sisa: Math.max(total - terbayar, 0),
		lunas: total > 0 && terbayar >= total,
		payments,
	};
}

/**
 * Menyelaraskan penanda lama (agenDpPaid / agenPelunasanPaid) dengan buku
 * pembayaran, supaya dashboard dan pengingat yang membacanya tetap benar.
 * DP = sudah ada pembayaran; Pelunasan = terbayar sudah mencapai total.
 */
export async function syncAgencyFlags(
	studentId: number,
	totalOverride?: number | null,
) {
	const ledger = await getAgencyLedger(studentId);
	const flags = {
		agenDpPaid: ledger.terbayar > 0,
		agenPelunasanPaid: ledger.lunas,
		updatedAt: new Date(),
		...(totalOverride !== undefined ? { agenTotalNominal: totalOverride } : {}),
	};
	const existing = await db.query.internshipData.findFirst({
		where: eq(internshipData.studentId, studentId),
		columns: { id: true },
	});
	if (existing) {
		await db
			.update(internshipData)
			.set(flags)
			.where(eq(internshipData.studentId, studentId));
	} else {
		await db.insert(internshipData).values({ studentId, ...flags });
	}
}
