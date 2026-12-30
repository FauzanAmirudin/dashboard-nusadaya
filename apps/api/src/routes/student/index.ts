import { Elysia } from "elysia";
import { cacheInvalidatePattern } from "../../lib/cache";
import { reconcileInternshipAcc } from "../../lib/magang-prerequisites";
import { notifyFromStudentUrl } from "../../lib/realtime";
import { studentAccessGuard } from "../../middleware/student-access";
import { academicRoutes } from "./academic";
import { academicYearsRoutes } from "./academic-years";
import { agencyPaymentsRoutes } from "./agency-payments";
import { coreRoutes } from "./core";
import { crmRoutes } from "./crm";
import { crmAccRoutes } from "./crm-acc";
import { crmDocumentRoutes } from "./crm-documents";
import { crmKehadiranRoutes } from "./crm-kehadiran";
import { departureAssessmentRoutes } from "./departure-assessment";
import { documentsRoutes } from "./documents";
import { finalDecisionRoutes } from "./final-decision";
import { financeRoutes } from "./finance";
import { financeSemestersRoutes } from "./finance-semesters";
import { internalNotesRoutes } from "./internal-notes";
import { internshipRoutes } from "./internship";
import { paRoutes } from "./pa";
import { pmbRoutes } from "./pmb";
import { rumahJuangRoutes } from "./rumah-juang";
import { statusRoutes } from "./status";

export const studentsRouter = new Elysia({ prefix: "/students" })
	.use(studentAccessGuard)
	// Prasyarat Magang (ACC PMB/CRM/Akademik, pembayaran) bisa gugur di panel
	// mana pun: ACC Magang dievaluasi ulang sebelum respons dikirim
	.onAfterHandle(async (context) => {
		const { request, set } = context;
		if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return;
		if ((typeof set.status === "number" ? set.status : 200) >= 400) return;
		const studentId = Number(
			new URL(request.url).pathname.match(/^\/students\/(\d+)\//)?.[1],
		);
		if (!studentId) return;
		await reconcileInternshipAcc(studentId, {
			user: (context as any).user,
			request,
		}).catch((err) =>
			console.error("[Magang] Gagal mengevaluasi ulang ACC:", err),
		);
	})
	.onAfterResponse(async ({ request, set }) => {
		if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
			const status = typeof set.status === "number" ? set.status : 200;
			if (status < 400) {
				await Promise.all([
					cacheInvalidatePattern("cache:students:*"),
					cacheInvalidatePattern("cache:student:*"),
					cacheInvalidatePattern("cache:mahasiswa:*"),
					cacheInvalidatePattern("cache:dashboard:*"),
				]);
				// Beri tahu layar lain setelah cache bersih
				notifyFromStudentUrl(request.url);
			}
		}
	})
	.use(departureAssessmentRoutes)
	.use(coreRoutes)
	.use(statusRoutes)
	.use(pmbRoutes)
	.use(rumahJuangRoutes)
	.use(crmRoutes)
	.use(crmKehadiranRoutes)
	.use(crmAccRoutes)
	.use(crmDocumentRoutes)
	.use(financeRoutes)
	.use(financeSemestersRoutes)
	.use(agencyPaymentsRoutes)
	.use(academicRoutes)
	.use(academicYearsRoutes)
	.use(paRoutes)
	.use(internshipRoutes)
	.use(finalDecisionRoutes)
	.use(internalNotesRoutes)
	.use(documentsRoutes);
