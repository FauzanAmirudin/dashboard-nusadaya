"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatTanggal, getJson } from "./portal-shared";

type Item = {
	key: string;
	title: string;
	startDate: string;
	endDate: string | null;
};
type View = "semester" | "bulan" | "minggu" | "hari";

const VIEWS: { id: View; label: string }[] = [
	{ id: "hari", label: "Hari" },
	{ id: "minggu", label: "Minggu" },
	{ id: "bulan", label: "Bulan" },
	{ id: "semester", label: "Semester" },
];
const DAY_SHORT = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const MAX_LANES = 3;

// ---------- Tanggal sebagai nomor hari (UTC) agar bebas masalah zona waktu ----------
const DAY_MS = 86_400_000;
const toDay = (iso: string) =>
	Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const fromDay = (n: number) => new Date(n * DAY_MS);
const isoOf = (n: number) => fromDay(n).toISOString().slice(0, 10);
const weekdayOf = (n: number) => (fromDay(n).getUTCDay() + 6) % 7; // 0 = Senin
const mondayOf = (n: number) => n - weekdayOf(n);
const label = (n: number, o: Intl.DateTimeFormatOptions) =>
	fromDay(n).toLocaleDateString("id-ID", { ...o, timeZone: "UTC" });
const startOf = (i: Item) => toDay(i.startDate);
const endOf = (i: Item) => toDay(i.endDate || i.startDate);

function firstOfMonth(n: number) {
	const d = fromDay(n);
	return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS);
}
/** Awal semester: Ganjil mulai Agustus, Genap mulai Februari. */
function semesterStart(n: number) {
	const d = fromDay(n);
	const y = d.getUTCFullYear();
	const m = d.getUTCMonth();
	const [sy, sm] = m >= 7 ? [y, 7] : m <= 0 ? [y - 1, 7] : [y, 1];
	return Math.floor(Date.UTC(sy, sm, 1) / DAY_MS);
}
function shiftMonth(n: number, by: number) {
	const d = fromDay(n);
	return Math.floor(
		Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + by, 1) / DAY_MS,
	);
}

type Bar = { item: Item; col: number; span: number; lane: number };

/** Susun kegiatan yang menyentuh satu pekan menjadi batang per jalur (lane). */
function layoutWeek(items: Item[], weekStart: number): Bar[] {
	const weekEnd = weekStart + 6;
	const inWeek = items
		.filter((i) => startOf(i) <= weekEnd && endOf(i) >= weekStart)
		.sort(
			(a, b) =>
				startOf(a) - startOf(b) ||
				endOf(b) - startOf(b) - (endOf(a) - startOf(a)),
		);
	const lanes: { from: number; to: number }[][] = [];
	const bars: Bar[] = [];
	for (const item of inWeek) {
		const from = Math.max(startOf(item), weekStart) - weekStart;
		const to = Math.min(endOf(item), weekEnd) - weekStart;
		let lane = lanes.findIndex((l) =>
			l.every((r) => to < r.from || from > r.to),
		);
		if (lane === -1) {
			lanes.push([]);
			lane = lanes.length - 1;
		}
		lanes[lane].push({ from, to });
		bars.push({ item, col: from, span: to - from + 1, lane });
	}
	return bars;
}

function rangeText(i: Item) {
	return i.endDate && i.endDate !== i.startDate
		? `${formatTanggal(i.startDate)} – ${formatTanggal(i.endDate)}`
		: formatTanggal(i.startDate);
}

