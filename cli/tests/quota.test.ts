import { describe, it, expect } from "vitest";
import { BN } from "@coral-xyz/anchor";
import { currentUsage } from "../src/quota";

const DAY = 24 * 60 * 60;
const START = 1_000_000;
const usage = (period: string, now: number) => {
    const { used, resetsAt } = currentUsage(new BN(900), period, START, now);
    return { used: used.toNumber(), resetsAt: resetsAt && Date.parse(resetsAt) / 1000 };
};

describe("currentUsage", () => {
    it("keeps the used amount until the period is over", () => {
        expect(usage("daily", START + DAY - 1)).toEqual({ used: 900, resetsAt: START + DAY });
        expect(usage("daily", START + DAY)).toEqual({ used: 0, resetsAt: START + 2 * DAY });
    });

    it("keeps the schedule after idle periods", () => {
        expect(usage("weekly", START + 15 * DAY)).toEqual({ used: 0, resetsAt: START + 21 * DAY });
    });

    it("never resets a lifetime quota", () => {
        expect(usage("lifetime", START + 1000 * DAY)).toEqual({ used: 900, resetsAt: null });
    });
});
