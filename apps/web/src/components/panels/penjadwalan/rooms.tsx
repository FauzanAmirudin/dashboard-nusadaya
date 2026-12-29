"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/eden";

export type RoomKind = "kelas" | "lab" | "piket";
export type Room = { id: number; name: string; kind: RoomKind };

export const ROOM_KIND_LABEL: Record<RoomKind, string> = {
	kelas: "Ruang kelas",
	lab: "Lab",
	piket: "Area piket",
};

const ROOMS_KEY = ["scheduling", "rooms"];

/** Data master ruangan (tabel duty_areas). Dipakai semua dialog jadwal. */
export function useRooms() {
	return useQuery({
		queryKey: ROOMS_KEY,
		queryFn: async (): Promise<Room[]> => {
			const { data, error } = await (api as any).scheduling["duty-areas"].get();
			if (error || !data?.success) throw new Error("Gagal memuat ruangan");
			return data.data || [];
		},
		staleTime: 60_000,
	});
}

/** Nama ruangan dengan jenis tertentu, ditambah nilai lama agar jadwal lama tetap terbaca. */
export function roomNames(rooms: Room[], kinds: RoomKind[], current?: string) {
	// urut sesuai urutan jenis yang diminta
	const names = kinds.flatMap((k) =>
		rooms.filter((r) => r.kind === k).map((r) => r.name),
	);
	if (current?.trim() && !names.includes(current.trim()))
		names.push(current.trim());
	return names;
}

/** AKD-050: Akademik/superadmin menambah, mengubah nama, dan menghapus ruangan. */
export function KelolaRuanganDialog({
	open,
	onClose,
}: {
	open: boolean;
	onClose: () => void;
}) {
	const queryClient = useQueryClient();
	const { data: rooms = [] } = useRooms();
	const [newName, setNewName] = useState("");
	const [newKind, setNewKind] = useState<RoomKind>("kelas");
	const [drafts, setDrafts] = useState<Record<number, string>>({});
	const [busy, setBusy] = useState(false);

	const run = async (action: () => Promise<any>, okMessage: string) => {
		setBusy(true);
		try {
			const res = await action();
			if (res?.error || res?.data?.success === false) {
				toast.error(
					res?.data?.message || res?.error?.value?.message || "Gagal menyimpan",
				);
				return false;
			}
			toast.success(okMessage);
			await queryClient.invalidateQueries({ queryKey: ROOMS_KEY });
			return true;
		} catch {
			toast.error("Kesalahan jaringan");
			return false;
		} finally {
			setBusy(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={(o) => !o && onClose()}>
			<DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl sm:max-w-lg sm:p-6">
				<DialogHeader>
					<DialogTitle className="text-lg font-semibold text-slate-900">
						Kelola ruangan
					</DialogTitle>
				</DialogHeader>
				<p className="text-xs text-slate-500">
					Jadwal yang sudah dibuat tetap memakai nama ruangan lamanya.
				</p>
				<div className="flex flex-col gap-2 sm:flex-row">
					<Input
						id="roomNew"
						value={newName}
						onChange={(e) => setNewName(e.target.value)}
						placeholder="Nama ruangan baru"
						className="h-11 rounded-xl text-sm sm:h-10"
					/>
					<div className="flex gap-2">
						<Select
							value={newKind}
							onValueChange={(v) => setNewKind((v as RoomKind) || "kelas")}
						>
							<SelectTrigger
								aria-label="Jenis ruangan"
								className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:w-36 sm:data-[size=default]:h-10"
							>
								<SelectValue>{ROOM_KIND_LABEL[newKind]}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{(Object.keys(ROOM_KIND_LABEL) as RoomKind[]).map((k) => (
									<SelectItem key={k} value={k}>
										{ROOM_KIND_LABEL[k]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Button
							className="h-11 rounded-xl bg-[#0517B0] text-white hover:bg-[#0517B0]/90 sm:h-10"
							disabled={busy || !newName.trim()}
							onClick={async () => {
								const ok = await run(
									() =>
										(api as any).scheduling["duty-areas"].post({
											name: newName,
											kind: newKind,
										}),
									"Ruangan ditambahkan",
								);
								if (ok) setNewName("");
							}}
						>
							Tambah
						</Button>
					</div>
				</div>
				{(Object.keys(ROOM_KIND_LABEL) as RoomKind[]).map((kind) => {
					const list = rooms.filter((r) => r.kind === kind);
					if (list.length === 0) return null;
					return (
						<section key={kind} className="space-y-1.5">
							<h3 className="text-sm font-medium text-slate-700">
								{ROOM_KIND_LABEL[kind]}{" "}
								<span className="font-normal text-slate-500">
									({list.length})
								</span>
							</h3>
							<ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
								{list.map((a) => {
									const draft = drafts[a.id] ?? a.name;
									return (
										<li
											key={a.id}
											className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center"
										>
											<Input
												aria-label={`Nama ruangan ${a.name}`}
												value={draft}
												onChange={(e) =>
													setDrafts({ ...drafts, [a.id]: e.target.value })
												}
												className="h-11 rounded-xl text-sm sm:h-10"
											/>
											<div className="flex gap-2">
												<Button
													variant="outline"
													className="h-11 rounded-xl sm:h-10"
													disabled={busy || !draft.trim() || draft === a.name}
													onClick={() =>
														run(
															() =>
																(api as any).scheduling["duty-areas"][
																	a.id
																].patch({ name: draft }),
															"Nama ruangan diubah",
														)
													}
												>
													Simpan
												</Button>
												<Button
													variant="outline"
													className="h-11 rounded-xl text-rose-700 sm:h-10"
													disabled={busy}
													onClick={() =>
														run(
															() =>
																(api as any).scheduling["duty-areas"][
																	a.id
																].delete(),
															"Ruangan dihapus",
														)
													}
												>
													Hapus
												</Button>
											</div>
										</li>
									);
								})}
							</ul>
						</section>
					);
				})}
			</DialogContent>
		</Dialog>
	);
}
