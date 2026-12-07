"use client";

import { CheckCircle2, Circle } from "lucide-react";
import { evaluatePasswordStrength } from "@/utils/form-validators";

interface PasswordStrengthChecklistProps {
	password: string;
	username?: string | null;
	email?: string | null;
}

export function PasswordStrengthChecklist({
	password,
	username,
	email,
}: PasswordStrengthChecklistProps) {
	if (!password) return null;

	const result = evaluatePasswordStrength(password, { username, email });
	const score = result.score; // 0..4
	const barColors = [
		"bg-rose-500",
		"bg-amber-500",
		"bg-yellow-500",
		"bg-blue-500",
		"bg-emerald-500",
	];
	const labels = [
		"Sangat Lemah",
		"Lemah",
		"Cukup",
		"Hampir Kuat",
		"Kuat & Aman",
	];

	return (
		<div className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
			<div className="flex items-center justify-between text-[11px]">
				<span className="font-semibold text-slate-600">
					Kekuatan Kata Sandi:
				</span>
				<span
					className={`font-bold ${
						result.valid
							? "text-emerald-700"
							: score >= 2
								? "text-amber-700"
								: "text-rose-600"
					}`}
				>
					{labels[score] || labels[0]}
				</span>
			</div>

			<div className="grid grid-cols-4 gap-1.5">
				{[0, 1, 2, 3].map((idx) => (
					<div
						key={idx}
						className={`h-1.5 rounded-full transition-colors ${
							idx < score ? barColors[score] : "bg-slate-200"
						}`}
					/>
				))}
			</div>

			<ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1 text-[11px]">
				{result.checks.map((chk) => (
					<li
						key={chk.label}
						className={`flex items-center gap-1.5 ${
							chk.passed ? "text-emerald-700 font-medium" : "text-slate-500"
						}`}
					>
						{chk.passed ? (
							<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
						) : (
							<Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
						)}
						<span>{chk.label}</span>
					</li>
				))}
			</ul>
		</div>
	);
}
