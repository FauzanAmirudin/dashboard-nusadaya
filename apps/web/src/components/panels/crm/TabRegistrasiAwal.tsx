"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { API_URL as DEFAULT_API_URL, getToken } from "@/lib/eden";
import { formatReferralCategory } from "@/lib/referral";
import { formatRupiah } from "@/utils/format";

interface TabRegistrasiAwalProps {
	studentId: number;
	crmState: any;
	canEdit?: boolean;
	onUpdate?: () => void;
	API_URL?: string;
}

const FOLLOW_UP_OPTIONS = [
	{
		value: "Belum Dihubungi",
		label: "Belum Dihubungi",
		color: "text-slate-600 bg-slate-100",
	},
	{
		value: "Sudah Dihubungi",
		label: "Sudah Dihubungi",
		color: "text-blue-700 bg-blue-50",
	},
	{
		value: "Tertarik",
		label: "Tertarik",
		color: "text-emerald-700 bg-emerald-50",
	},
	{
		value: "Tidak Tertarik",
		label: "Tidak Tertarik",
		color: "text-rose-700 bg-rose-50",
	},
];

export function TabRegistrasiAwal({
	studentId,
	crmState,
	canEdit = false,
	onUpdate,
	API_URL = DEFAULT_API_URL,
}: TabRegistrasiAwalProps) {
	const [friendContacts, setFriendContacts] = useState<any[]>([]);
	const [isLoadingFriends, setIsLoadingFriends] = useState(true);
	const [updatingContactId, setUpdatingContactId] = useState<number | null>(
		null,
	);

	const fetchFriends = async () => {
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/friend-contacts`,
				{
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (res.ok) {
				const json = await res.json();
				if (json.success) {
					setFriendContacts(json.data || []);
				}
			}
		} catch (e) {
			console.error("Gagal memuat kontak kawan", e);
		} finally {
			setIsLoadingFriends(false);
		}
	};

	useEffect(() => {
		fetchFriends();
	}, [studentId]);

	const handleUpdateFollowUp = async (contactId: number, status: string) => {
		setUpdatingContactId(contactId);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/friend-contacts/${contactId}`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ followUpStatus: status }),
				},
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Status follow-up berhasil diperbarui");
				setFriendContacts((prev) =>
					prev.map((c) =>
						c.id === contactId ? { ...c, followUpStatus: status } : c,
					),
				);
			} else {
				toast.error(json.message || "Gagal memperbarui status follow-up");
			}
		} catch (e) {
			toast.error("Terjadi kesalahan sistem saat memperbarui status");
		} finally {
			setUpdatingContactId(null);
		}
	};

	const finance = crmState?.finance;
	const pmb = crmState?.pmb;
	const pmbChecks = [
		{ label: "Formulir masuk", done: pmb?.formReceived },
		{ label: "Input data awal", done: pmb?.dataInputted },
		{ label: "Follow up awal", done: pmb?.initialFollowUp },
	];
	const referral = [
		{
			label: "Kategori referral",
			value: pmb?.referralCategory
				? formatReferralCategory(pmb.referralCategory)
				: pmb?.rekomendasi,
		},
		{ label: "Institusi / sekolah", value: pmb?.referralInstitutionName },
		{
			label: "PIC referral",
			value: pmb?.referralContactName || pmb?.roReferral || pmb?.koordinator,
		},
	];

	const doneCount = pmbChecks.filter((c) => c.done).length;
	const summary =
		"flex min-h-11 cursor-pointer items-center text-sm font-semibold text-[#0517B0] outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 rounded-sm";

	return (
		<div className="space-y-4">
			{/* Pelunasan registrasi (sinkron Finance) */}
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
				<div className="flex items-start justify-between gap-3">
					<h3 className="text-base font-bold text-slate-900">
						Pelunasan Registrasi
					</h3>
					<span
						className={`text-sm font-semibold ${finance?.registrasiStatus ? "text-emerald-700" : "text-rose-700"}`}
					>
						{finance?.registrasiStatus ? "Lunas" : "Belum lunas"}
					</span>
				</div>
				<dl className="grid grid-cols-2 gap-4">
					<div>
						<dt className="text-xs text-slate-500">Nominal</dt>
						<dd className="mt-0.5 text-base font-bold text-slate-900">
							{formatRupiah(finance?.registrasiNominal || 0)}
						</dd>
					</div>
					<div>
						<dt className="text-xs text-slate-500">Tanggal bayar</dt>
						<dd className="mt-0.5 text-sm font-semibold text-slate-900">
							{finance?.registrasiPaidDate
								? new Date(finance.registrasiPaidDate).toLocaleDateString(
										"id-ID",
										{ day: "numeric", month: "long", year: "numeric" },
									)
								: "Belum dibayar"}
						</dd>
					</div>
				</dl>
				<details>
					<summary className={summary}>Bukti pembayaran</summary>
					<p className="mb-1.5 text-xs text-slate-500">PDF, dikelola Finance</p>
					<DocumentUpload
						studentId={studentId}
						panel="finance"
						documentKey="registrasi"
						canEdit={false}
					/>
				</details>
			</section>

			{/* Berkas PMB: ringkas; rincian & referral di accordion */}
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
				<div className="flex items-start justify-between gap-3">
					<div>
						<h3 className="text-base font-bold text-slate-900">
							Berkas Pendaftaran
						</h3>
						<p className="mt-0.5 text-sm text-slate-500">
							{doneCount} dari {pmbChecks.length} tahap selesai
						</p>
					</div>
					<span
						className={`text-sm font-semibold ${pmb?.isAcc ? "text-[#0517B0]" : "text-slate-500"}`}
					>
						{pmb?.isAcc ? "ACC PMB" : "Belum ACC PMB"}
					</span>
				</div>
				<details>
					<summary className={summary}>Rincian tahap & asal referral</summary>
					<ul className="grid gap-x-6 sm:grid-cols-3">
						{pmbChecks.map((c) => (
							<li
								key={c.label}
								className="flex items-center justify-between gap-2 py-2 text-sm"
							>
								<span className="text-slate-800">{c.label}</span>
								<span
									className={
										c.done ? "font-semibold text-emerald-700" : "text-slate-400"
									}
								>
									{c.done ? "Selesai" : "Belum"}
								</span>
							</li>
						))}
					</ul>
					<dl className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
						{referral.map((r) => (
							<div key={r.label} className="min-w-0">
								<dt className="text-xs text-slate-500">{r.label}</dt>
								<dd className="mt-0.5 text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
									{r.value || "-"}
								</dd>
							</div>
						))}
						<div className="min-w-0">
							<dt className="text-xs text-slate-500">WhatsApp PIC</dt>
							<dd className="mt-0.5 text-sm">
								{pmb?.referralContactPhone ? (
									<a
										href={`https://wa.me/${pmb.referralContactPhone.replace(/[^0-9]/g, "")}`}
										target="_blank"
										rel="noreferrer"
										className="font-medium text-[#0517B0] hover:underline"
									>
										{pmb.referralContactPhone}
									</a>
								) : (
									"-"
								)}
							</dd>
						</div>
					</dl>
				</details>
			</section>

			{/* Kontak teman prospek (follow-up CRM) */}
			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="p-4 sm:p-6">
					<h3 className="text-base font-bold text-slate-900">
						Kontak Teman Prospek ({friendContacts.length})
					</h3>
				</div>
				{isLoadingFriends ? (
					<div className="flex items-center justify-center gap-2 border-t border-slate-200 p-4 text-sm text-slate-500">
						<Loader2 className="w-4 h-4 animate-spin text-[#0517B0]" />
						Memuat kontak...
					</div>
				) : friendContacts.length === 0 ? (
					<p className="border-t border-slate-200 p-4 text-sm text-slate-500 sm:px-6">
						Belum ada kontak teman yang tercatat.
					</p>
				) : (
					<ul className="divide-y divide-slate-100 border-t border-slate-200">
						{friendContacts.map((contact, index) => {
							const isUpdating = updatingContactId === contact.id;
							const cleanPhone = contact.phone
								? contact.phone.replace(/[^0-9]/g, "")
								: "";
							return (
								<li
									key={contact.id || index}
									className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
								>
									<div className="min-w-0">
										<p className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
											{contact.name || "-"}
										</p>
										<p className="mt-0.5 text-xs text-slate-500 [overflow-wrap:anywhere]">
											{contact.schoolOrRelation || "-"}
											{contact.phone && (
												<>
													{" · "}
													<a
														href={`https://wa.me/${cleanPhone}`}
														target="_blank"
														rel="noreferrer"
														className="font-mono text-[#0517B0] hover:underline"
													>
														{contact.phone}
													</a>
												</>
											)}
										</p>
									</div>
									<div className="flex items-center gap-2">
										<Select
											value={contact.followUpStatus || "Belum Dihubungi"}
											onValueChange={(val) =>
												handleUpdateFollowUp(contact.id, val)
											}
											disabled={isUpdating}
										>
											<SelectTrigger className="h-11 w-full sm:w-44 text-sm bg-white border-slate-200">
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												{FOLLOW_UP_OPTIONS.map((opt) => (
													<SelectItem key={opt.value} value={opt.value}>
														{opt.label}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
										{isUpdating && (
											<Loader2 className="w-4 h-4 animate-spin text-[#0517B0]" />
										)}
									</div>
								</li>
							);
						})}
					</ul>
				)}
			</section>
		</div>
	);
}
