import { syncAttendanceAggregate } from "../routes/attendance-helpers";
import { cacheDel, cacheInvalidatePattern } from "./cache";
import { syncCrmStatus } from "./crm-sync";
import {
	recalculateInternshipStatus,
	syncPmbIdentityToMagang,
} from "./magang-sync";

/**
 * Satu pintu pembaruan data turunan lintas panel. Panggil setelah sebuah rute
 * menyimpan data sumbernya; hanya hitung ulang apa yang disebut di `scopes`.
 *
 * - attendance  : agregat kehadiran (academic_data) dari attendance_records
 * - pmbIdentity : 4 berkas identitas PMB -> pra-paspor Magang
 * - crm         : status CRM dari 12 indikator (ACC dicabut bila syarat turun)
 * - magang      : status Magang dari checklist-nya
 *
 * Urutan tetap (kehadiran -> identitas -> crm -> magang) karena yang kemudian
 * boleh membaca hasil yang sebelumnya. Cache dihapus sekali di akhir.
 */
export type SyncScope = "attendance" | "pmbIdentity" | "crm" | "magang";

const ORDER: SyncScope[] = ["attendance", "pmbIdentity", "crm", "magang"];

export async function syncStudentDerived(
	studentId: number,
	scopes: SyncScope[],
) {
	for (const scope of ORDER.filter((s) => scopes.includes(s))) {
		try {
			if (scope === "attendance") await syncAttendanceAggregate(studentId);
			else if (scope === "pmbIdentity")
				await syncPmbIdentityToMagang(studentId);
			else if (scope === "crm") await syncCrmStatus(studentId);
			else await recalculateInternshipStatus(studentId);
		} catch (err) {
			// Data sumber sudah tersimpan; kegagalan turunan tidak boleh membatalkannya.
			console.error(`Gagal sinkron ${scope} mahasiswa ${studentId}:`, err);
		}
	}
	await Promise.all([
		cacheDel(`cache:student:${studentId}`),
		cacheInvalidatePattern("cache:students:*"),
		cacheInvalidatePattern("cache:mahasiswa:*"),
		cacheInvalidatePattern("cache:dashboard:*"),
	]);
}
