/**
 * @module quota
 * @description Works out what a minter has used in the current period.
 */

import { BN } from "@coral-xyz/anchor";

const DAY = 24 * 60 * 60;
/** Must match `QuotaPeriod::seconds` in the program. Lifetime quotas have no length. */
const PERIOD_SECONDS: Record<string, number | undefined> = {
    daily: DAY,
    weekly: 7 * DAY,
    monthly: 30 * DAY,
};

/**
 * The program resets `used` on the next mint, so an account can still hold the amount of a
 * period that is over. This returns what the program would count right now.
 */
export function currentUsage(
    used: BN,
    period: string,
    periodStart: number,
    now = Math.floor(Date.now() / 1000),
): { used: BN; resetsAt: string | null } {
    const length = PERIOD_SECONDS[period];
    if (length === undefined) return { used, resetsAt: null };

    const periodsOver = Math.max(0, Math.floor((now - periodStart) / length));
    return {
        used: periodsOver > 0 ? new BN(0) : used,
        resetsAt: new Date((periodStart + (periodsOver + 1) * length) * 1000).toISOString(),
    };
}
