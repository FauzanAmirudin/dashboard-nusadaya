import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";

/** Bentuk data tab Keputusan Final (GET /students/:id/final-decision). */
export interface FinalDecisionData {
	decision: {
		evaluatorDecision:
			| "menunggu"
			| "lanjut_interview"
			| "ttd_kontrak"
			| "layak_berangkat"
			| "remedial"
			| null;
		evaluatorNotes: string | null;
		decidedAt: string | Date | null;
		decidedBy: { fullName: string } | null;
		isApprovedByDirector: boolean | null;
		skDocumentUrl: string | null;
	};
	logs: {
		id: number;
		createdAt: string | Date;
		action: string;
		details: any | null;
		user: { fullName: string } | null;
	}[];
	student: {
		overallStatus: "AMAN" | "PERLU_PERHATIAN" | "TIDAK_AMAN";
		destinationCountry?: string | null;
	};
	academicData?: any;
	academicDocs?: { documentKey: string; fileUrl: string; fileName: string }[];
	pmbAcc: {
		isAcc?: boolean | null;
		accAt?: string | Date | null;
		accBy?: { fullName: string } | null;
	};
	crmAcc: {
		isAcc?: boolean | null;
		accAt?: string | Date | null;
		accBy?: { fullName: string } | null;
	};
	financeAcc: {
		isAcc?: boolean | null;
		accAt?: string | Date | null;
		accBy?: { fullName: string } | null;
	};
	academicAcc: {
		isAcc?: boolean | null;
		accAt?: string | Date | null;
		accBy?: { fullName: string } | null;
	};
	paAcc: {
		isAcc?: boolean | null;
		accAt?: string | Date | null;
		accBy?: { fullName: string } | null;
	};
	internshipAcc: {
		isAcc?: boolean | null;
		accAt?: string | Date | null;
		accBy?: { fullName: string } | null;
	};
	dosenAcc: {
		isAcc?: boolean | null;
		accAt?: string | Date | null;
		accBy?: { fullName: string } | null;
	};
}

export const keputusanConfig = {
	menunggu: {
		label: "Menunggu Evaluasi",
		description: "Belum ada keputusan yang ditetapkan",
		text: "text-slate-700",
	},
	lanjut_interview: {
		label: "Lanjut Interview",
		description: "Mahasiswa diizinkan mengikuti sesi interview",
		text: "text-amber-700",
	},
	ttd_kontrak: {
		label: "Boleh TTD Kontrak",
		description: "Mahasiswa diizinkan menandatangani kontrak magang",
		text: "text-blue-700",
	},
	layak_berangkat: {
		label: "Layak Berangkat",
		description: "Mahasiswa disetujui Direktur untuk berangkat magang",
		text: "text-emerald-700",
	},
	remedial: {
		label: "Belum Layak",
		description: "Mahasiswa perlu perbaikan sebelum diputuskan kembali",
		text: "text-rose-700",
	},
};

export type KeputusanKey = keyof typeof keputusanConfig;

export const formatTanggal = (d: string | Date) =>
	format(new Date(d), "dd MMM yyyy, HH:mm", { locale: idLocale });
