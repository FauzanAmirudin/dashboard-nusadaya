import { attendanceStatusLabel } from "@/utils/attendance-status";
import type { ScheduleItem } from "./portal-types";

const TYPE_LABEL: Record<ScheduleItem["type"], string> = {
	kelas: "Kuliah",
	praktikum: "Praktikum",
	piket: "Piket",
};

/** Satu penanda status per baris: sudah absen / belum. */
export function attendanceText(item: ScheduleItem) {
	if (!item.attendance) return item.isToday ? "Belum absen" : null;
	if (item.attendance.verificationStatus === "pending_review") {
		return `${attendanceStatusLabel(item.attendance.status)}, menunggu diperiksa`;
	}
	if (item.attendance.verificationStatus === "rejected") {
		return `${attendanceStatusLabel(item.attendance.status)} ditolak`;
	}
	return attendanceStatusLabel(item.attendance.status);
}

export function ScheduleRow({
	item,
	action,
}: {
	item: ScheduleItem;
	action?: React.ReactNode;
}) {
	const status = attendanceText(item);
	return (
		<li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
			<div className="min-w-0">
				<p className="text-sm text-slate-500">
					{item.startTime
						? `${item.startTime}–${item.endTime ?? ""}`
						: "Jam belum diatur"}{" "}
					· {TYPE_LABEL[item.type]}
				</p>
				<p className="font-semibold text-slate-900 break-words">{item.title}</p>
				<p className="text-sm text-slate-600 break-words">
					{[item.room, item.lecturer].filter(Boolean).join(" · ")}
				</p>
				{status && (
					<p
						className={`mt-1 text-sm font-medium ${item.attendance ? "text-st-selesai-fg" : "text-slate-600"}`}
					>
						{status}
					</p>
				)}
			</div>
			{action}
		</li>
	);
}

export function JadwalHariIni({ items }: { items: ScheduleItem[] }) {
	if (items.length === 0) {
		return (
			<p className="border-l-2 border-slate-200 py-2 pl-4 text-sm text-slate-700">
				Tidak ada jadwal hari ini.
			</p>
		);
	}
	const next = items.find((i) => !i.attendance);
	return (
		<ul className="space-y-3">
			{items.map((item) => (
				<div
					key={item.key}
					className={`border-l-2 pl-4 ${item === next ? "border-st-info-solid" : "border-slate-200"}`}
				>
					{item === next && (
						<p className="pt-3 text-sm font-semibold text-st-info-fg">
							Berikutnya
						</p>
					)}
					<ScheduleRow item={item} />
				</div>
			))}
		</ul>
	);
}
