export interface ItemKebutuhan {
	namaItem?: string;
	name?: string;
	jumlah?: number;
	qty?: number;
	satuan?: string;
	unit?: string;
	satuanHarga?: number;
	price?: number;
	subtotal?: number;
}

export interface ItemSisaBahan {
	namaItem?: string;
	name?: string;
	jumlahSisa?: number;
	jumlah?: number;
	qty?: number;
	satuan?: string;
	unit?: string;
	kondisi?: string;
	condition?: string;
}

export interface BudgetRequest {
	id: number;
	dosenId: number;
	courseId: number;
	course?: {
		id: number;
		name: string;
		code: string;
		peminatan?: string;
		cohort?: number;
		type?: string;
	};
	dosen?: {
		id: number;
		fullName?: string;
		username?: string;
		email?: string;
		phone?: string;
	};
	approvedBy?: {
		id: number;
		fullName?: string;
		username?: string;
	};
	daftarKebutuhan: ItemKebutuhan[];
	totalNominal: number;
	status: "menunggu" | "disetujui" | "ditolak" | string;
	catatanFinance?: string | null;
	approvedAt?: string | null;
	buktiPencairanUrl?: string | null;
	buktiPencairanFileName?: string | null;
	tanggalPencairan?: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface MaterialReport {
	id: number;
	budgetRequestId: number;
	dosenId: number;
	dosen?: {
		id: number;
		fullName?: string;
		username?: string;
		email?: string;
		phone?: string;
	};
	budgetRequest?: {
		id: number;
		course?: {
			id: number;
			name: string;
			code: string;
			peminatan?: string;
			cohort?: number;
		};
	};
	daftarSisaBahan: ItemSisaBahan[];
	catatanDosen?: string;
	fileUrl?: string;
	fileName?: string;
	createdAt: string;
}
