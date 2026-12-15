import type { ReactNode } from "react";

/**
 * Satu bagian form di panel Akademik. Desktop: judul + satu status di kiri
 * (1/3), isi di kanan (2/3). Ponsel/tablet: satu kolom.
 * Dipakai bersama tab Data Mahasiswa & Manajemen Mahasiswa.
 */
export function FormSection({
	id,
	title,
	hint,
	children,
}: {
	id?: string;
	title: string;
	hint?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section
			aria-labelledby={id}
			className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3 lg:gap-8"
		>
			<div className="min-w-0">
				<h3 id={id} className="text-base font-semibold text-slate-900">
					{title}
				</h3>
				{hint && <p className="mt-1 truncate text-sm text-slate-500">{hint}</p>}
			</div>
			<div className="min-w-0 space-y-4 lg:col-span-2">{children}</div>
		</section>
	);
}
