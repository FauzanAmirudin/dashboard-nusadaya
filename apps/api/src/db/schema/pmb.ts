import {
	boolean,
	decimal,
	index,
	integer,
	jsonb,
	pgTable,
	serial,
	text,
	timestamp,
	varchar,
} from "drizzle-orm/pg-core";
import { formResponseStatusEnum, statusEnum } from "./enums";
import { students, users } from "./shared";

// 3. PMB Data
export const pmbData = pgTable(
	"pmb_data",
	{
		id: serial("id").primaryKey(),
		studentId: integer("student_id")
			.references(() => students.id)
			.notNull()
			.unique(),
		formReceived: boolean("form_received").default(false),
		documentsComplete: boolean("documents_complete").default(false),
		dataInputted: boolean("data_inputted").default(false),
		initialFollowUp: boolean("initial_follow_up").default(false),
		pasFoto: boolean("pas_foto").default(false), // agregat: true bila 4 jenis di bawah lengkap
		pasFotoMerah: boolean("pas_foto_merah").default(false),
		pasFotoPutih: boolean("pas_foto_putih").default(false),
		pasFotoBadan: boolean("pas_foto_badan").default(false),
		pasFotoSenyum: boolean("pas_foto_senyum").default(false),
		isGapYear: boolean("is_gap_year").default(false),
		notes: text("notes"),
		isAcc: boolean("is_acc").default(false),
		accAt: timestamp("acc_at"),
		accBy: integer("acc_by").references(() => users.id),
		status: statusEnum("status").default("PERLU_PERHATIAN"),

		// Data Akuisisi (Baru)
		rekomendasi: text("rekomendasi"), // "Pendamping" | "MoU Sekolah" | "BKK" | "FKKS" | "RO Alumni" | "Staff/Team"
		timVisit: text("tim_visit"),
		timSosialisasi: text("tim_sosialisasi"),
		roReferral: text("ro_referral"),
		mitraSponsor: text("mitra_sponsor"),
		koordinator: text("koordinator"),

		// Referral Terstruktur (Baru)
		referralCategory: text("referral_category"),
		referralInstitutionName: text("referral_institution_name"),
		referralContactName: text("referral_contact_name"),
		referralContactPhone: text("referral_contact_phone"),

		// Pemberi rekomendasi pendaftaran (diisi tim PMB)
		recommendedBy: text("recommended_by"),
		recommenderName: text("recommender_name"),

		// Dokumen Tambahan PMB Validation Checks
		docKtp: boolean("doc_ktp").default(false),
		docKk: boolean("doc_kk").default(false),
		docCv: boolean("doc_cv").default(false),
		docIjazah: boolean("doc_ijazah").default(false),
		docTranskrip: boolean("doc_transkrip").default(false),
		docPassportDepan: boolean("doc_passport_depan").default(false),
		docPassportVisa: boolean("doc_passport_visa").default(false),
		docSkbm: boolean("doc_skbm").default(false),
		docPreMcu: boolean("doc_pre_mcu").default(false),
		docMcu: boolean("doc_mcu").default(false),
		docBpjs: boolean("doc_bpjs").default(false),
		docSla: boolean("doc_sla").default(false),
		docSertifikasiBahasa: boolean("doc_sertifikasi_bahasa").default(false),

		// Finance Integration
		rumahJuang: boolean("rumah_juang").default(false),
		// Penempatan Rumah Juang oleh CRM (tidak diinfokan saat pendataan)
		rumahJuangTahap: text("rumah_juang_tahap"), // didata | dicari | dimasukkan | dipantau
		rumahJuangTempat: text("rumah_juang_tempat"),
		rumahJuangCatatan: text("rumah_juang_catatan"),

		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(t) => [index("idx_pmb_data_student_id").on(t.studentId)],
);

// 3a. PMB Payment Plan (Skema Keuangan)
export const pmbPaymentPlan = pgTable(
	"pmb_payment_plan",
	{
		id: serial("id").primaryKey(),
		studentId: integer("student_id")
			.references(() => students.id)
			.notNull()
			.unique(),
		totalBiaya: integer("total_biaya").default(0),
		pendaftaranDp: integer("pendaftaran_dp").default(0),
		totalDp: integer("total_dp").default(0),
		pembayaranAwalDp: integer("pembayaran_awal_dp").default(0),
		statusDp: boolean("status_dp").default(false), // true = LUNAS DP
		janjiTahap2: timestamp("janji_tahap2"),
		janjiTahap2Nominal: integer("janji_tahap2_nominal").default(0),
		janjiTahap2Notes: text("janji_tahap2_notes"),
		janjiTahap3: timestamp("janji_tahap3"),
		janjiTahap3Nominal: integer("janji_tahap3_nominal").default(0),
		janjiTahap3Notes: text("janji_tahap3_notes"),
		pengajuanDanaTalangan: text("pengajuan_dana_talangan"),

		// Tagihan DP manual oleh Finance (waiting list)
		billingType: text("billing_type").default("va"), // "va" | "rekening" | "tunai" (tanpa nomor)
		billingNumber: text("billing_number"), // nomor VA atau nomor rekening
		billingBankName: text("billing_bank_name"),
		billingAccountHolder: text("billing_account_holder"), // hanya untuk rekening
		billingIssuedAt: timestamp("billing_issued_at"),
		billingDueDate: timestamp("billing_due_date"),
		billingIssuedBy: integer("billing_issued_by").references(() => users.id),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(t) => [index("idx_pmb_payment_plan_student_id").on(t.studentId)],
);

// 3b. PMB Fee Disbursements (Fee Mitra)
export const pmbFeeDisbursements = pgTable(
	"pmb_fee_disbursements",
	{
		id: serial("id").primaryKey(),
		studentId: integer("student_id")
			.references(() => students.id)
			.notNull(),
		channel: text("channel").notNull(),
		namaReferral: text("nama_referral").notNull(),
		nominalFee: integer("nominal_fee").default(0),
		statusPencairan: text("status_pencairan").default("belum"), // "sudah" | "proses" | "belum"
		tanggalCair: timestamp("tanggal_cair"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(t) => [index("idx_pmb_fee_disbursements_student_id").on(t.studentId)],
);

// 3c. PMB Documents
export const pmbDocuments = pgTable(
	"pmb_documents",
	{
		id: serial("id").primaryKey(),
		studentId: integer("student_id")
			.references(() => students.id)
			.notNull(),
		// Key sesuai checklist: form_received | documents_complete | data_inputted | initial_follow_up
		documentKey: text("document_key").notNull(),
		fileName: text("file_name").notNull(),
		fileUrl: text("file_url").notNull(),
		fileSize: integer("file_size"),
		mimeType: text("mime_type"),
		uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
		uploadedBy: integer("uploaded_by").references(() => users.id),
		isVerified: boolean("is_verified").default(false),
		verifiedAt: timestamp("verified_at"),
		verifiedBy: integer("verified_by").references(() => users.id),
		rejectNote: text("reject_note"),
		rejectedAt: timestamp("rejected_at"),
		rejectedBy: integer("rejected_by").references(() => users.id),
	},
	(t) => [index("idx_pmb_documents_student_id").on(t.studentId)],
);

// 15. PMB Form Registrations
export const pmbFormTokens = pgTable(
	"pmb_form_tokens",
	{
		id: serial("id").primaryKey(),
		token: varchar("token", { length: 255 }).unique().notNull(), // UUID v4
		createdBy: integer("created_by").references(() => users.id),
		isUsed: boolean("is_used").default(false),
		usedAt: timestamp("used_at"),
		// Link dicabut admin: tidak bisa dipakai lagi, riwayat respons tetap tersimpan
		revokedAt: timestamp("revoked_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [index("idx_pmb_form_tokens_token").on(t.token)],
);

// 15b. Salinan isian lama sebelum ditimpa kiriman revisi
// Tanpa foreign key: riwayat harus tetap ada walau data induk berubah
export const pmbFormResponseRevisions = pgTable(
	"pmb_form_response_revisions",
	{
		id: serial("id").primaryKey(),
		responseId: integer("response_id").notNull(),
		tokenId: integer("token_id"),
		snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
		rejectionNotes: text("rejection_notes"),
		rejectedFields: jsonb("rejected_fields").$type<string[]>(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [index("idx_pmb_form_response_revisions_response").on(t.responseId)],
);

// 15c. Riwayat centang checklist PMB (siapa, kapan, dari mana)
export const pmbChecklistHistory = pgTable(
	"pmb_checklist_history",
	{
		id: serial("id").primaryKey(),
		studentId: integer("student_id").notNull(),
		field: text("field").notNull(),
		value: boolean("value").notNull(),
		source: text("source").notNull(), // "manual" | "upload" | "delete" | "reject"
		changedBy: integer("changed_by"),
		changedAt: timestamp("changed_at").defaultNow().notNull(),
	},
	(t) => [index("idx_pmb_checklist_history_student").on(t.studentId)],
);

export const pmbFormResponses = pgTable(
	"pmb_form_responses",
	{
		id: serial("id").primaryKey(),
		tokenId: integer("token_id")
			.references(() => pmbFormTokens.id)
			.unique()
			.notNull(),
		status: formResponseStatusEnum("status").default("PENDING"),

		// Tab 1: Keterangan Mahasiswa
		name: text("name").notNull(),
		nickname: text("nickname"),
		gender: text("gender"),
		birthPlace: text("birth_place"),
		birthDate: timestamp("birth_date"),
		religion: text("religion"),
		nationality: text("nationality"),
		addressStreet: text("address_street"),
		addressRt: text("address_rt"),
		addressRw: text("address_rw"),
		addressNo: text("address_no"),
		addressVillage: text("address_village"),
		addressDistrict: text("address_district"),
		addressCity: text("address_city"),
		addressProvince: text("address_province"),
		livingWith: text("living_with"),
		phone: text("phone"),
		email: text("email"),
		profilePhotoUrl: text("profile_photo_url"),

		// Tab 2: Pendidikan
		schoolOrigin: text("school_origin"),
		schoolAddress: text("school_address"),
		schoolMajor: text("school_major"),
		graduationYear: integer("graduation_year"),
		program: text("program"),
		subProgram: text("sub_program"),
		classType: text("class_type"),
		batch: integer("batch"),
		academicYear: text("academic_year"),

		// Tab 3: Kesehatan
		bloodType: text("blood_type"),
		diseaseHistory: text("disease_history"),
		congenitalDisease: text("congenital_disease"),
		height: decimal("height", { precision: 5, scale: 2 }),
		weight: decimal("weight", { precision: 5, scale: 2 }),
		clothingSize: text("clothing_size"),
		colorBlindTest: text("color_blind_test"),
		hasTattoo: boolean("has_tattoo").default(false),
		hasPiercingNonStandard: boolean("has_piercing_non_standard").default(false),
		hasMajorSurgeryHistory: boolean("has_major_surgery_history").default(false),
		hasChronicDisease: boolean("has_chronic_disease").default(false),
		mcuConsentAgreed: boolean("mcu_consent_agreed").default(false),

		// Tab 4: Ayah
		ayahName: text("ayah_name"),
		ayahBirthPlace: text("ayah_birth_place"),
		ayahBirthDate: timestamp("ayah_birth_date"),
		ayahReligion: text("ayah_religion"),
		ayahNationality: text("ayah_nationality"),
		ayahEducation: text("ayah_education"),
		ayahJob: text("ayah_job"),
		ayahAddress: text("ayah_address"),
		ayahPhone: text("ayah_phone"),
		ayahEmail: text("ayah_email"),
		ayahStatus: text("ayah_status"),

		// Tab 5: Ibu
		ibuName: text("ibu_name"),
		ibuBirthPlace: text("ibu_birth_place"),
		ibuBirthDate: timestamp("ibu_birth_date"),
		ibuReligion: text("ibu_religion"),
		ibuNationality: text("ibu_nationality"),
		ibuEducation: text("ibu_education"),
		ibuJob: text("ibu_job"),
		ibuAddress: text("ibu_address"),
		ibuPhone: text("ibu_phone"),
		ibuEmail: text("ibu_email"),
		ibuStatus: text("ibu_status"),

		// Tab 6: Wali
		waliName: text("wali_name"),
		waliBirthPlace: text("wali_birth_place"),
		waliBirthDate: timestamp("wali_birth_date"),
		waliReligion: text("wali_religion"),
		waliNationality: text("wali_nationality"),
		waliEducation: text("wali_education"),
		waliJob: text("wali_job"),
		waliAddress: text("wali_address"),
		waliPhone: text("wali_phone"),
		waliEmail: text("wali_email"),
		waliGuardianRelation: text("wali_guardian_relation"),

		// Tab 7: Informasi PMB & Referensi
		period: text("period"),
		rekomendasi: text("rekomendasi"),
		timVisit: text("tim_visit"),
		timSosialisasi: text("tim_sosialisasi"),
		roReferral: text("ro_referral"),
		mitraSponsor: text("mitra_sponsor"),
		koordinator: text("koordinator"),
		referralCategory: text("referral_category"),
		referralInstitutionName: text("referral_institution_name"),
		referralContactName: text("referral_contact_name"),
		referralContactPhone: text("referral_contact_phone"),

		// Tab 8: Kontak Darurat & Kawan
		// Kolom lama emergency_contact_name/phone/relation sengaja tidak dipetakan:
		// Drizzle (json_build_array) membatasi maks. 100 kolom per tabel pada query
		// relasional. Data lama dipindah ke emergency_contacts (lihat db/index.ts).
		emergencyContacts: jsonb("emergency_contacts")
			.$type<
				Array<{
					name: string;
					phone: string;
					relation: string;
					note?: string;
				}>
			>()
			.default([]),
		recommendedBy: text("recommended_by"),
		recommenderName: text("recommender_name"),
		// Isian tambahan form tautan (lihat lib/extra-data.ts)
		extraData: jsonb("extra_data")
			.$type<import("../../lib/extra-data").ExtraData>()
			.default({ hasBoneFracture: false, hasSurgery: false }),
		friendContacts: jsonb("friend_contacts")
			.$type<Array<{ name: string; phone: string; schoolOrRelation: string }>>()
			.default([]),

		// Metadata & Evaluasi
		rejectedTabs: jsonb("rejected_tabs").$type<number[]>().default([]),
		rejectedFields: jsonb("rejected_fields")
			.$type<
				Array<{
					fieldKey: string;
					fieldLabel: string;
					tabIndex: number;
					reason?: string;
				}>
			>()
			.default([]),
		submittedAt: timestamp("submitted_at").defaultNow().notNull(),
		processedAt: timestamp("processed_at"),
		processedBy: integer("processed_by").references(() => users.id),
		rejectionNotes: text("rejection_notes"),
		studentId: integer("student_id").references(() => students.id),
	},
	(t) => [index("idx_pmb_form_responses_student_id").on(t.studentId)],
);

// Gambar contoh pas foto yang bisa diganti Akademik (tanpa baris = pakai gambar bawaan di web).
export const pasFotoExamples = pgTable("pas_foto_examples", {
	typeKey: text("type_key").primaryKey(), // lihat PAS_FOTO_TYPES di lib/pas-foto.ts
	fileId: text("file_id").notNull(),
	updatedBy: integer("updated_by").references(() => users.id),
	updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
