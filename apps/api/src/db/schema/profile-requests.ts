import {
	index,
	integer,
	pgTable,
	serial,
	text,
	timestamp,
} from "drizzle-orm/pg-core";
import { students, users } from "./shared";

// ─────────────────────────────────────────────────────────────────────────────
// Pengajuan ubah data profil yang butuh ACC Akademik (keputusan P4, 9 Des 2026).
// field: "birthDate" (dipakai sandi awal & PDDIKTI) | "parentName"
// status: "menunggu" | "disetujui" | "ditolak"
// ─────────────────────────────────────────────────────────────────────────────
export const profileChangeRequests = pgTable(
	"profile_change_requests",
	{
		id: serial("id").primaryKey(),
		studentId: integer("student_id")
			.notNull()
			.references(() => students.id, { onDelete: "cascade" }),
		field: text("field").notNull(),
		oldValue: text("old_value"),
		newValue: text("new_value").notNull(),
		status: text("status").notNull().default("menunggu"),
		note: text("note"),
		reviewedBy: integer("reviewed_by").references(() => users.id),
		reviewedAt: timestamp("reviewed_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [
		index("idx_profile_requests_student").on(t.studentId),
		index("idx_profile_requests_status").on(t.status),
	],
);
