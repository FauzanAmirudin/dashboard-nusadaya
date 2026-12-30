"use client";

import { useQueryClient } from "@tanstack/react-query";
import type React from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { API_URL, getToken } from "@/lib/eden";
import type { AgencyPaymentInternshipLike } from "@/utils/panel-logic";
import { AgencyPaymentSection } from "./AgencyPaymentSection";
import { BiayaTambahanSection } from "./BiayaTambahanSection";
import { CicilanModals } from "./CicilanModals";
import { CustomFieldModal } from "./CustomFieldModal";
import { DanaTalanganSection } from "./DanaTalanganSection";
import { hitungKeuangan } from "./hitungKeuangan";
import { PartisiBiayaCard } from "./PartisiBiayaCard";
import { PartitionModal } from "./PartitionModal";
import { PembayaranUtamaSection } from "./PembayaranUtamaSection";
import { SkemaTalangan } from "./SkemaTalangan";
import { simpanPembayaranUtama } from "./simpanPembayaranUtama";
import { useCicilanKeuangan } from "./useCicilanKeuangan";
import { usePartisiBiaya } from "./usePartisiBiaya";

interface TabKeuanganProps {
	studentId: number;
	finState: any;
	pmbState: any;
	internshipState?: AgencyPaymentInternshipLike | null;
	customFields: any[];
	canEdit: boolean;
	destinationCountry?: string | null;
	onUpdate: () => void;
}

