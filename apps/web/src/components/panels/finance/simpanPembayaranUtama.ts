interface SimpanPembayaranUtamaInput {
	studentId: number;
	fetchApi: (endpoint: string, options?: RequestInit) => Promise<Response>;
	formData: any;
	semesters: any[];
	talanganInstallments: any[];
	deletedInstallments: Array<{ semesterId: number; installmentId: number }>;
	deletedTalanganInstallmentIds: number[];
	isRegistrasiLunas: boolean;
}

/** Kirim seluruh perubahan Pembayaran Utama; mengembalikan respons simpan data utama. */
export async function simpanPembayaranUtama({
	studentId,
	fetchApi,
	formData,
	semesters,
	talanganInstallments,
	deletedInstallments,
	deletedTalanganInstallmentIds,
	isRegistrasiLunas,
}: SimpanPembayaranUtamaInput): Promise<Response> {
	// 1. Process Deleted Semester Installments
	for (const item of deletedInstallments) {
		if (item.installmentId > 0) {
			await fetchApi(
				`/students/${studentId}/finance/semesters/${item.semesterId.toString()}/installments/${item.installmentId.toString()}`,
				{ method: "DELETE" },
			);
		}
	}

	// 4. Process Staged Semester Updates & Installments
	for (const sem of semesters) {
		for (const inst of sem.installments || []) {
			let buktiBayarUrl = inst.buktiBayarUrl || "";
			if (inst.file) {
				const fd = new FormData();
				fd.append("file", inst.file);
				fd.append("studentId", studentId.toString());
				fd.append("category", "finance");
				fd.append("panel", "finance");
				fd.append("documentKey", `semester_${sem.semesterNumber}_inst`);
				const upRes = await fetchApi("/files/upload", {
					method: "POST",
					body: fd,
				});
				if (upRes.ok) {
					const upData = await upRes.json();
					if (upData?.data?.id) {
						buktiBayarUrl = `/files/${upData.data.id}/download`;
					}
				}
			}

			if (inst.isDraftNew) {
				await fetchApi(
					`/students/${studentId}/finance/semesters/${sem.id.toString()}/installments`,
					{
						method: "POST",
						body: JSON.stringify({
							nominalScheduled:
								inst.nominalScheduled !== undefined &&
								inst.nominalScheduled !== null
									? Number(inst.nominalScheduled)
									: Number(inst.nominalPaid) || 0,
							dueDate: inst.dueDate || null,
							status:
								inst.status ||
								(Number(inst.nominalPaid) > 0 ? "LUNAS" : "BELUM_BAYAR"),
							nominalPaid: Number(inst.nominalPaid) || 0,
							paymentDate: inst.paymentDate || null,
							notes: inst.notes || null,
							isTalangan: inst.isTalangan ?? false,
							installmentMonth: inst.installmentMonth,
							periodNotes: inst.periodNotes,
							buktiBayarUrl,
						}),
					},
				);
			} else if (inst.isDraftEdited && inst.id > 0) {
				await fetchApi(
					`/students/${studentId}/finance/semesters/${sem.id.toString()}/installments/${inst.id.toString()}`,
					{
						method: "PATCH",
						body: JSON.stringify({
							nominalScheduled:
								inst.nominalScheduled !== undefined &&
								inst.nominalScheduled !== null
									? Number(inst.nominalScheduled)
									: Number(inst.nominalPaid) || 0,
							dueDate: inst.dueDate || null,
							status:
								inst.status ||
								(Number(inst.nominalPaid) > 0 ? "LUNAS" : "BELUM_BAYAR"),
							nominalPaid: Number(inst.nominalPaid) || 0,
							paymentDate: inst.paymentDate || null,
							notes: inst.notes || null,
							isTalangan: inst.isTalangan,
							installmentMonth: inst.installmentMonth,
							periodNotes: inst.periodNotes,
							buktiBayarUrl,
						}),
					},
				);
			}
		}
	}

	// 5. Process Deleted Talangan Installments
	for (const id of deletedTalanganInstallmentIds) {
		if (id > 0) {
			await fetchApi(
				`/students/${studentId}/finance/talangan-installments/${id.toString()}`,
				{ method: "DELETE" },
			);
		}
	}

	// 6. Process Staged Talangan Installments
	for (const inst of talanganInstallments) {
		let buktiBayarUrl = inst.buktiBayarUrl || "";
		if (inst.file) {
			const fd = new FormData();
			fd.append("file", inst.file);
			fd.append("studentId", studentId.toString());
			fd.append("category", "finance");
			fd.append("panel", "finance");
			fd.append("documentKey", `talangan_${inst.stage}_inst`);
			const upRes = await fetchApi("/files/upload", {
				method: "POST",
				body: fd,
			});
			if (upRes.ok) {
				const upData = await upRes.json();
				if (upData?.data?.id) {
					buktiBayarUrl = `/files/${upData.data.id}/download`;
				}
			}
		}

		if (inst.isDraftNew) {
			await fetchApi(`/students/${studentId}/finance/talangan-installments`, {
				method: "POST",
				body: JSON.stringify({
					stage: inst.stage,
					nominalPaid: inst.nominalPaid,
					paymentDate: inst.paymentDate,
					notes: inst.notes,
					buktiBayarUrl,
				}),
			});
		} else if (inst.isDraftEdited && inst.id > 0) {
			await fetchApi(
				`/students/${studentId}/finance/talangan-installments/${inst.id.toString()}`,
				{
					method: "PATCH",
					body: JSON.stringify({
						nominalPaid: inst.nominalPaid,
						paymentDate: inst.paymentDate,
						notes: inst.notes,
						buktiBayarUrl,
					}),
				},
			);
		}
	}

	// 7. Save Main Finance Data
	const cleanData = { ...formData };
	delete cleanData.id;
	delete cleanData.studentId;
	delete cleanData.createdAt;
	delete cleanData.updatedAt;
	delete cleanData.isAcc;
	delete cleanData.accAt;
	delete cleanData.accBy;

	cleanData.registrasiStatus = Boolean(
		formData?.registrasiStatus || isRegistrasiLunas,
	);
	if (cleanData.registrasiStatus && !cleanData.registrasiPaidDate) {
		cleanData.registrasiPaidDate = new Date().toISOString();
	}

	const res = await fetchApi(`/students/${studentId}/finance`, {
		method: "PATCH",
		body: JSON.stringify(cleanData),
	});
	if (!res.ok) return res;

	const isTalangan = formData?.metodePembayaran === "dana_talangan";
	// Hanya semester yang baru dialihkan/dikembalikan: server menghitung ulang
	// status lunasnya, jadi semester yang tidak diubah tidak boleh ikut dikirim.
	for (const sem of semesters.filter((s) => s.isDraftEdited)) {
		const semRes = await fetchApi(
			`/students/${studentId}/finance/semesters/${sem.id.toString()}`,
			{
				method: "PATCH",
				body: JSON.stringify({ isTalangan: isTalangan && sem.isTalangan }),
			},
		);
		if (!semRes.ok) {
			const err = await semRes.json().catch(() => ({}));
			throw new Error(err.message || "Gagal mengalihkan biaya semester");
		}
	}
	return res;
}
