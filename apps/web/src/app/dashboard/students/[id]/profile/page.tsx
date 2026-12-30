"use client";

import { ArrowLeft, Loader2 } from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useRealtime } from "@/hooks/useRealtime";
import {
	blankToNull,
	changedPayload,
	STUDENT_PAYLOAD_OPTIONS,
} from "@/lib/changed-payload";
import { API_URL, api, authFetch, getToken } from "@/lib/eden";
import { parseEmergencyContacts } from "@/lib/emergency-contacts";
import { hasRole, useAuthStore } from "@/store";
import { EditSectionsA } from "./_components/EditSectionsA";
import { EditSectionsB } from "./_components/EditSectionsB";
import { ProfileHeader } from "./_components/ProfileHeader";
import { ProfileView } from "./_components/ProfileView";
import { INITIAL_FORM, type ProfileFormData } from "./_components/profile-form";

export default function StudentProfilePage() {
	const router = useRouter();
	const searchParams = useSearchParams();
	const { id } = useParams();
	const { user } = useAuthStore();

	const canEdit = hasRole(user, "superadmin", "pmb");
	const isAllowedToView =
		Boolean(user) &&
		(user?.role !== "mahasiswa" ||
			hasRole(
				user,
				"superadmin",
				"pmb",
				"pa",
				"akademik",
				"finance",
				"karyawan",
				"dosen",
			));

	const [isLoading, setIsLoading] = useState(true);
	const [isSaving, setIsSaving] = useState(false);
	const [isEditMode, setIsEditMode] = useState(false);

	const [student, setStudent] = useState<any>(null);
	const [internship, setInternship] = useState<any>(null);
	const [pmb, setPmb] = useState<any>(null);
	const [health, setHealth] = useState<any>(null);
	const [parents, setParents] = useState<any[]>([]);
	const [paUsers, setPaUsers] = useState<any[]>([]);
	const [friendContacts, setFriendContacts] = useState<any[]>([]);

	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	// Form State for editing
	const initialForm = useRef<any>(null);
	const [formData, setFormData] = useState<ProfileFormData>(INITIAL_FORM);

	// RBAC Guard: Semua staf dan admin diperbolehkan melihat detail profil mahasiswa
	useEffect(() => {
		if (user && !isAllowedToView) {
			toast.error(
				"Anda tidak memiliki izin untuk mengakses halaman profil mahasiswa.",
			);
			router.push("/dashboard");
		}
	}, [user, isAllowedToView, router]);

	// Fetch PA Users for dropdown
	useEffect(() => {
		const fetchPAs = async () => {
			try {
				const { data, error } = await api.users.get({
					$query: { role: "pa" },
				});
				if (!error && data && "data" in data && data.data) {
					setPaUsers(data.data);
				}
			} catch (e) {
				console.error("Gagal memuat daftar PA", e);
			}
		};
		fetchPAs();
	}, []);

	// Fetch Student Data
	const fetchAllStudentData = async (silent = false) => {
		if (!id) return;
		try {
			if (!silent) setIsLoading(true);
			const [studentRes, healthRes, parentsRes, friendsRes] = await Promise.all(
				[
					api.students[id as string].get(),
					api.students[id as string].health.get(),
					api.students[id as string].parents.get(),
					authFetch(`/students/${id}/friend-contacts`)
						.then((r) => r.json())
						.catch(() => ({ data: [] })),
				],
			);

			if (studentRes.data?.success && studentRes.data.data?.student) {
				const std = studentRes.data.data.student;
				const pmbDataObj = studentRes.data.data.pmb;
				const healthDataObj = healthRes.data?.data;
				const parentsList = parentsRes.data?.data || [];
				const friendsList = friendsRes?.data || [];

				setStudent(std);
				setInternship(studentRes.data.data.internship || null);
				setPmb(pmbDataObj || null);
				setHealth(healthDataObj || null);
				setParents(parentsList);
				setFriendContacts(Array.isArray(friendsList) ? friendsList : []);

				if (std.profilePhotoUrl) {
					setPreviewUrl(
						std.profilePhotoUrl.startsWith("http")
							? std.profilePhotoUrl
							: `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}${std.profilePhotoUrl}`,
					);
				} else {
					setPreviewUrl(null);
				}

				const ayah: any = parentsList.find((p: any) => p.type === "ayah") || {};
				const ibu: any = parentsList.find((p: any) => p.type === "ibu") || {};
				const wali: any = parentsList.find((p: any) => p.type === "wali") || {};

				// Populate Form Data
				const loaded = {
					// Pribadi
					nim: std.nim || "",
					name: std.name || "",
					nickname: std.nickname || "",
					gender: std.gender || "",
					birthPlace: std.birthPlace || "",
					birthDate: std.birthDate
						? new Date(std.birthDate).toISOString().split("T")[0]
						: "",
					religion: std.religion || "",
					nationality: std.nationality || "Indonesia",
					nationalityOther:
						std.nationality && std.nationality !== "Indonesia"
							? std.nationality
							: "",
					addressStreet: std.addressStreet || "",
					addressRt: std.addressRt || "",
					addressRw: std.addressRw || "",
					addressNo: std.addressNo || "",
					addressVillage: std.addressVillage || "",
					addressDistrict: std.addressDistrict || "",
					addressCity: std.addressCity || "",
					addressProvince: std.addressProvince || "",
					livingWith: std.livingWith || "",
					phone: std.phone || "",
					email: std.email || "",
					profilePhoto: null,

					// Pendidikan
					schoolOrigin: std.schoolOrigin || "",
					schoolAddress: std.schoolAddress || "",
					schoolMajor: std.schoolMajor || "",
					graduationYear: std.graduationYear?.toString() || "",
					program: std.program || "",
					subProgram: std.subProgram || "",
					classType: std.classType || "",
					academicYear: std.academicYear || "",
					cohort: std.cohort?.toString() || "14",
					batch: std.batch?.toString() || "",

					// Fisik & Kesehatan
					bloodType: healthDataObj?.bloodType || "",
					diseaseHistory: healthDataObj?.diseaseHistory || "",
					congenitalDisease: healthDataObj?.congenitalDisease || "",
					height: healthDataObj?.height?.toString() || "",
					weight: healthDataObj?.weight?.toString() || "",
					clothingSize: healthDataObj?.clothingSize || "",
					clothingSizeOther: "",
					hasBoneFracture: healthDataObj?.hasBoneFracture ? "Ya" : "Tidak",
					boneFractureLocation: healthDataObj?.boneFractureLocation || "",
					boneFractureYear: healthDataObj?.boneFractureYear?.toString() || "",
					hasSurgery: healthDataObj?.hasSurgery ? "Ya" : "Tidak",
					surgeryType: healthDataObj?.surgeryType || "",
					surgeryYear: healthDataObj?.surgeryYear?.toString() || "",
					// Ayah
					ayahName: ayah.name || "",
					ayahStatus: ayah.status || "Hidup",
					ayahBirthPlace: ayah.birthPlace || "",
					ayahBirthDate: ayah.birthDate
						? new Date(ayah.birthDate).toISOString().split("T")[0]
						: "",
					ayahReligion: ayah.religion || "",
					ayahNationality: ayah.nationality || "Indonesia",
					ayahNationalityOther:
						ayah.nationality && ayah.nationality !== "Indonesia"
							? ayah.nationality
							: "",
					ayahEducation: ayah.education || "",
					ayahJob: ayah.job || "",
					ayahAddress: ayah.address || "",
					ayahPhone: ayah.phone || "",
					ayahEmail: ayah.email || "",

					// Ibu
					ibuName: ibu.name || "",
					ibuStatus: ibu.status || "Hidup",
					ibuBirthPlace: ibu.birthPlace || "",
					ibuBirthDate: ibu.birthDate
						? new Date(ibu.birthDate).toISOString().split("T")[0]
						: "",
					ibuReligion: ibu.religion || "",
					ibuNationality: ibu.nationality || "Indonesia",
					ibuNationalityOther:
						ibu.nationality && ibu.nationality !== "Indonesia"
							? ibu.nationality
							: "",
					ibuEducation: ibu.education || "",
					ibuJob: ibu.job || "",
					ibuAddress: ibu.address || "",
					ibuPhone: ibu.phone || "",
					ibuEmail: ibu.email || "",

					// Wali
					waliName: wali.name || "",
					waliGuardianRelation: wali.guardianRelation || "",
					waliBirthPlace: wali.birthPlace || "",
					waliBirthDate: wali.birthDate
						? new Date(wali.birthDate).toISOString().split("T")[0]
						: "",
					waliReligion: wali.religion || "",
					waliNationality: wali.nationality || "Indonesia",
					waliNationalityOther:
						wali.nationality && wali.nationality !== "Indonesia"
							? wali.nationality
							: "",
					waliEducation: wali.education || "",
					waliJob: wali.job || "",
					waliAddress: wali.address || "",
					waliPhone: wali.phone || "",
					waliEmail: wali.email || "",

					// PMB
					paId: std.paId?.toString() || "",
					studentStatus: std.studentStatus || "aktif",
					destinationCountry: std.destinationCountry || "",
					period: std.period || "",
					rekomendasi: pmbDataObj?.rekomendasi || "",
					timVisit: pmbDataObj?.timVisit || "",
					timSosialisasi: pmbDataObj?.timSosialisasi || "",
					roReferral: pmbDataObj?.roReferral || "",
					mitraSponsor: pmbDataObj?.mitraSponsor || "",
					koordinator: pmbDataObj?.koordinator || "",
					referralCategory: pmbDataObj?.referralCategory || "",
					referralInstitutionName: pmbDataObj?.referralInstitutionName || "",
					referralContactName: pmbDataObj?.referralContactName || "",
					referralContactPhone: pmbDataObj?.referralContactPhone || "",
					emergencyContacts: parseEmergencyContacts(std),
				};
				setFormData(loaded);
				initialForm.current = loaded;
			} else {
				toast.error("Gagal memuat profil mahasiswa");
			}
		} catch (e) {
			console.error(e);
			toast.error("Gagal memuat profil mahasiswa");
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchAllStudentData();
	}, [id]);

	// Hanya di mode lihat: form yang sedang diedit tidak boleh tertimpa
	useRealtime(() => fetchAllStudentData(true), {
		studentId: id as string,
		enabled: !isEditMode,
	});

	const updateData = (key: keyof ProfileFormData, value: any) => {
		setFormData((prev) => ({ ...prev, [key]: value }));
	};

	const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (file) {
			if (file.size > 2 * 1024 * 1024) {
				toast.error("Ukuran file foto maksimal 2MB");
				return;
			}
			updateData("profilePhoto", file);
			setPreviewUrl(URL.createObjectURL(file));
		}
	};

	const copyFromAyah = () => {
		setFormData((prev) => ({
			...prev,
			waliName: prev.ayahName,
			waliBirthPlace: prev.ayahBirthPlace,
			waliBirthDate: prev.ayahBirthDate,
			waliReligion: prev.ayahReligion,
			waliNationality: prev.ayahNationality,
			waliNationalityOther: prev.ayahNationalityOther,
			waliEducation: prev.ayahEducation,
			waliJob: prev.ayahJob,
			waliAddress: prev.ayahAddress,
			waliPhone: prev.ayahPhone,
			waliEmail: prev.ayahEmail,
			waliGuardianRelation: "Ayah Kandung",
		}));
		toast.success("Data wali berhasil disalin dari data Ayah");
	};

	const copyFromIbu = () => {
		setFormData((prev) => ({
			...prev,
			waliName: prev.ibuName,
			waliBirthPlace: prev.ibuBirthPlace,
			waliBirthDate: prev.ibuBirthDate,
			waliReligion: prev.ibuReligion,
			waliNationality: prev.ibuNationality,
			waliNationalityOther: prev.ibuNationalityOther,
			waliEducation: prev.ibuEducation,
			waliJob: prev.ibuJob,
			waliAddress: prev.ibuAddress,
			waliPhone: prev.ibuPhone,
			waliEmail: prev.ibuEmail,
			waliGuardianRelation: "Ibu Kandung",
		}));
		toast.success("Data wali berhasil disalin dari data Ibu");
	};

	/** Bentuk payload dari isian form; dipakai untuk data awal dan data sekarang */
	const buildPayload = (form: typeof formData) => {
		// Build parents list
		const parentsListPayload = [];

		if (form.ayahName?.trim()) {
			parentsListPayload.push({
				type: "ayah",
				name: form.ayahName.trim(),
				birthPlace: form.ayahBirthPlace || undefined,
				birthDate: form.ayahBirthDate
					? new Date(form.ayahBirthDate).toISOString()
					: undefined,
				religion: form.ayahReligion || undefined,
				nationality:
					form.ayahNationality === "Lainnya"
						? form.ayahNationalityOther || undefined
						: form.ayahNationality || undefined,
				education: form.ayahEducation || undefined,
				job: form.ayahJob || undefined,
				address: form.ayahAddress || undefined,
				phone: form.ayahPhone || undefined,
				email: form.ayahEmail || undefined,
				status: form.ayahStatus || undefined,
			});
		}

		if (form.ibuName?.trim()) {
			parentsListPayload.push({
				type: "ibu",
				name: form.ibuName.trim(),
				birthPlace: form.ibuBirthPlace || undefined,
				birthDate: form.ibuBirthDate
					? new Date(form.ibuBirthDate).toISOString()
					: undefined,
				religion: form.ibuReligion || undefined,
				nationality:
					form.ibuNationality === "Lainnya"
						? form.ibuNationalityOther || undefined
						: form.ibuNationality || undefined,
				education: form.ibuEducation || undefined,
				job: form.ibuJob || undefined,
				address: form.ibuAddress || undefined,
				phone: form.ibuPhone || undefined,
				email: form.ibuEmail || undefined,
				status: form.ibuStatus || undefined,
			});
		}

		if (form.waliName?.trim()) {
			parentsListPayload.push({
				type: "wali",
				name: form.waliName.trim(),
				birthPlace: form.waliBirthPlace || undefined,
				birthDate: form.waliBirthDate
					? new Date(form.waliBirthDate).toISOString()
					: undefined,
				religion: form.waliReligion || undefined,
				nationality:
					form.waliNationality === "Lainnya"
						? form.waliNationalityOther || undefined
						: form.waliNationality || undefined,
				education: form.waliEducation || undefined,
				job: form.waliJob || undefined,
				address: form.waliAddress || undefined,
				phone: form.waliPhone || undefined,
				email: form.waliEmail || undefined,
				guardianRelation: form.waliGuardianRelation || undefined,
			});
		}

		const payload = {
			// Tab 1: Pribadi
			nim: form.nim || undefined,
			name: form.name.trim(),
			nickname: form.nickname || undefined,
			gender: form.gender || undefined,
			birthPlace: form.birthPlace || undefined,
			birthDate: form.birthDate
				? new Date(form.birthDate).toISOString()
				: undefined,
			religion: form.religion || undefined,
			nationality:
				form.nationality === "Lainnya"
					? form.nationalityOther || undefined
					: form.nationality || undefined,
			addressStreet: form.addressStreet || undefined,
			addressRt: form.addressRt || undefined,
			addressRw: form.addressRw || undefined,
			addressNo: form.addressNo || undefined,
			addressVillage: form.addressVillage || undefined,
			addressDistrict: form.addressDistrict || undefined,
			addressCity: form.addressCity || undefined,
			addressProvince: form.addressProvince || undefined,
			livingWith: form.livingWith || undefined,
			phone: form.phone || undefined,
			email: form.email || undefined,
			profilePhotoUrl: undefined as string | undefined,

			// Tab 2: Pendidikan
			schoolOrigin: form.schoolOrigin || undefined,
			schoolAddress: form.schoolAddress || undefined,
			schoolMajor: form.schoolMajor || undefined,
			graduationYear: form.graduationYear
				? parseInt(form.graduationYear, 10)
				: undefined,
			program: form.program || "Reguler",
			subProgram: form.subProgram || undefined,
			classType: form.classType || undefined,
			academicYear: form.academicYear || undefined,
			cohort: parseInt(form.cohort || "14", 10),
			batch: form.batch ? parseInt(form.batch, 10) : undefined,

			// Tab 3: Kesehatan
			bloodType: form.bloodType || undefined,
			diseaseHistory: form.diseaseHistory || undefined,
			congenitalDisease: form.congenitalDisease || undefined,
			height: form.height ? parseInt(form.height, 10) : undefined,
			weight: form.weight ? parseInt(form.weight, 10) : undefined,
			clothingSize:
				form.clothingSize === "Lainnya"
					? form.clothingSizeOther || undefined
					: form.clothingSize || undefined,
			hasBoneFracture: form.hasBoneFracture === "Ya",
			boneFractureLocation:
				form.hasBoneFracture === "Ya"
					? form.boneFractureLocation || undefined
					: undefined,
			boneFractureYear:
				form.hasBoneFracture === "Ya" && form.boneFractureYear
					? parseInt(form.boneFractureYear, 10)
					: undefined,
			hasSurgery: form.hasSurgery === "Ya",
			surgeryType:
				form.hasSurgery === "Ya" ? form.surgeryType || undefined : undefined,
			surgeryYear:
				form.hasSurgery === "Ya" && form.surgeryYear
					? parseInt(form.surgeryYear, 10)
					: undefined,

			// Tab 4, 5, 6: Parents
			// Isian yang dikosongkan dikirim null; tidak ada orang tua = []
			parents: parentsListPayload.map(blankToNull),

			// PMB & Info Tambahan
			paId:
				form.paId && form.paId !== "unassigned"
					? parseInt(form.paId, 10)
					: undefined,
			studentStatus: form.studentStatus || "aktif",
			destinationCountry: form.destinationCountry || undefined,
			period: form.period || undefined,
			rekomendasi: form.rekomendasi || undefined,
			timVisit: form.timVisit || undefined,
			timSosialisasi: form.timSosialisasi || undefined,
			roReferral: form.roReferral || undefined,
			mitraSponsor: form.mitraSponsor || undefined,
			koordinator: form.koordinator || undefined,
			referralCategory: form.referralCategory || undefined,
			referralInstitutionName: form.referralInstitutionName || undefined,
			referralContactName: form.referralContactName || undefined,
			referralContactPhone: form.referralContactPhone || undefined,
			emergencyContacts: form.emergencyContacts.filter(
				(c) => c.name.trim() && c.phone.trim(),
			),
		};

		return payload;
	};

	const handleSaveProfile = async () => {
		if (!canEdit) {
			toast.error(
				"Hanya PMB dan Superadmin yang berwenang mengubah profil mahasiswa.",
			);
			return;
		}

		if (!formData.name?.trim()) {
			toast.error("Nama lengkap mahasiswa wajib diisi.");
			return;
		}

		setIsSaving(true);
		try {
			if (!initialForm.current) {
				toast.error("Data mahasiswa belum termuat. Muat ulang halaman.");
				return;
			}
			const payload: Record<string, unknown> = changedPayload(
				buildPayload(initialForm.current),
				buildPayload(formData),
				STUDENT_PAYLOAD_OPTIONS,
			);

			// 1. Upload foto profil jika ada file baru yang dipilih
			let uploadedPhotoUrl: string | undefined;
			if (formData.profilePhoto) {
				try {
					const photoFd = new FormData();
					photoFd.append("file", formData.profilePhoto);
					const token = getToken();
					const uploadRes = await fetch(
						`${API_URL}/students/${id}/profile-photo`,
						{
							method: "POST",
							headers: token ? { Authorization: `Bearer ${token}` } : {},
							body: photoFd,
						},
					);
					const uploadJson = await uploadRes.json();
					if (uploadJson.success && uploadJson.url) {
						uploadedPhotoUrl = uploadJson.url;
					} else {
						toast.warning(
							uploadJson.message || "Gagal memperbarui foto profil",
						);
					}
				} catch (photoErr) {
					console.error("Gagal upload foto profil mahasiswa:", photoErr);
				}
			}

			if (uploadedPhotoUrl) {
				payload.profilePhotoUrl = uploadedPhotoUrl;
			}

			const { data: resData, error } = await api.students[id as string].put(
				payload as any,
			);

			if (error || !resData?.success) {
				toast.error(
					resData?.message ||
						error?.value?.message ||
						"Gagal memperbarui data profil mahasiswa.",
				);
				setIsSaving(false);
				return;
			}

			toast.success("Profil mahasiswa berhasil diperbarui!");
			setIsEditMode(false);
			await fetchAllStudentData();
		} catch (err: any) {
			console.error("Gagal simpan data mahasiswa:", err);
			toast.error("Terjadi kesalahan sistem saat menyimpan data.");
		} finally {
			setIsSaving(false);
		}
	};

	if (isLoading) {
		return (
			<div className="p-12 flex flex-col items-center justify-center min-h-[500px]">
				<Loader2 className="w-10 h-10 text-[#0517B0] animate-spin mb-3" />
				<p className="text-slate-500 font-medium text-sm">
					Memuat rincian profil mahasiswa...
				</p>
			</div>
		);
	}

	if (!student) {
		return (
			<div className="p-12 flex flex-col items-center justify-center min-h-[400px]">
				<h2 className="text-xl font-bold text-slate-800 mb-2">
					Data Mahasiswa Tidak Ditemukan
				</h2>
				<p className="text-slate-500 text-sm mb-6">
					Mahasiswa dengan ID ini mungkin telah dihapus atau dipindahkan.
				</p>
				<Button
					variant="outline"
					onClick={() => router.push("/dashboard/students")}
				>
					Kembali ke Daftar Mahasiswa
				</Button>
			</div>
		);
	}

	const ayah = parents.find((p: any) => p.type === "ayah") || null;
	const ibu = parents.find((p: any) => p.type === "ibu") || null;
	const wali = parents.find((p: any) => p.type === "wali") || null;

	const waUrl = student.phone
		? `https://wa.me/${student.phone.replace(/[^0-9]/g, "")}`
		: null;

	return (
		<div className="mx-auto max-w-5xl space-y-8 pb-24">
			<div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="flex items-center gap-3">
					<Button
						variant="outline"
						onClick={() => {
							const from = searchParams.get("from");
							if (from) {
								router.push(from);
								return;
							}
							if (typeof window !== "undefined" && window.history.length > 1) {
								router.back();
							} else {
								router.push("/dashboard/students");
							}
						}}
						className="h-11 cursor-pointer border-slate-200 px-3 text-slate-600 hover:bg-slate-50 sm:h-9"
					>
						<ArrowLeft className="mr-1.5 size-4" />
						Kembali
					</Button>
					<div className="min-w-0">
						<h1 className="text-lg font-bold text-slate-900 sm:text-xl">
							Detail Profil Mahasiswa
						</h1>
						<p className="text-sm text-slate-500">
							Hasil pendaftaran & biodata resmi mahasiswa
						</p>
					</div>
				</div>

				<div className="flex w-full items-center justify-end gap-2 sm:w-auto">
					{canEdit ? (
						!isEditMode ? (
							<Button
								onClick={() => setIsEditMode(true)}
								className="h-11 w-full cursor-pointer bg-[#0517B0] text-sm font-semibold text-white hover:bg-[#04128A] sm:h-9 sm:w-auto"
							>
								Edit Profil
							</Button>
						) : (
							<p className="text-sm text-slate-500">
								Mode edit: ubah data lalu tekan{" "}
								<strong>Simpan Perubahan</strong> di bawah.
							</p>
						)
					) : (
						<p className="text-sm text-slate-500">Mode lihat saja</p>
					)}
				</div>
			</div>

			<ProfileHeader
				student={student}
				previewUrl={previewUrl}
				isEditMode={isEditMode}
				fileInputRef={fileInputRef}
				onFileChange={handleFileChange}
				waUrl={waUrl}
			/>

			{!isEditMode ? (
				<ProfileView
					student={student}
					internship={internship}
					pmb={pmb}
					health={health}
					paUsers={paUsers}
					friendContacts={friendContacts}
					ayah={ayah}
					ibu={ibu}
					wali={wali}
				/>
			) : (
				<div className="space-y-6">
					<EditSectionsA formData={formData} updateData={updateData} />
					<EditSectionsB
						formData={formData}
						updateData={updateData}
						ayah={ayah}
						ibu={ibu}
						wali={wali}
						paUsers={paUsers}
						copyFromAyah={copyFromAyah}
						copyFromIbu={copyFromIbu}
						isSaving={isSaving}
						setIsEditMode={setIsEditMode}
						fetchAllStudentData={fetchAllStudentData}
						handleSaveProfile={handleSaveProfile}
					/>
				</div>
			)}
		</div>
	);
}
