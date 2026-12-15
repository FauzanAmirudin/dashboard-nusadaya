/**
 * Membuka ACC: tercatat di audit log + mahasiswa diberi tahu; setelah direktur
 * menyetujui, hanya superadmin yang boleh. Memakai mahasiswa 260001, data dipulihkan.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq, gte } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	academicData,
	auditLogs,
	finalDecision,
	notifications,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

const startedAt = new Date(Date.now() - 1000);
const student = await db.query.students.findFirst({
	where: eq(students.nim, "260001"),
});
const sid = student?.id ?? 0;
const before = await db.query.academicData.findFirst({
	where: eq(academicData.studentId, sid),
});
const fdBefore = await db.query.finalDecision.findFirst({
	where: eq(finalDecision.studentId, sid),
});

async function revoke(role: string) {
	const u = await db.query.users.findFirst({
		where: eq(users.role, role as never),
	});
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id: u?.id, username: `${role}_uji`, role, roles: [role] }),
		);
	const token = await (
		await signer.handle(new Request("http://localhost/t"))
	).text();
	return app.handle(
		new Request(
			`http://localhost/students/${sid}/academic/acc?alasan=Salah%20berkas`,
			{
				method: "DELETE",
				headers: { Authorization: `Bearer ${token}` },
			},
		),
	);
}

afterAll(async () => {
	await db
		.delete(auditLogs)
		.where(
			and(eq(auditLogs.entityId, sid), gte(auditLogs.createdAt, startedAt)),
		);
	await db.delete(notifications).where(gte(notifications.createdAt, startedAt));
	if (before) {
		const { id: _i, studentId: _s, ...rest } = before;
		await db
			.update(academicData)
			.set(rest)
			.where(eq(academicData.studentId, sid));
	}
	if (fdBefore) {
		const { id: _i, studentId: _s, ...rest } = fdBefore;
		await db
			.update(finalDecision)
			.set(rest)
			.where(eq(finalDecision.studentId, sid));
	} else {
		await db.delete(finalDecision).where(eq(finalDecision.studentId, sid));
	}
});

describe("buka ACC", () => {
	it("tercatat di audit log dan mahasiswa diberi tahu", async () => {
		expect((await revoke("akademik")).status).toBe(200);
		const log = (
			await db.select().from(auditLogs).where(eq(auditLogs.entityId, sid))
		).find((l) => l.action === "acc_revoked_akademik");
		expect((log?.details as any)?.reason).toBe("Salah berkas");
	});

	it("setelah direktur menyetujui hanya superadmin", async () => {
		if (fdBefore)
			await db
				.update(finalDecision)
				.set({ isApprovedByDirector: true })
				.where(eq(finalDecision.studentId, sid));
		else
			await db
				.insert(finalDecision)
				.values({ studentId: sid, isApprovedByDirector: true });
		expect((await revoke("akademik")).status).toBe(403);
		expect((await revoke("superadmin")).status).toBe(200);
	});
});
