"use client";

import { useEffect, useState } from "react";
import { PanelStatusBadge } from "@/components/ui/PanelStatusBadge";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/eden";
import {
	calculateOverallStatus,
	normalizeStatus,
	type PanelStatusType,
	ringkasDivisi,
} from "@/utils/status";

interface PanelSummary {
	id: string;
	name: string;
	completed: number;
	total: number;
	status: PanelStatusType | string;
	isAcc?: boolean;
}

interface IncompleteIndicator {
	panel: string;
	name: string;
	status: PanelStatusType | string;
	link: string;
}

interface StatusData {
	overallStatus: PanelStatusType | string;
	totalCompleted: number;
	totalIndicators: number;
	panels: PanelSummary[];
	incompleteIndicators: IncompleteIndicator[];
}

export function StatusPanel({
	studentId,
	onNavigate,
	canNavigate,
}: {
	studentId: number;
	onNavigate?: (tab: string) => void;
	/** Tombol "Perbarui" hanya tampil bila pengguna boleh membuka tab tujuannya. */
	canNavigate?: (tab: string) => boolean;
}) {
	const [data, setData] = useState<StatusData | null>(null);
	const [isLoading, setIsLoading] = useState(true);

	const fetchStatus = async () => {
		setIsLoading(true);
		const res = await api.students[studentId.toString()].progress.get();
		if (res.data?.success && res.data.data) {
			setData(res.data.data as unknown as StatusData);
		}
		setIsLoading(false);
	};

	useEffect(() => {
		fetchStatus();
	}, [studentId]);

	if (isLoading && !data) {
		return (
			<div className="p-8 text-center text-slate-500">
				Memuat status akhir...
			</div>
		);
	}

	if (!data) return null;

	const divisi = ringkasDivisi(data.panels);
	const overall = calculateOverallStatus(divisi);

	const statusConfig: Record<
		PanelStatusType,
		{ text: string; label: string; badge?: string; desc: string }
	> = {
		ACC: {
			text: "text-emerald-700",
			label: "Disetujui Seluruh Divisi",
			badge: "Disetujui",
			desc: "Seluruh tahapan dan dokumen telah disetujui oleh setiap divisi.",
		},
		AMAN: {
			text: "text-emerald-700",
			label: "Menunggu Persetujuan",
			desc: "Seluruh syarat telah terpenuhi dan menunggu persetujuan divisi.",
		},
		PROSES: {
			text: "text-amber-700",
			label: "Dalam Proses",
			desc: "Sebagian syarat telah terpenuhi dan sisanya sedang diselesaikan.",
		},
		BUTUH_PERHATIAN: {
			text: "text-rose-700",
			label: "Perlu Ditindaklanjuti",
			desc: "Sebagian besar syarat pada satu atau beberapa divisi belum terpenuhi.",
		},
	};

	const conf = statusConfig[overall];
	const pct =
		data.totalIndicators > 0
			? (data.totalCompleted / data.totalIndicators) * 100
			: 0;

	return (
		<div className="space-y-6">
			{/* Status keseluruhan */}
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
				<p className="text-sm text-slate-500">Status Akhir</p>
				<h2 className={`mt-0.5 text-xl font-bold sm:text-2xl ${conf.text}`}>
					{conf.label}
				</h2>
				<p className="mt-1 text-sm text-slate-600">{conf.desc}</p>
				<div className="mt-5 space-y-1.5">
					<div className="flex items-center justify-between text-sm">
						<span className="text-slate-600">
							Total Progres {divisi.length} Divisi
						</span>
						<span className="font-semibold text-slate-900">
							{data.totalCompleted} dari {data.totalIndicators} syarat
						</span>
					</div>
					<Progress
						value={pct}
						className="h-2 bg-slate-100"
						indicatorClassName="bg-[#0517B0]"
					/>
				</div>
			</section>

			{/* Ringkasan per divisi */}
			<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
				<h3 className="px-4 pt-4 text-base font-semibold text-slate-900 sm:px-6 sm:pt-6">
					Ringkasan per Divisi
				</h3>
				<ul className="mt-2 divide-y divide-slate-100">
					{divisi.map((panel) => {
						const { label, badge } = statusConfig[panel.status];
						return (
							<li
								key={panel.id}
								className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6"
							>
								<div className="min-w-0">
									<p className="text-sm font-medium text-slate-800">
										{panel.name}
									</p>
									<p className="text-xs text-slate-500">
										{panel.completed} dari {panel.total} syarat terpenuhi
									</p>
								</div>
								<PanelStatusBadge
									status={panel.status}
									label={badge ?? label}
									size="sm"
								/>
							</li>
						);
					})}
				</ul>
			</section>

			{/* Tindakan diperlukan */}
			<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
				<h3 className="px-4 pt-4 text-base font-semibold text-slate-900 sm:px-6 sm:pt-6">
					Tindakan Diperlukan
					<span className="ml-2 text-sm font-normal text-slate-500">
						{data.incompleteIndicators.length} syarat
					</span>
				</h3>
				{data.incompleteIndicators.length === 0 ? (
					<p className="px-4 py-6 text-sm text-slate-500 sm:px-6">
						Seluruh syarat telah terpenuhi.
					</p>
				) : (
					<ul className="mt-2 max-h-[400px] divide-y divide-slate-100 overflow-y-auto">
						{data.incompleteIndicators.map((ind) => (
							<li
								key={`${ind.panel}-${ind.name}`}
								className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6"
							>
								<div className="min-w-0">
									<p
										className={`text-sm font-medium ${
											normalizeStatus(ind.status) === "BUTUH_PERHATIAN"
												? "text-rose-700"
												: "text-slate-800"
										}`}
									>
										{ind.name}
									</p>
									<p className="text-xs text-slate-500">Divisi: {ind.panel}</p>
								</div>
								{onNavigate && (canNavigate?.(ind.link) ?? true) && (
									<button
										type="button"
										onClick={() => onNavigate(ind.link)}
										className="min-h-11 shrink-0 cursor-pointer rounded-md px-3 text-sm font-semibold text-[#0517B0] hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:min-h-9"
									>
										Perbarui
									</button>
								)}
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	);
}
