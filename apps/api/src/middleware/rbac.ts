import { Elysia } from "elysia";
import { hasRole } from "../lib/permissions";
import { authSetup, buildUnauthorizedResponse } from "./auth";

export const requireRole = (allowedRoles: string[]) => {
	// "scoped": berlaku untuk router yang memakai plugin ini. Tanpa itu hook
	// hanya berlaku di dalam plugin sendiri dan tidak memblokir apa pun.
	return new Elysia()
		.use(authSetup)
		.onBeforeHandle({ as: "scoped" }, (context: any) => {
			const user = context.user;
			if (!user) {
				context.set.status = 401;
				return buildUnauthorizedResponse(context.sessionStatus, "Unauthorized");
			}
			if (!hasRole(user, ...allowedRoles)) {
				context.set.status = 403;
				return {
					success: false,
					code: "FORBIDDEN",
					error: "Forbidden: Insufficient privileges",
					message: "Forbidden: Insufficient privileges",
				};
			}
		});
};