export function TabKeuangan({
	studentId,
	finState,
	pmbState,
	internshipState,
	customFields,
	canEdit,
	destinationCountry,
	onUpdate,
}: TabKeuanganProps) {
	const queryClient = useQueryClient();
	const [loadingUtama, setLoadingUtama] = useState(false);
	const [loadingTambahan, setLoadingTambahan] = useState(false);
	const [isEditingUtama, setIsEditingUtama] = useState(false);
	const [isEditingTambahan, setIsEditingTambahan] = useState(false);
	const [formData, setFormData] = useState<any>({});
	const [customData, setCustomData] = useState<any[]>([]);

	// Semester States
	const [semesters, setSemesters] = useState<any[]>([]);
	const [loadingSemesters, setLoadingSemesters] = useState(false);
	const [expandedSemesters, setExpandedSemesters] = useState<number[]>([]);

	const [deletedInstallments, setDeletedInstallments] = useState<
		Array<{ semesterId: number; installmentId: number }>
	>([]);

	// Talangan Installments State (Tahap 1 & Tahap 2)
	const [talanganInstallments, setTalanganInstallments] = useState<any[]>([]);
	const [loadingTalanganInstallments, setLoadingTalanganInstallments] =
		useState(false);
	const [deletedTalanganInstallmentIds, setDeletedTalanganInstallmentIds] =
		useState<number[]>([]);
	const [financeDocs, setFinanceDocs] = useState<Record<string, any[]>>({});
	const [stagedDocsUtama, setStagedDocsUtama] = useState<
		Record<string, File | null>
	>({});
	const [deletedDocKeysUtama, setDeletedDocKeysUtama] = useState<string[]>([]);
	const [stagedDocsTambahan, setStagedDocsTambahan] = useState<
		Record<string, File | null>
	>({});
	const [deletedDocKeysTambahan, setDeletedDocKeysTambahan] = useState<
		string[]
	>([]);

	// Dialog States
	const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
	const [sectionToSave, setSectionToSave] = useState<
		"utama" | "tambahan" | null
	>(null);

	const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
	const [itemToDelete, setItemToDelete] = useState<number | null>(null);

	const [addPromptOpen, setAddPromptOpen] = useState(false);
	const [addPromptType, setAddPromptType] = useState<string>("");
	const [newFieldLabel, setNewFieldLabel] = useState("");
	const [isAddingField, setIsAddingField] = useState(false);
	const [isDeletingField, setIsDeletingField] = useState(false);

	const fetchApi = (endpoint: string, options: RequestInit = {}) => {
		const token = getToken();
		const headers = new Headers(options.headers || {});
		if (token) headers.set("Authorization", `Bearer ${token}`);
		if (
			options.body &&
			!(options.body instanceof FormData) &&
			!headers.has("Content-Type")
		) {
			headers.set("Content-Type", "application/json");
		}
		return fetch(`${API_URL}${endpoint}`, { ...options, headers });
	};

	// Helper to prevent negative numbers
	const preventMinus = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "-" || e.key === "e" || e.key === "E" || e.key === "+") {
			e.preventDefault();
		}
	};

	// PMB DP extraction for seamless integration
	const pmbDp =
		Number(pmbState?.pmbDp) ||
		Number(pmbState?.totalDp) ||
		Number(pmbState?.pendaftaranDp) ||
		Number(pmbState?.paymentPlan?.totalDp) ||
		Number(pmbState?.paymentPlan?.pendaftaranDp) ||
		Number(finState?.pmbDp) ||
		0;

	// Isi ulang form dari server. Saat sedang mengedit (termasuk setelah unggah
	// bukti yang memicu refetch), isian yang belum disimpan dipertahankan —
	// dulu seluruh form ditimpa sehingga input pengguna hilang.
	const isEditingAny = isEditingUtama || isEditingTambahan;
	useEffect(() => {
		if (finState) {
			const initialForm = { ...finState };
			if (
				(!initialForm.registrasiNominal ||
					Number(initialForm.registrasiNominal) === 0) &&
				pmbDp > 0
			) {
				initialForm.registrasiNominal = pmbDp;
			}
			setFormData((prev: any) =>
				isEditingAny && prev ? { ...initialForm, ...prev } : initialForm,
			);
		}
		if (customFields) {
			setCustomData((prev: any) =>
				isEditingAny && prev && prev.length > 0 ? prev : customFields,
			);
		}
	}, [finState, customFields, pmbDp, isEditingAny]);

	// Fetch semesters
	const fetchSemesters = async () => {
		setLoadingSemesters(true);
		try {
			const res = await fetchApi(`/students/${studentId}/finance/semesters`);
			if (res.ok) {
				const data = await res.json();
				setSemesters(data.data || []);
			}
		} catch (e) {
			console.error("Failed to fetch semesters", e);
		} finally {
			setLoadingSemesters(false);
		}
	};

	// Fetch Finance Documents for auto-status verification
	const fetchFinanceDocs = async () => {
		try {
			const res = await fetchApi(`/students/${studentId}/finance/documents`);
			if (res.ok) {
				const data = await res.json();
				if (data.success && data.data) {
					setFinanceDocs(data.data);
				}
			}
		} catch (e) {
			console.error("Failed to fetch finance documents", e);
		}
	};

	// Fetch Talangan Installments (Tahap 1 & Tahap 2)
	const fetchTalanganInstallments = async () => {
		setLoadingTalanganInstallments(true);
		try {
			const res = await fetchApi(
				`/students/${studentId}/finance/talangan-installments`,
			);
			if (res.ok) {
				const data = await res.json();
				setTalanganInstallments(data.data || []);
			}
		} catch (e) {
			console.error("Failed to fetch talangan installments", e);
		} finally {
			setLoadingTalanganInstallments(false);
		}
	};

	useEffect(() => {
		fetchSemesters();
		fetchFinanceDocs();
		fetchTalanganInstallments();
	}, [studentId]);

	const handleStageDoc = (
		section: "utama" | "tambahan",
		docKey: string,
		file: File,
	) => {
		if (section === "utama") {
			if (!isEditingUtama) {
				toast.error(
					"Silakan klik 'Edit Data' pada Pembayaran Utama terlebih dahulu.",
				);
				return;
			}
			setStagedDocsUtama((prev) => ({ ...prev, [docKey]: file }));
			setDeletedDocKeysUtama((prev) => prev.filter((k) => k !== docKey));
			toast.info(
				`Berkas '${file.name}' masuk ke draft. Klik 'Simpan' pada Pembayaran Utama untuk menyimpan permanen.`,
			);
		} else {
			if (!isEditingTambahan) {
				toast.error(
					"Silakan klik 'Edit Data' pada Biaya Tambahan terlebih dahulu.",
				);
				return;
			}
			setStagedDocsTambahan((prev) => ({ ...prev, [docKey]: file }));
			setDeletedDocKeysTambahan((prev) => prev.filter((k) => k !== docKey));
			toast.info(
				`Berkas '${file.name}' masuk ke draft. Klik 'Simpan' pada Biaya Tambahan untuk menyimpan permanen.`,
			);
		}
	};

	const handleRemoveStagedDoc = (
		section: "utama" | "tambahan",
		docKey: string,
	) => {
		if (section === "utama") {
			setStagedDocsUtama((prev) => {
				const next = { ...prev };
				delete next[docKey];
				return next;
			});
		} else {
			setStagedDocsTambahan((prev) => {
				const next = { ...prev };
				delete next[docKey];
				return next;
			});
		}
	};

	const handleDeleteExistingDoc = (
		section: "utama" | "tambahan",
		docKey: string,
	) => {
		if (section === "utama") {
			if (!isEditingUtama) return;
			setDeletedDocKeysUtama((prev) => [...prev, docKey]);
			setStagedDocsUtama((prev) => {
				const next = { ...prev };
				delete next[docKey];
				return next;
			});
		} else {
			if (!isEditingTambahan) return;
			setDeletedDocKeysTambahan((prev) => [...prev, docKey]);
			setStagedDocsTambahan((prev) => {
				const next = { ...prev };
				delete next[docKey];
				return next;
			});
		}
	};

	const handleRestoreExistingDoc = (
		section: "utama" | "tambahan",
		docKey: string,
	) => {
		if (section === "utama") {
			setDeletedDocKeysUtama((prev) => prev.filter((k) => k !== docKey));
		} else {
			setDeletedDocKeysTambahan((prev) => prev.filter((k) => k !== docKey));
		}
	};

	const toggleSemesterExpand = (num: number) => {
		setExpandedSemesters((prev) =>
			prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num],
		);
	};

	// Enam semester pindah bersama: status semester 2 ke atas membuka KRS.
	const handleToggleTalangan = () => {
		if (!canEdit || !isEditingUtama) return;
		const dialihkan = !semesterDitalangi;
		const sem1 = semesters.find((s: any) => s.semesterNumber === 1);
		const sudahDibayar = (sem1?.installments || []).reduce(
			(sum: number, i: any) => sum + (i.nominalPaid || 0),
			0,
		);
		setSemesters((prev) =>
			prev.map((s: any) => ({
				...s,
				isTalangan: dialihkan,
				isDraftEdited: true,
				status: dialihkan ? "LUNAS" : s.status,
			})),
		);
		setFormData((prev: any) => ({
			...prev,
			t1SemesterNominalTotal: dialihkan
				? semesters.reduce(
						(sum: number, s: any) => sum + (s.totalBilled || 0),
						0,
					)
				: 0,
			t1SemesterStatus: dialihkan,
			// Lunas atau tidaknya mengikuti cicilan bila kembali dibayar sendiri
			mandiriSemesterStatus:
				dialihkan ||
				(sudahDibayar > 0 && sudahDibayar >= (sem1?.totalBilled || 0)),
		}));
		toast.info(
			dialihkan
				? "Biaya semester 1 dialihkan ke dana talangan. Klik Simpan untuk menyimpan."
				: "Biaya semester 1 kembali dibayar sendiri. Klik Simpan untuk menyimpan.",
		);
	};

	const cicilan = useCicilanKeuangan({
		studentId,
		canEdit,
		fetchApi,
		fetchSemesters,
		fetchTalanganInstallments,
		onUpdate,
	});
	const {
		openScheduleModal,
		openPaymentModal,
		handleDeleteInstallment,
		openTalanganModal,
		handleDeleteTalanganInstallment,
	} = cicilan;

	const { openPartitionModal, modalProps } = usePartisiBiaya({
		studentId,
		finState,
		formData,
		semesters,
		pmbDp,
		fetchApi,
		fetchSemesters,
		onUpdate,
	});

	const handleFieldChange = (field: string, value: any) => {
		setFormData((prev: any) => ({ ...prev, [field]: value }));
	};

	const handleCustomFieldChange = (index: number, field: string, val: any) => {
		setCustomData((prev) => {
			const next = [...prev];
			next[index] = { ...next[index], [field]: val };
			return next;
		});
	};

	// Beberapa status yang saling terkait dikirim dalam satu simpanan;
	// bila terpisah, simpanan yang berbarengan bisa saling menimpa.
	const handleToggleStatus = async (
		fieldKey: string | string[],
		nextStatus: boolean,
	) => {
		if (!canEdit) return;
		const previous: Record<string, any> = {};

		try {
			const updatePayload: Record<string, any> = {};
			for (const key of [fieldKey].flat()) {
				updatePayload[key] = nextStatus;
				const dateKey = `${key.replace("Status", "")}PaidDate`;
				if (nextStatus && !formData?.[dateKey]) {
					updatePayload[dateKey] = new Date().toISOString();
				}
			}
			for (const key of Object.keys(updatePayload)) {
				previous[key] = formData?.[key];
			}

			// Optimistic UI state update (seamless, no page reload)
			setFormData((prev: any) => ({ ...prev, ...updatePayload }));

			const res = await fetchApi(`/students/${studentId}/finance`, {
				method: "PATCH",
				body: JSON.stringify(updatePayload),
			});

			if (res.ok) {
				const json = await res.json().catch(() => ({}));
				if (json?.nimIssued) {
					toast.success(
						`Status Pembayaran Registrasi Awal Lunas! Sistem otomatis menerbitkan NIM: ${json.nimIssued}`,
						{ duration: 6000 },
					);
				} else {
					toast.success(
						`Status ${nextStatus ? "Lunas" : "Belum Lunas"} berhasil diperbarui`,
					);
				}
				onUpdate();
				queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
				queryClient.invalidateQueries({ queryKey: ["students-list"] });
				queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
			} else {
				// Revert on error
				setFormData((prev: any) => ({ ...prev, ...previous }));
				const err = await res.json();
				toast.error(err.message || "Gagal memperbarui status");
			}
		} catch (e: any) {
			setFormData((prev: any) => ({ ...prev, ...previous }));
			toast.error(e.message || "Terjadi kesalahan sistem");
		}
	};

	const handleToggleCustomStatus = async (
		fieldId: number,
		nextStatus: "lunas" | "belum_lunas",
	) => {
		if (!canEdit) return;
		const previousCustom = [...customData];
		try {
			setCustomData((prev) =>
				prev.map((cf) =>
					cf.id === fieldId ? { ...cf, status: nextStatus } : cf,
				),
			);
			const res = await fetchApi(
				`/finance/student/${studentId}/custom-field/${fieldId}`,
				{
					method: "PATCH",
					body: JSON.stringify({ status: nextStatus }),
				},
			);
			if (res.ok) {
				toast.success(
					`Status pos biaya berhasil ditandai ${nextStatus === "lunas" ? "Lunas" : "Belum Lunas"}`,
				);
			} else {
				setCustomData(previousCustom);
				toast.error("Gagal memperbarui status pos biaya");
			}
		} catch (e: any) {
			setCustomData(previousCustom);
			toast.error("Terjadi kesalahan saat memperbarui status");
		}
	};

	const triggerSave = (section: "utama" | "tambahan") => {
		setSectionToSave(section);
		setSaveConfirmOpen(true);
	};

	const executeSaveUtama = async () => {
		setSaveConfirmOpen(false);
		setLoadingUtama(true);
		try {
			const res = await simpanPembayaranUtama({
				studentId,
				fetchApi,
				formData,
				semesters,
				talanganInstallments,
				deletedInstallments,
				deletedTalanganInstallmentIds,
				isRegistrasiLunas,
			});

			if (res.ok) {
				const json = await res.json().catch(() => ({}));
				if (json?.nimIssued) {
					toast.success(
						`Data Pembayaran Utama berhasil disimpan! Sistem resmi menerbitkan NIM: ${json.nimIssued}`,
						{ duration: 6000 },
					);
				} else {
					toast.success("Data Pembayaran Utama berhasil disimpan!");
				}
				setIsEditingUtama(false);
				setStagedDocsUtama({});
				setDeletedDocKeysUtama([]);
				setDeletedInstallments([]);
				setDeletedTalanganInstallmentIds([]);
				fetchSemesters();
				fetchFinanceDocs();
				fetchTalanganInstallments();
				onUpdate();
				queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
				queryClient.invalidateQueries({ queryKey: ["students-list"] });
				queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
			} else {
				const err = await res.json();
				toast.error(err.message || "Gagal menyimpan pembayaran utama");
			}
		} catch (e: any) {
			toast.error(e.message || "Terjadi kesalahan saat menyimpan");
		} finally {
			setLoadingUtama(false);
		}
	};

	const executeSaveTambahan = async () => {
		setSaveConfirmOpen(false);
		setLoadingTambahan(true);
		try {
			// 1. Save standard fields
			const cleanData = {
				toeicNominal: formData.toeicNominal,
				pasporNominal: formData.pasporNominal,
				rumahJuangAktif: formData.rumahJuangAktif,
				rumahJuangNominal: formData.rumahJuangNominal,
			};

			const res = await fetchApi(`/students/${studentId}/finance`, {
				method: "PATCH",
				body: JSON.stringify(cleanData),
			});

			// 4. Save custom fields
			for (const cf of customData) {
				if (cf.id) {
					await fetchApi(
						`/finance/student/${studentId}/custom-field/${cf.id.toString()}`,
						{
							method: "PATCH",
							body: JSON.stringify({
								nominal: cf.nominal,
								status: cf.status,
								notes: cf.notes,
							}),
						},
					);
				}
			}

			if (res.ok) {
				toast.success("Biaya Tambahan berhasil disimpan!");
				setIsEditingTambahan(false);
				setStagedDocsTambahan({});
				setDeletedDocKeysTambahan([]);
				fetchFinanceDocs();
				onUpdate();
				queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
				queryClient.invalidateQueries({ queryKey: ["students-list"] });
			} else {
				toast.error("Gagal menyimpan biaya tambahan");
			}
		} catch (e: any) {
			toast.error(e.message || "Terjadi kesalahan");
		} finally {
			setLoadingTambahan(false);
		}
	};

	const handleCancelEdit = (section: "utama" | "tambahan") => {
		if (section === "utama") {
			setIsEditingUtama(false);
			setFormData(finState || {});
			setStagedDocsUtama({});
			setDeletedDocKeysUtama([]);
			fetchSemesters();
			fetchFinanceDocs();
			fetchTalanganInstallments();
		} else {
			setIsEditingTambahan(false);
			setCustomData(customFields || []);
			setStagedDocsTambahan({});
			setDeletedDocKeysTambahan([]);
			fetchFinanceDocs();
		}
	};

	const triggerAddCustomField = (type: string) => {
		if (!canEdit) return;
		setAddPromptType(type);
		setNewFieldLabel("");
		setAddPromptOpen(true);
	};

	const confirmAddCustomField = async () => {
		if (!newFieldLabel.trim()) return;
		setIsAddingField(true);
		try {
			const res = await fetchApi(`/finance/student/${studentId}/custom-field`, {
				method: "POST",
				body: JSON.stringify({
					fieldType: addPromptType,
					label: newFieldLabel.trim(),
					nominal: 0,
					status: false,
				}),
			});
			if (res.ok) {
				toast.success("Biaya berhasil ditambahkan");
				setAddPromptOpen(false);
				onUpdate();
			} else toast.error("Gagal menambahkan biaya");
		} catch (e) {
			toast.error("Gagal menambahkan biaya");
		} finally {
			setIsAddingField(false);
		}
	};

	const triggerDeleteCustomField = (id: number) => {
		if (!canEdit) return;
		setItemToDelete(id);
		setDeleteConfirmOpen(true);
	};

	const confirmDeleteCustomField = async () => {
		if (!itemToDelete) return;
		setIsDeletingField(true);
		try {
			const res = await fetchApi(
				`/finance/student/${studentId}/custom-field/${itemToDelete.toString()}`,
				{ method: "DELETE" },
			);
			if (res.ok) {
				toast.success("Biaya dihapus");
				setDeleteConfirmOpen(false);
				setItemToDelete(null);
				onUpdate();
			} else toast.error("Gagal menghapus biaya");
		} catch (e) {
			toast.error("Gagal menghapus biaya");
		} finally {
			setIsDeletingField(false);
		}
	};

	const {
		totalBiaya,
		curRegistrasi,
		curSemestersTotal,
		curSemesterPerSem,
		curInterview,
		curKeberangkatan,
		sisaAlokasi,
		isMatched,
		semestersLunasCount,
		hasAdminTalanganDoc,
		hasToeicDoc,
		hasPasporDoc,
		hasRumahJuangDoc,
		isRegistrasiLunas,
		isSemesterAllLunas,
		semesterDitalangi,
		t1SemesterNominal,
		t1InterviewNominal,
		totalTahap1Nominal,
		totalTahap2Nominal,
		t1Installments,
		t2Installments,
		t1Paid,
		t2Paid,
		isTahap1Lunas,
		isTahap2Lunas,
		isInterviewLunas,
		isKeberangkatanLunas,
	} = hitungKeuangan({
		finState,
		formData,
		semesters,
		talanganInstallments,
		financeDocs,
		stagedDocsUtama,
		deletedDocKeysUtama,
		stagedDocsTambahan,
		deletedDocKeysTambahan,
	});

	return (
		<div className="space-y-5">
			{/* 1. Partisi Biaya Card */}
			<PartisiBiayaCard
				totalBiaya={totalBiaya}
				formData={formData}
				sisaAlokasi={sisaAlokasi}
				isMatched={isMatched}
				canEdit={canEdit}
				openPartitionModal={openPartitionModal}
				curRegistrasi={curRegistrasi}
				curSemestersTotal={curSemestersTotal}
				curInterview={curInterview}
				curKeberangkatan={curKeberangkatan}
				isRegistrasiLunas={isRegistrasiLunas}
				isSemesterLunas={isSemesterAllLunas}
				semesterDitalangi={semesterDitalangi}
				isInterviewLunas={isInterviewLunas}
				isKeberangkatanLunas={isKeberangkatanLunas}
				hasAdminTalanganDoc={hasAdminTalanganDoc}
				adminTalaganNominal={Number(formData?.adminTalaganNominal) || 0}
				totalTahap1Nominal={totalTahap1Nominal}
				totalTahap2Nominal={totalTahap2Nominal}
				t1Paid={t1Paid}
				t2Paid={t2Paid}
				isTahap1Lunas={isTahap1Lunas}
				isTahap2Lunas={isTahap2Lunas}
				destinationCountry={destinationCountry}
				pmbDp={pmbDp}
			/>

			{/* 2. Pembayaran Utama Section */}
			<PembayaranUtamaSection
				studentId={studentId}
				canEdit={canEdit}
				isEditingUtama={isEditingUtama}
				setIsEditingUtama={setIsEditingUtama}
				loadingUtama={loadingUtama}
				handleCancelEdit={handleCancelEdit}
				triggerSave={triggerSave}
				formData={formData}
				handleFieldChange={handleFieldChange}
				isRegistrasiLunas={isRegistrasiLunas}
				financeDocs={financeDocs}
				isSemesterAllLunas={isSemesterAllLunas}
				semesterDitalangi={semesterDitalangi}
				curSemestersTotal={curSemestersTotal}
				curSemesterPerSem={curSemesterPerSem}
				semesters={semesters}
				semestersLunasCount={semestersLunasCount}
				loadingSemesters={loadingSemesters}
				expandedSemesters={expandedSemesters}
				toggleSemesterExpand={toggleSemesterExpand}
				handleToggleTalangan={handleToggleTalangan}
				openInstallmentModal={openScheduleModal}
				openScheduleModal={openScheduleModal}
				openPaymentModal={openPaymentModal}
				handleDeleteInstallment={handleDeleteInstallment}
				isInterviewLunas={isInterviewLunas}
				isKeberangkatanLunas={isKeberangkatanLunas}
				destinationCountry={destinationCountry}
				skemaTalangan={
					<SkemaTalangan
						studentId={studentId}
						formData={formData}
						canEdit={canEdit}
						t1SemesterNominal={t1SemesterNominal}
						totalTahap1Nominal={totalTahap1Nominal}
						totalTahap2Nominal={totalTahap2Nominal}
						onUpdate={onUpdate}
					/>
				}
				handleToggleStatus={handleToggleStatus}
				onUpdate={() => {
					fetchFinanceDocs();
					onUpdate();
				}}
			>
				{/* 3. Dana Talangan Section */}
				<DanaTalanganSection
					studentId={studentId}
					formData={formData}
					canEdit={canEdit}
					isEditingUtama={isEditingUtama}
					handleFieldChange={handleFieldChange}
					semesterDitalangi={semesterDitalangi}
					t1SemesterNominal={t1SemesterNominal}
					t1InterviewNominal={t1InterviewNominal}
					totalTahap1Nominal={totalTahap1Nominal}
					totalTahap2Nominal={totalTahap2Nominal}
					t1Paid={t1Paid}
					t2Paid={t2Paid}
					isTahap1Lunas={isTahap1Lunas}
					isTahap2Lunas={isTahap2Lunas}
					t1Installments={t1Installments}
					t2Installments={t2Installments}
					openTalanganModal={openTalanganModal}
					handleDeleteTalanganInstallment={handleDeleteTalanganInstallment}
					hasAdminTalanganDoc={hasAdminTalanganDoc}
					handleToggleStatus={handleToggleStatus}
					onUpdate={() => {
						fetchFinanceDocs();
						onUpdate();
					}}
				/>
			</PembayaranUtamaSection>

			{/* 4. Biaya Tambahan Section */}
			<BiayaTambahanSection
				studentId={studentId}
				canEdit={canEdit}
				isEditingTambahan={isEditingTambahan}
				setIsEditingTambahan={setIsEditingTambahan}
				loadingTambahan={loadingTambahan}
				handleCancelEdit={handleCancelEdit}
				triggerSave={triggerSave}
				formData={formData}
				handleFieldChange={handleFieldChange}
				hasToeicDoc={hasToeicDoc}
				hasPasporDoc={hasPasporDoc}
				hasRumahJuangDoc={hasRumahJuangDoc}
				financeDocs={financeDocs}
				customData={customData}
				handleCustomFieldChange={handleCustomFieldChange}
				triggerAddCustomField={triggerAddCustomField}
				triggerDeleteCustomField={triggerDeleteCustomField}
				preventMinus={preventMinus}
				handleToggleStatus={handleToggleStatus}
				handleToggleCustomStatus={handleToggleCustomStatus}
				onUpdate={() => {
					fetchFinanceDocs();
					onUpdate();
				}}
			/>

			{/* 5. Pembayaran Kampus ke Agensi Mitra (Dicatat oleh Finance) */}
			<AgencyPaymentSection
				studentId={studentId}
				internshipState={internshipState}
				destinationCountry={destinationCountry}
				canEdit={canEdit}
				onUpdate={onUpdate}
			/>

			{/* Modal Atur Pembagian Biaya Pendidikan */}
			<PartitionModal
				{...modalProps}
				pmbDp={pmbDp}
				preventMinus={preventMinus}
			/>

			<CicilanModals studentId={studentId} cicilan={cicilan} />

			{/* Modal Tambah Custom Field */}
			<CustomFieldModal
				open={addPromptOpen}
				onOpenChange={setAddPromptOpen}
				fieldType={addPromptType}
				fieldLabel={newFieldLabel}
				setFieldLabel={setNewFieldLabel}
				isAdding={isAddingField}
				onConfirm={confirmAddCustomField}
			/>

			{/* Alert Dialog Konfirmasi Simpan */}
			<AlertDialog open={saveConfirmOpen} onOpenChange={setSaveConfirmOpen}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Konfirmasi Simpan Perubahan</AlertDialogTitle>
						<AlertDialogDescription>
							Apakah Anda yakin ingin menyimpan seluruh perubahan data dan
							berkas pada bagian{" "}
							<strong>
								{sectionToSave === "utama"
									? "Pembayaran Utama"
									: "Biaya Tambahan"}
							</strong>
							?
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={loadingUtama || loadingTambahan}>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={() => {
								setSaveConfirmOpen(false);
								if (sectionToSave === "utama") {
									executeSaveUtama();
								} else if (sectionToSave === "tambahan") {
									executeSaveTambahan();
								}
							}}
							disabled={loadingUtama || loadingTambahan}
							className="bg-emerald-600 hover:bg-emerald-700 text-white"
						>
							Ya, Simpan Perubahan
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			{/* Alert Dialog Konfirmasi Hapus Custom Field */}
			<AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Hapus Pos Biaya Tambahan</AlertDialogTitle>
						<AlertDialogDescription>
							Apakah Anda yakin ingin menghapus pos biaya tambahan ini secara
							permanen? Data yang telah dihapus tidak dapat dipulihkan.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isDeletingField}>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={confirmDeleteCustomField}
							disabled={isDeletingField}
							className="bg-rose-600 hover:bg-rose-700 text-white"
						>
							Hapus Permanen
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
