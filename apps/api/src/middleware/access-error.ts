/**
 * Error untuk penolakan akses dari penjaga (guard) router.
 *
 * Penjaga MELEMPAR error ini alih-alih mengembalikan objek, supaya tipe
 * balasan setiap route (yang dibaca Eden Treaty di apps/web) tidak ikut
 * berubah. Bentuk balasannya dibuat di onError global (src/index.ts):
 * `{ success: false, code?, message, error }`.
 */
export class AccessError extends Error {
	constructor(
		public status: 401 | 403,
		message: string,
		public code?: string,
	) {
		super(message);
		this.name = "AccessError";
	}
}

export function toAccessErrorResponse(error: AccessError) {
	return {
		success: false,
		...(error.code ? { code: error.code } : {}),
		message: error.message,
		error: error.message,
	};
}
