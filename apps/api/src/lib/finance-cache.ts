import { cacheDel, cacheInvalidatePattern } from "./cache";
import { notifyChange } from "./realtime";

export async function invalidateFinanceCache(studentId?: number) {
	await Promise.all([
		cacheInvalidatePattern("cache:mahasiswa:*"),
		cacheInvalidatePattern("cache:students:*"),
		cacheInvalidatePattern("cache:dashboard:*"),
		studentId ? cacheDel(`cache:student:${studentId}`) : Promise.resolve(),
	]);
	notifyChange("finance", studentId ?? null);
}
