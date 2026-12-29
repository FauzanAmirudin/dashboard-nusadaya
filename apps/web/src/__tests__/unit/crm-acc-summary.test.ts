import { describe, expect, it } from "bun:test";
import { INDICATOR_TAB } from "@/components/panels/crm/CrmAccSummary";
import { calculateCrmChecklist } from "@/utils/panel-logic";

describe("CrmAccSummary", () => {
	it("setiap indikator checklist CRM punya tab (ODS 1–10 tidak hilang dari rincian)", () => {
		const { items } = calculateCrmChecklist({});
		const tanpaTab = items.filter((i) => !INDICATOR_TAB[i.name]);
		expect(tanpaTab).toEqual([]);
	});
});