/** Kalender akademik angkatan mahasiswa (P6), hanya baca. Diisi Bagian Akademik. */
export function KalenderAkademik() {
	const [items, setItems] = useState<Item[] | null>(null);
	const [view, setView] = useState<View>("bulan");
	const today = useMemo(
		() =>
			toDay(
				new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
			),
		[],
	);
	const [cursor, setCursor] = useState(today);

	useEffect(() => {
		(async () => {
			try {
				const me = await getJson<{ cohort?: number }>("/mahasiswa/me");
				if (!me?.cohort) return setItems([]);
				const list = await getJson<{ id: number; status: string }[]>(
					`/academic-calendars?cohort=${me.cohort}`,
				);
				const cal = list?.find((c) => c.status === "active");
				if (!cal) return setItems([]);
				const detail = await getJson<{
					periods?: (Item & { id: number })[];
					events?: (Item & { id: number })[];
				}>(`/academic-calendars/${cal.id}`);
				const rows = [
					...(detail?.periods ?? []).map((p) => ({ ...p, key: `p-${p.id}` })),
					...(detail?.events ?? []).map((e) => ({ ...e, key: `e-${e.id}` })),
				].sort((x, y) => x.startDate.localeCompare(y.startDate));
				setItems(rows);
			} catch {
				setItems([]);
			}
		})();
	}, []);

	if (items === null) return null;

	const onDay = (n: number) =>
		items.filter((i) => startOf(i) <= n && endOf(i) >= n);

	const move = (dir: -1 | 1) => {
		if (view === "semester")
			setCursor(shiftMonth(semesterStart(cursor), dir * 6));
		else if (view === "bulan") setCursor(shiftMonth(cursor, dir));
		else setCursor(cursor + dir * (view === "minggu" ? 7 : 1));
	};
	const semTitle = () => {
		const d = fromDay(semesterStart(cursor));
		const y = d.getUTCFullYear();
		return d.getUTCMonth() === 7
			? `Semester Ganjil ${y}/${y + 1}`
			: `Semester Genap ${y - 1}/${y}`;
	};
	const title =
		view === "semester"
			? semTitle()
			: view === "bulan"
				? label(cursor, { month: "long", year: "numeric" })
				: view === "minggu"
					? `${label(mondayOf(cursor), { day: "numeric", month: "short" })} – ${label(mondayOf(cursor) + 6, { day: "numeric", month: "short", year: "numeric" })}`
					: label(cursor, {
							weekday: "long",
							day: "numeric",
							month: "long",
							year: "numeric",
						});

	// ---------- Satu baris kegiatan (dipakai Hari, Minggu ponsel, dan panel Bulan) ----------
	const itemRow = (i: Item, day: number) => {
		const total = endOf(i) - startOf(i) + 1;
		const note =
			total > 1
				? day === startOf(i)
					? "Mulai hari ini"
					: day === endOf(i)
						? "Berakhir hari ini"
						: `Hari ke-${day - startOf(i) + 1} dari ${total}`
				: "Satu hari";
		return (
			<li key={i.key} className="border-l-2 border-[#0517B0]/50 py-2 pl-3">
				<p className="text-sm font-medium text-slate-900 break-words">
					{i.title}
				</p>
				<p className="text-sm text-slate-600">{rangeText(i)}</p>
				<p className="text-xs text-slate-500">{note}</p>
			</li>
		);
	};
	const dayList = (n: number) => {
		const list = onDay(n);
		return list.length === 0 ? (
			<p className="border-l-2 border-slate-200 py-2 pl-3 text-sm text-slate-700">
				Tidak ada kegiatan.
			</p>
		) : (
			<ul className="space-y-2">{list.map((i) => itemRow(i, n))}</ul>
		);
	};

	const dateButton = (n: number, extra = "") => {
		const isToday = n === today;
		const selected = n === cursor;
		return (
			<button
				type="button"
				onClick={() => setCursor(n)}
				aria-label={label(n, {
					weekday: "long",
					day: "numeric",
					month: "long",
				})}
				aria-current={isToday ? "date" : undefined}
				className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 ${
					isToday
						? "bg-[#0517B0] font-semibold text-white"
						: selected
							? "bg-[#0517B0]/10 font-semibold text-[#0517B0]"
							: "text-slate-900 hover:bg-slate-100"
				} ${extra}`}
			>
				{fromDay(n).getUTCDate()}
			</button>
		);
	};

	// ---------- Bulan ----------
	const monthView = () => {
		const first = firstOfMonth(cursor);
		const month = fromDay(first).getUTCMonth();
		const last = shiftMonth(first, 1) - 1;
		const weeks: number[] = [];
		for (let w = mondayOf(first); w <= last; w += 7) weeks.push(w);
		return (
			<div>
				<div className="grid grid-cols-7 border-b border-slate-200 text-center text-xs text-slate-500">
					{DAY_SHORT.map((d) => (
						<span key={d} className="py-2">
							{d}
						</span>
					))}
				</div>
				{weeks.map((ws) => {
					const bars = layoutWeek(items, ws);
					const shown = bars.filter((b) => b.lane < MAX_LANES);
					const hidden = Array.from(
						{ length: 7 },
						(_, c) =>
							bars.filter(
								(b) => b.lane >= MAX_LANES && c >= b.col && c < b.col + b.span,
							).length,
					);
					return (
						<div key={ws} className="relative border-b border-slate-200">
							<div className="grid grid-cols-7">
								{Array.from({ length: 7 }, (_, c) => {
									const n = ws + c;
									const outside = fromDay(n).getUTCMonth() !== month;
									return (
										<div
											key={n}
											className={`flex min-h-12 flex-col items-center border-l border-slate-100 pt-1 first:border-l-0 sm:min-h-36 sm:items-start sm:pl-1 ${outside ? "opacity-40" : ""}`}
										>
											{dateButton(n)}
											{onDay(n).length > 0 && (
												<span
													className="mt-1 h-1.5 w-1.5 rounded-full bg-[#0517B0] sm:hidden"
													aria-hidden
												/>
											)}
											{hidden[c] > 0 && (
												<span className="mt-auto hidden pb-1 pl-1 text-xs text-slate-500 sm:block">
													+{hidden[c]} lagi
												</span>
											)}
										</div>
									);
								})}
							</div>
							<div className="pointer-events-none absolute inset-x-0 top-9 hidden grid-cols-7 gap-y-0.5 px-0.5 sm:grid">
								{shown.map((b) => (
									<span
										key={`${b.item.key}-${b.lane}`}
										title={b.item.title}
										style={{
											gridColumn: `${b.col + 1} / span ${b.span}`,
											gridRow: b.lane + 1,
										}}
										className="truncate rounded-sm border-l-2 border-[#0517B0] bg-[#0517B0]/10 px-1.5 text-xs leading-5 text-slate-900"
									>
										{b.item.title}
									</span>
								))}
							</div>
						</div>
					);
				})}
			</div>
		);
	};

	// ---------- Semester: daftar kegiatan per bulan ----------
	const semesterView = () => {
		const start = semesterStart(cursor);
		return (
			<div className="space-y-6">
				{Array.from({ length: 6 }, (_, k) => {
					const first = shiftMonth(start, k);
					const last = shiftMonth(first, 1) - 1;
					// Tiap kegiatan tampil sekali, di bulan pertamanya dalam semester ini.
					const list = items.filter(
						(i) =>
							endOf(i) >= start &&
							Math.max(startOf(i), start) >= first &&
							Math.max(startOf(i), start) <= last,
					);
					return (
						<section key={first} className="space-y-2">
							<h3 className="text-sm font-semibold capitalize text-slate-900">
								{label(first, { month: "long", year: "numeric" })}
							</h3>
							{list.length === 0 ? (
								<p className="border-l-2 border-slate-200 py-2 pl-3 text-sm text-slate-700">
									Tidak ada kegiatan.
								</p>
							) : (
								<ul className="zebra">
									{list.map((i) => (
										<li
											key={i.key}
											className="border-l-2 border-[#0517B0]/50 px-3 py-2"
										>
											<p className="text-sm font-medium text-slate-900 break-words">
												{i.title}
											</p>
											<p className="text-sm text-slate-600">{rangeText(i)}</p>
										</li>
									))}
								</ul>
							)}
						</section>
					);
				})}
			</div>
		);
	};

	// ---------- Minggu ----------
	const weekView = () => {
		const ws = mondayOf(cursor);
		const bars = layoutWeek(items, ws);
		const lanes = bars.reduce((m, b) => Math.max(m, b.lane + 1), 0);
		return (
			<>
				<div className="hidden sm:block">
					<div className="grid grid-cols-7 border-b border-slate-200 text-center">
						{Array.from({ length: 7 }, (_, c) => (
							<div key={c} className="py-2">
								<p className="text-xs text-slate-500">{DAY_SHORT[c]}</p>
								{dateButton(ws + c)}
							</div>
						))}
					</div>
					<div
						className="relative grid grid-cols-7 gap-y-1 border-b border-slate-200 py-2"
						style={{ minHeight: `${Math.max(lanes, 3) * 28 + 16}px` }}
					>
						{Array.from({ length: 7 }, (_, c) => (
							<span
								key={c}
								className="pointer-events-none absolute inset-y-0 border-l border-slate-100 first:border-l-0"
								style={{ left: `${(c / 7) * 100}%` }}
								aria-hidden
							/>
						))}
						{bars.map((b) => (
							<span
								key={`${b.item.key}-${b.lane}`}
								title={b.item.title}
								style={{
									gridColumn: `${b.col + 1} / span ${b.span}`,
									gridRow: b.lane + 1,
								}}
								className="z-10 mx-0.5 truncate rounded-sm border-l-2 border-[#0517B0] bg-[#0517B0]/10 px-1.5 text-sm leading-6 text-slate-900"
							>
								{b.item.title}
							</span>
						))}
						{bars.length === 0 && (
							<p className="col-span-7 self-center text-center text-sm text-slate-600">
								Tidak ada kegiatan pekan ini.
							</p>
						)}
					</div>
				</div>
				<ul className="divide-y divide-slate-200 border-y border-slate-200 sm:hidden">
					{Array.from({ length: 7 }, (_, c) => {
						const n = ws + c;
						const list = onDay(n);
						return (
							<li key={n} className="flex gap-3 py-3">
								<span className="w-10 shrink-0 text-center">
									<span className="block text-xs text-slate-500">
										{DAY_SHORT[c]}
									</span>
									{dateButton(n)}
								</span>
								<span className="min-w-0 flex-1">
									{list.length === 0 ? (
										<span className="text-sm text-slate-500">
											Tidak ada kegiatan.
										</span>
									) : (
										<ul className="space-y-2">
											{list.map((i) => itemRow(i, n))}
										</ul>
									)}
								</span>
							</li>
						);
					})}
				</ul>
			</>
		);
	};

	return (
		<section aria-labelledby="kalender" className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 id="kalender" className="text-base font-semibold text-slate-900">
					Kalender akademik
				</h2>
				<fieldset className="m-0 inline-flex min-w-0 rounded-lg border border-slate-200 bg-white p-0.5">
					<legend className="sr-only">Tampilan kalender</legend>
					{VIEWS.map((v) => (
						<button
							key={v.id}
							type="button"
							aria-pressed={view === v.id}
							onClick={() => setView(v.id)}
							className={`min-h-10 rounded-md px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 ${
								view === v.id
									? "bg-[#0517B0]/10 text-[#0517B0]"
									: "text-slate-600 hover:text-slate-900"
							}`}
						>
							{v.label}
						</button>
					))}
				</fieldset>
			</div>

			{items.length === 0 ? (
				<p className="border-l-2 border-slate-200 py-2 pl-4 text-sm text-slate-700">
					Kalender akademik angkatan Anda belum diterbitkan Bagian Akademik.
				</p>
			) : (
				<>
					<div className="flex items-center justify-between gap-2">
						<p className="text-lg font-semibold capitalize text-slate-900">
							{title}
						</p>
						<div className="flex items-center gap-1">
							<button
								type="button"
								onClick={() => move(-1)}
								aria-label="Sebelumnya"
								className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
							>
								<ChevronLeft className="h-5 w-5" aria-hidden />
							</button>
							<button
								type="button"
								onClick={() => setCursor(today)}
								className="min-h-11 whitespace-nowrap rounded-lg px-2 text-sm font-medium text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
							>
								Hari ini
							</button>
							<button
								type="button"
								onClick={() => move(1)}
								aria-label="Berikutnya"
								className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
							>
								<ChevronRight className="h-5 w-5" aria-hidden />
							</button>
						</div>
					</div>

					{view === "semester" && semesterView()}
					{view === "bulan" && monthView()}
					{view === "minggu" && weekView()}
					{view === "hari" && dayList(cursor)}

					{view === "bulan" && (
						<div className="space-y-2">
							<h3 className="text-sm font-medium text-slate-900">
								{label(cursor, {
									weekday: "long",
									day: "numeric",
									month: "long",
								})}
							</h3>
							{dayList(cursor)}
						</div>
					)}
				</>
			)}
		</section>
	);
}
