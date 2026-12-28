/**
 * @module parse
 * @description Parsing of option values. Unknown values are errors, never a silent default.
 */

import { QuotaPeriod, RoleType } from "@stbr/sss-token";

const PRESETS = { sss1: "sss1", sss2: "sss2" } as const;
export type Preset = keyof typeof PRESETS;

const ROLES: Record<string, RoleType> = {
    minter: RoleType.Minter,
    burner: RoleType.Burner,
    pauser: RoleType.Pauser,
    blacklister: RoleType.Blacklister,
    seizer: RoleType.Seizer,
};

const PERIODS: Record<string, QuotaPeriod> = {
    daily: QuotaPeriod.Daily,
    weekly: QuotaPeriod.Weekly,
    monthly: QuotaPeriod.Monthly,
    lifetime: QuotaPeriod.Lifetime,
};

function parseChoice<T>(what: string, choices: Record<string, T>, value: string): T {
    const key = String(value).toLowerCase();
    if (!Object.hasOwn(choices, key)) {
        throw new Error(`Unknown ${what}: ${value}. Use one of: ${Object.keys(choices).join(", ")}`);
    }
    return choices[key];
}

export const parsePreset = (value: string): Preset => parseChoice<Preset>("preset", PRESETS, value);
export const parseRoleType = (value: string): RoleType => parseChoice("role", ROLES, value);
export const parseQuotaPeriod = (value: string): QuotaPeriod => parseChoice("quota period", PERIODS, value);
