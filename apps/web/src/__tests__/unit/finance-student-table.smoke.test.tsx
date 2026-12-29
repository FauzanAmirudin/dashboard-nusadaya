import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { FinanceStudentTable } from "@/components/dashboards/finance/FinanceStudentTable";

test("tabel finance dirender: nama, progress 6 item, tombol Periksa", () => {
	const rows = [
		{
			student: { id: 7, name: "Ilham Maulana", nim: "991601", cohort: "16" },
			finance: { metodePembayaran: "dana_talangan", registrasiStatus: true },
		},
	];
	const html = renderToString(
		<FinanceStudentTable
			rows={rows}
			totalItems={1}
			currentPage={1}
			pageSize={20}
			onPageChange={() => {}}
		/>,
	);
	expect(html).toContain("Ilham Maulana");
	expect(html).toContain("/dashboard/students/7?tab=finance");
	expect(html).toContain("Dana Talangan");
	expect(html).toContain("Registrasi / Pendaftaran");
	expect(html).toContain("Biaya Paspor");
});
