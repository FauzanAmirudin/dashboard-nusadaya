import {
	index,
	integer,
	pgTable,
	serial,
	text,
	timestamp,
} from "drizzle-orm/pg-core";
import { users } from "./shared";

// Notifikasi di aplikasi (keputusan P3, 9 Des 2026). Tanpa email/WhatsApp.
export const notifications = pgTable(
	"notifications",
	{
		id: serial("id").primaryKey(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		title: text("title").notNull(),
		body: text("body"),
		/** Halaman tujuan saat notifikasi dibuka, mis. "/mahasiswa/kuliah". */
		link: text("link"),
		readAt: timestamp("read_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [index("idx_notifications_user").on(t.userId, t.createdAt)],
);
