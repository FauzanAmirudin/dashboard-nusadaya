"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";
import { statusKategori } from "@/utils/status-kategori";

/**
 * Pengajuan cuti, aktif kembali & mengundurkan diri oleh mahasiswa
 * (AKD-181, 186, 193 · prototipe Bab 17–18).
 */

type RequestType = "cuti" | "aktif_kembali" | "mengundurkan_diri";

type StatusRequest = {
	id: number;
	type: RequestType | "dropout";
	status: string;
	reason: string;
	semesters: number | null;
	fee: number | null;
	paRecommendation: string | null;
	decisionNote: string | null;
	createdAt: string;
};

const TYPE_LABEL: Record<string, string> = {
	cuti: "Cuti",
	aktif_kembali: "Aktif kembali",
	mengundurkan_diri: "Mengundurkan diri",
	dropout: "DO",
};

const STATUS_LABEL: Record<string, string> = {
	menunggu_pa: "Menunggu pertimbangan PA",
	menunggu_akademik: "Menunggu keputusan Akademik",
	menunggu_direksi: "Menunggu keputusan Direksi",
	disetujui: "Disetujui",
	ditolak: "Ditolak",
};

async function call(path: string, init?: RequestInit) {
	const res = await fetch(`${API_URL}/mahasiswa${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${getToken()}`,
		},
		cache: "no-store",
	});
	const json = await res.json().catch(() => ({}));
	return { ok: res.ok && json?.success, json };
}

export function PengajuanStatus() {
	const [studentStatus, setStudentStatus] = useState<string | undefined>();
	const [requests, setRequests] = useState<StatusRequest[]>([]);
	const [type, setType] = useState<RequestType | null>(null);
	const [reason, setReason] = useState("");
	const [semesters, setSemesters] = useState("1");
	const [parentConsent, setParentConsent] = useState("");
	const [saving, setSaving] = useState(false);

	const load = async () => {
		const [reqRes, meRes] = await Promise.all([
			call("/status-requests"),
			call("/me"),
		]);
		if (reqRes.ok) setRequests(reqRes.json.data || []);
		if (meRes.ok) setStudentStatus(meRes.json.data?.studentStatus);
	};

	useEffect(() => {
		load();
	}, []);

	const submit = async () => {
		if (!type) return;
		setSaving(true);
		const { ok, json } = await call("/status-requests", {
			method: "POST",
			body: JSON.stringify({
				type,
				reason,
				semesters: type === "cuti" ? Number(semesters) : undefined,
				parentConsent: type === "mengundurkan_diri" ? parentConsent : undefined,
			}),
		});
		setSaving(false);
		if (!ok) {
			toast.error(json?.message || "Pengajuan belum terkirim");
			return;
		}
		toast.success("Pengajuan terkirim");
		setType(null);
		setReason("");
		setParentConsent("");
		load();
	};

	const isCuti = studentStatus === "cuti";
	const options: { key: RequestType; label: string; hint: string }[] = isCuti
		? [
				{
					key: "aktif_kembali",
					label: "Ajukan aktif kembali",
					hint: "Ajukan sebelum masa KRS berikutnya dibuka.",
				},
			]
		: [
				{
					key: "cuti",
					label: "Ajukan cuti",
					hint: "Maksimal 2 semester selama kuliah, tidak bisa di Semester 1, dan diajukan sebelum masa KRS dibuka.",
				},
				{
					key: "mengundurkan_diri",
					label: "Ajukan mengundurkan diri",
					hint: "Perlu persetujuan orang tua/wali dan bebas tanggungan. Biaya yang sudah dibayar tidak dikembalikan.",
				},
			];

	return (
		<section aria-labelledby="pengajuan-heading" className="space-y-3">
			<div>
				<h2
					id="pengajuan-heading"
					className="text-base font-semibold text-slate-900"
				>
					Pengajuan status kuliah
				</h2>
				<p className="text-sm text-slate-500">
					{isCuti
						? "Anda sedang cuti: tidak mengisi KRS dan tidak ikut kelas. Data tetap bisa dilihat."
						: "Diproses PA, Bagian Akademik, lalu Direksi."}
				</p>
			</div>

			{requests.length > 0 && (
				<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
					{requests.map((r) => {
						return (
							<li key={r.id} className="py-3 text-sm">
								<div className="flex flex-wrap justify-between gap-2">
									<span className="font-medium text-slate-900">
										{TYPE_LABEL[r.type]}
										{r.semesters ? ` · ${r.semesters} semester` : ""}
									</span>
									<StatusBadge kategori={statusKategori("pengajuan", r.status)}>
										{STATUS_LABEL[r.status] ?? r.status}
									</StatusBadge>
								</div>
								<p className="text-slate-600 break-words">{r.reason}</p>
								{r.fee ? (
									<p className="text-slate-600">
										Biaya cuti: Rp {r.fee.toLocaleString("id-ID")}
									</p>
								) : null}
								{r.decisionNote && (
									<p className="text-slate-600 break-words">
										Catatan: {r.decisionNote}
									</p>
								)}
							</li>
						);
					})}
				</ul>
			)}

			{type ? (
				<div className="space-y-3">
					<p className="text-sm font-medium text-slate-900">
						{options.find((o) => o.key === type)?.label}
					</p>
					{type === "cuti" && (
						<div className="space-y-1.5">
							<Label htmlFor="leaveSemesters">Lama cuti (semester)</Label>
							<Input
								id="leaveSemesters"
								type="number"
								min={1}
								max={2}
								value={semesters}
								onChange={(e) => setSemesters(e.target.value)}
								className="h-11 w-32"
							/>
						</div>
					)}
					<div className="space-y-1.5">
						<Label htmlFor="requestReason">Alasan</Label>
						<Textarea
							id="requestReason"
							value={reason}
							onChange={(e) => setReason(e.target.value)}
							className="min-h-20"
						/>
					</div>
					{type === "mengundurkan_diri" && (
						<div className="space-y-1.5">
							<Label htmlFor="parentConsent">
								Orang tua/wali yang menyetujui
							</Label>
							<Input
								id="parentConsent"
								placeholder="Contoh: Bapak Budi (ayah)"
								value={parentConsent}
								onChange={(e) => setParentConsent(e.target.value)}
								className="h-11"
							/>
						</div>
					)}
					<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
						<Button
							variant="outline"
							onClick={() => setType(null)}
							className="h-11"
						>
							Batal
						</Button>
						<Button
							onClick={submit}
							disabled={saving || !reason.trim()}
							className="h-11 bg-[#0517B0] text-white hover:bg-[#04128A]"
						>
							{saving ? "Mengirim..." : "Kirim pengajuan"}
						</Button>
					</div>
				</div>
			) : (
				<details className="group border-y border-slate-200">
					<summary className="zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0517B0]/30">
						{isCuti
							? "Ajukan aktif kembali"
							: "Ajukan cuti atau mengundurkan diri"}
						<ChevronDown
							className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
							aria-hidden
						/>
					</summary>
					<div className="zebra">
						{options.map((o) => (
							<div
								key={o.key}
								className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
							>
								<p className="text-sm text-slate-600">{o.hint}</p>
								<Button
									variant="outline"
									onClick={() => setType(o.key)}
									className="h-11 w-full shrink-0 sm:w-56"
								>
									{o.label}
								</Button>
							</div>
						))}
					</div>
				</details>
			)}
		</section>
	);
}
