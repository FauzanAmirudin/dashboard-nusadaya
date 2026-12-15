import { afterEach, describe, expect, it } from "bun:test";
import { OTP_CONFIG } from "../../config/otp.config";

const env = process.env as Record<string, string | undefined>;
const orig = { n: env.NODE_ENV, t: env.OTP_TRIAL_MODE };

afterEach(() => {
	env.NODE_ENV = orig.n;
	env.OTP_TRIAL_MODE = orig.t;
});

describe("OTP_CONFIG.TRIAL_MODE", () => {
	it("mati bila flag tidak diset", () => {
		env.NODE_ENV = "development";
		env.OTP_TRIAL_MODE = undefined;
		expect(OTP_CONFIG.TRIAL_MODE).toBe(false);
	});
	it("hidup hanya bila flag true di non-produksi", () => {
		env.NODE_ENV = "development";
		env.OTP_TRIAL_MODE = "true";
		expect(OTP_CONFIG.TRIAL_MODE).toBe(true);
	});
	it("tetap mati di produksi walau flag true", () => {
		env.NODE_ENV = "production";
		env.OTP_TRIAL_MODE = "true";
		expect(OTP_CONFIG.TRIAL_MODE).toBe(false);
	});
});
