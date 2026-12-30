"use client";

import {
	type FinalDecisionData,
	formatTanggal,
	type KeputusanKey,
	keputusanConfig,
} from "./config";
import { Collapsible } from "./TaiwanChecks";

function LogText({ log }: { log: FinalDecisionData["logs"][number] }) {
	if (log.action === "DIRECTOR_APPROVED") {
		return <>Memberikan Persetujuan Direktur</>;
	}
	if (log.action === "DIRECTOR_APPROVAL_REVOKED") {
		return <span className="text-rose-700">Mencabut Persetujuan Direktur</span>;
	}
	const from =
		keputusanConfig[(log.details?.from as KeputusanKey) || "menunggu"];
	const to = keputusanConfig[(log.details?.to as KeputusanKey) || "menunggu"];
	return (
		<>
			<span className="text-slate-500">{from?.label || log.details?.from}</span>
			<span className="mx-1.5 text-slate-400">→</span>
			<span className={`font-semibold ${to?.text ?? "text-slate-700"}`}>
				{to?.label || log.details?.to}
			</span>
		</>
	);
}

export function DecisionHistory({ logs }: { logs: FinalDecisionData["logs"] }) {
	return (
		<Collapsible title="Riwayat Keputusan" summary={`${logs.length}`}>
			{logs.length === 0 ? (
				<p className="text-sm text-slate-500">Belum ada riwayat perubahan</p>
			) : (
				<ol className="max-h-[400px] divide-y divide-slate-100 overflow-y-auto">
					{logs.map((log) => (
						<li key={log.id} className="py-3 text-sm">
							<p className="text-xs text-slate-500">
								{formatTanggal(log.createdAt)} · {log.user?.fullName}
							</p>
							<p className="mt-0.5 text-slate-700">
								<LogText log={log} />
							</p>
						</li>
					))}
				</ol>
			)}
		</Collapsible>
	);
}
