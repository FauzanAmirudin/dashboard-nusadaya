"use client";

import type React from "react";
import type { ReactNode } from "react";
import { CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface PanelHeaderProps {
	/** Icon element (e.g. <PhoneCall className="w-5 h-5" />) */
	icon: ReactNode;
	/** Main title of the panel */
	title: ReactNode;
	/** Optional subtitle/description text */
	subtitle?: ReactNode;
	/** Optional progress tag e.g. "[0/8]" or "Progres: 10/14" */
	progressTag?: ReactNode;
	/** Optional badge element on the right (e.g. <PanelStatusBadge />) */
	badge?: ReactNode;
	/** Optional action buttons or controls on the right */
	actions?: ReactNode;
	/** Optional content below the title/actions row (e.g. Progress bar) */
	children?: ReactNode;
	/** Optional additional className */
	className?: string;
}

/** Kepala panel divisi: ikon, judul, status, aksi, dan isi tambahan di bawahnya. */
export function PanelHeader({
	icon,
	title,
	subtitle,
	progressTag,
	badge,
	actions,
	children,
	className,
}: PanelHeaderProps) {
	return (
		<div
			className={cn(
				"mb-6 rounded-xl border border-slate-200 bg-white",
				className,
			)}
		>
			<div className="p-4 sm:p-5">
				<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
					{/* Left: Inset Icon & Title/Subtitle */}
					<div className="flex items-center gap-3.5 min-w-0">
						{/* Neumorphic Inset (Concave) Icon Box */}
						<div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl shrink-0 flex items-center justify-center bg-[#0517B0]/5 text-[#0517B0]">
							{icon}
						</div>

						<div className="min-w-0 flex-1">
							<div className="flex flex-wrap items-center gap-2">
								<CardTitle className="text-slate-800 text-base sm:text-lg font-bold tracking-tight">
									{title}
								</CardTitle>
								{progressTag && (
									<div className="inline-flex items-center">{progressTag}</div>
								)}
							</div>
							{subtitle && (
								<p className="text-xs sm:text-sm text-slate-500 mt-0.5">
									{subtitle}
								</p>
							)}
						</div>
					</div>

					{/* Right: Badges & Action Buttons */}
					{(badge || actions) && (
						<div className="flex flex-wrap items-center gap-2.5 sm:self-center shrink-0">
							{actions}
							{badge}
						</div>
					)}
				</div>

				{/* Optional Bottom Area (e.g. Progress Bars) */}
				{children && (
					<div className="mt-4 pt-3.5 border-t border-slate-200/70">
						{children}
					</div>
				)}
			</div>
		</div>
	);
}
