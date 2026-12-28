/**
 * @module program
 * @description Instructions and accounts of the SSS-Token program that this service uses.
 *
 * Discriminators, account order and layouts must match the program's IDL (sdk/src/idl.json).
 */

import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import {
    ASSOCIATED_TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
    getAssociatedTokenAddressSync,
} from "@solana/spl-token";

const MINT_TOKENS = Buffer.from([59, 132, 24, 246, 122, 39, 8, 243]);
const BURN_TOKENS = Buffer.from([76, 15, 51, 254, 229, 215, 121, 66]);

const ROLE_MINTER = 1;
const ROLE_BURNER = 2;

const pda = (programId: PublicKey, ...seeds: (string | PublicKey | number)[]): PublicKey =>
    PublicKey.findProgramAddressSync(
        seeds.map((seed) =>
            typeof seed === "string" ? Buffer.from(seed)
                : typeof seed === "number" ? Buffer.from([seed])
                    : seed.toBuffer(),
        ),
        programId,
    )[0];

const readonly = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false });
const writable = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: true });
const signer = (pubkey: PublicKey) => ({ pubkey, isSigner: true, isWritable: true });

function withAmount(discriminator: Buffer, amount: bigint): Buffer {
    const data = Buffer.alloc(16);
    discriminator.copy(data);
    data.writeBigUInt64LE(amount, 8);
    return data;
}

/** Mints to the recipient's associated token account, which the program creates if needed. */
export function mintInstruction(
    programId: PublicKey,
    mint: PublicKey,
    minter: PublicKey,
    recipient: PublicKey,
    amount: bigint,
): TransactionInstruction {
    return new TransactionInstruction({
        programId,
        keys: [
            signer(minter),
            writable(pda(programId, "stablecoin_config", mint)),
            readonly(pda(programId, "pause_state", mint)),
            readonly(pda(programId, "role", mint, minter, ROLE_MINTER)),
            writable(pda(programId, "minter_quota", mint, minter)),
            writable(mint),
            writable(getAssociatedTokenAddressSync(mint, recipient, true, TOKEN_2022_PROGRAM_ID)),
            readonly(recipient),
            readonly(TOKEN_2022_PROGRAM_ID),
            readonly(ASSOCIATED_TOKEN_PROGRAM_ID),
            readonly(SystemProgram.programId),
        ],
        data: withAmount(MINT_TOKENS, amount),
    });
}

/** Burns from the burner's own associated token account. */
export function burnInstruction(
    programId: PublicKey,
    mint: PublicKey,
    burner: PublicKey,
    amount: bigint,
): TransactionInstruction {
    return new TransactionInstruction({
        programId,
        keys: [
            signer(burner),
            writable(pda(programId, "stablecoin_config", mint)),
            readonly(pda(programId, "pause_state", mint)),
            readonly(pda(programId, "role", mint, burner, ROLE_BURNER)),
            writable(mint),
            writable(getAssociatedTokenAddressSync(mint, burner, true, TOKEN_2022_PROGRAM_ID)),
            readonly(TOKEN_2022_PROGRAM_ID),
        ],
        data: withAmount(BURN_TOKENS, amount),
    });
}

export const quotaAddress = (programId: PublicKey, mint: PublicKey, minter: PublicKey): PublicKey =>
    pda(programId, "minter_quota", mint, minter);

const DAY = 24 * 60 * 60;
/** In the order of the program's `QuotaPeriod`. Lifetime quotas have no length. */
const PERIODS = [
    { name: "daily", seconds: DAY },
    { name: "weekly", seconds: 7 * DAY },
    { name: "monthly", seconds: 30 * DAY },
    { name: "lifetime", seconds: null },
];

/**
 * Decodes a `MinterQuota` account. The program resets `used` on the next mint, so this
 * reports 0 once the stored period is over. A limit of 0 means unlimited.
 */
export function decodeQuota(data: Buffer, now = Math.floor(Date.now() / 1000)) {
    const limit = data.readBigUInt64LE(72);
    const used = data.readBigUInt64LE(80);
    const { name, seconds } = PERIODS[data.readUInt8(88)];
    const periodStart = Number(data.readBigInt64LE(90));
    const isOver = seconds !== null && now - periodStart >= seconds;

    return { limit, used: isOver ? 0n : used, period: name };
}
