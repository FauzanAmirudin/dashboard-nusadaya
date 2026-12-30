import { expect, test } from "bun:test";
import {
	getStudentAccDetails,
	hitungKondisi,
} from "../../components/dashboards/evaluasi/accChecklist";

const acc = { isAcc: true };

test("5 divisi ACC = lengkap, walau Dosen MK belum memberi ACC", () => {
	const r = getStudentAccDetails({
		pmb: acc,
		crm: acc,
		finance: acc,
		academic: acc,
		internship: acc,
		courseGrades: [{ isAcc: false }],
	});
	expect(r.modules.map((m) => m.shortCode)).toEqual(["P", "C", "F", "A", "M"]);
	expect(r.accCount).toBe(5);
	expect(r.isAllAcc).toBe(true);
	expect(r.overallStatus).toBe("ACC");
});

test("butir PA ikut dihitung di Akademik", () => {
	const academic = {
		pddiktiInput: true,
		utsPassed: true,
		uasPassed: true,
		attitudeIndicator: true,
		assignmentsCompleted: true,
		academicCommunication: true,
		assessmentCompleted: true,
	};
	const akademik = (pa: unknown) =>
		getStudentAccDetails({ academic, pa }).modules.find(
			(m) => m.key === "academic",
		);
	expect(akademik(null)).toMatchObject({ completed: 7, total: 8 });
	expect(
		akademik({
			counselingDone: true,
			mentalStable: true,
			disciplineGood: true,
		}),
	).toMatchObject({ completed: 8, total: 8, status: "AMAN" });
	expect(getStudentAccDetails({ academic }).isAllAcc).toBe(false);
});

test("kondisi memakai progres asli, bukan overall_status bawaan", () => {
	const s = { student: { overallStatus: "AMAN" } };
	expect(getStudentAccDetails(s).overallStatus).toBe("BUTUH_PERHATIAN");
	expect(hitungKondisi(["ACC", "PROSES", "PROSES"])).toEqual({
		ACC: 1,
		AMAN: 0,
		PROSES: 2,
		BUTUH_PERHATIAN: 0,
	});
});
