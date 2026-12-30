"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";

export interface AgencyReminder {
	rowKey: string;
	studentId: number;
	name: string;
	nim: string | null;
	termKey: "dp" | "pelunasan";
	termLabel: string;
	triggerLabel: string;
	reminderText: string | null;
}

export function AgencyRemindersCard({ queue }: { queue: AgencyReminder[] }) {
	if (queue.length === 0) return null;
	return (
		<Card className="overflow-hidden rounded-xl border-slate-200/90 bg-white shadow-2xs">
			<CardHeader className="gap-1 border-b border-slate-100 p-4 sm:p-6">
				<CardTitle className="text-base font-semibold text-slate-900">
					Pembayaran ke Agensi Mitra
				</CardTitle>
				<p className="text-xs text-slate-500">
					{queue.length} tertunggak · dipicu proses Divisi Magang, dicatat oleh
					Finance
				</p>
			</CardHeader>
			<CardContent className="overflow-x-auto p-0">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Mahasiswa</TableHead>
							<TableHead>Termin</TableHead>
							<TableHead>Pemicu</TableHead>
							<TableHead className="text-right">Aksi</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{queue.map((item) => (
							<TableRow key={item.rowKey}>
								<TableCell className="text-xs">
									<div className="font-semibold text-slate-900">
										{item.name}
									</div>
									<div className="font-mono text-[11px] text-slate-500">
										{item.nim || "Belum ada NIM"}
									</div>
								</TableCell>
								<TableCell className="text-xs text-slate-700">
									{item.termLabel}
								</TableCell>
								<TableCell className="text-xs text-slate-700">
									<div className="font-medium">{item.triggerLabel}</div>
									{item.reminderText && (
										<div className="text-[11px] text-slate-500">
											{item.reminderText}
										</div>
									)}
								</TableCell>
								<TableCell className="text-right">
									<Link
										href={`/dashboard/students/${item.studentId}?tab=finance`}
									>
										<Button
											size="sm"
											variant="outline"
											className="h-8 border-blue-200 text-xs font-semibold text-[#0517B0] hover:bg-blue-50"
										>
											Periksa
										</Button>
									</Link>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</CardContent>
		</Card>
	);
}
