"use client";

import { Loader2 } from "lucide-react";
import React from "react";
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

interface CustomFieldModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	fieldType: string;
	fieldLabel: string;
	setFieldLabel: (val: string) => void;
	isAdding: boolean;
	onConfirm: () => void;
}

export function CustomFieldModal({
	open,
	onOpenChange,
	fieldType,
	fieldLabel,
	setFieldLabel,
	isAdding,
	onConfirm,
}: CustomFieldModalProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-md">
				<DialogHeader>
					<DialogTitle className="text-slate-900">Tambah Pos Biaya</DialogTitle>
					<DialogDescription className="sr-only">
						Masukkan nama pos biaya yang ingin ditambahkan ke daftar biaya
						mahasiswa.
					</DialogDescription>
				</DialogHeader>

				<div className="py-2">
					<Label
						htmlFor="custom-field-label"
						className="text-sm font-semibold text-slate-700"
					>
						Nama Pos Biaya <span className="text-rose-500">*</span>
					</Label>
					<Input
						id="custom-field-label"
						value={fieldLabel}
						onChange={(e) => setFieldLabel(e.target.value)}
						placeholder="Contoh: Asuransi, MCU Lanjutan, Visa"
						className="mt-1.5 h-11 text-sm font-medium sm:h-9"
						autoFocus
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								onConfirm();
							}
						}}
					/>
				</div>

				<DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-0">
					<Button
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isAdding}
						className="h-11 text-sm sm:h-9"
					>
						Batal
					</Button>
					<Button
						onClick={onConfirm}
						disabled={isAdding || !fieldLabel.trim()}
						className="h-11 bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9"
					>
						{isAdding && (
							<Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
						)}
						Tambah Pos
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
