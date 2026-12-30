"use client";

import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/store";

const labelClass = "text-sm font-semibold text-slate-900";
const btnH = "h-11 px-4 text-sm font-semibold sm:h-9";

interface DepartureDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	student: any | null;
	departureDate: string;
	onDepartureDateChange: (val: string) => void;
	directorNotes: string;
	onDirectorNotesChange: (val: string) => void;
	confidentialNotes: string;
	onConfidentialNotesChange: (val: string) => void;
	saving: boolean;
	onSave: (isApproved: boolean) => void;
}

export function DepartureDialog({
	open,
	onOpenChange,
	student,
	departureDate,
	onDepartureDateChange,
	directorNotes,
	onDirectorNotesChange,
	confidentialNotes,
	onConfidentialNotesChange,
	saving,
	onSave,
}: DepartureDialogProps) {
	// Server hanya menerima catatan rahasia dari superadmin.
	const canWriteConfidential = useAuthStore(
		(s) => s.user?.role === "superadmin",
	);
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-md p-4 sm:p-6">
				<DialogHeader>
					<DialogTitle className="text-lg font-bold text-slate-900">
						Atur Keberangkatan & SK Mahasiswa
					</DialogTitle>
					<DialogDescription className="text-sm text-slate-500">
						Atur jadwal terbang dan persetujuan direktur untuk{" "}
						<strong>{student?.student?.name}</strong>.
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-4 py-2">
					<div className="space-y-1.5">
						<Label htmlFor="departure-date" className={labelClass}>
							Tanggal Keberangkatan
						</Label>
						<Input
							id="departure-date"
							type="date"
							value={departureDate}
							onChange={(e) => onDepartureDateChange(e.target.value)}
							className="h-11 text-sm sm:h-10"
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="director-notes" className={labelClass}>
							Catatan Direktur (Akan tampil pada SK)
						</Label>
						<Textarea
							id="director-notes"
							placeholder="Catatan resmi persetujuan direktur..."
							value={directorNotes}
							onChange={(e) => onDirectorNotesChange(e.target.value)}
							className="min-h-[70px] text-sm"
						/>
					</div>
					{canWriteConfidential && (
						<div className="space-y-1.5">
							<Label htmlFor="confidential-notes" className={labelClass}>
								Catatan Rahasia (Hanya Internal)
							</Label>
							<Textarea
								id="confidential-notes"
								placeholder="Catatan khusus internal manajemen..."
								value={confidentialNotes}
								onChange={(e) => onConfidentialNotesChange(e.target.value)}
								className="min-h-[60px] text-sm"
							/>
						</div>
					)}
				</div>
				<DialogFooter className="gap-2">
					<Button
						variant="outline"
						onClick={() => onOpenChange(false)}
						className={btnH}
					>
						Tutup
					</Button>
					{student?.decision?.isApprovedByDirector && (
						<Button
							variant="outline"
							onClick={() => onSave(false)}
							disabled={saving}
							className={`${btnH} border-rose-200 text-rose-700 hover:bg-rose-50`}
						>
							Cabut ACC
						</Button>
					)}
					<Button
						onClick={() => onSave(true)}
						disabled={saving}
						className={`${btnH} bg-[#0517B0] text-white hover:bg-blue-800`}
					>
						{saving ? "Menyimpan..." : "Setujui & Simpan"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
