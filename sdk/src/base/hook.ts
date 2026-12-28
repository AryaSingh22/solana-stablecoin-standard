/**
 * @module base/hook
 * @description Transfer hook helpers — registering and resolving the accounts the hook needs.
 *
 * Token-2022 can only call the hook on a mint whose ExtraAccountMetaList exists.
 * Until it does, every transfer and seizure on that mint fails.
 */

import {
    AccountMeta,
    PublicKey,
    SystemProgram,
    TransactionInstruction,
} from "@solana/web3.js";
import {
    findBlacklistPda,
    findExtraAccountMetaListPda,
    findPauseStatePda,
} from "../pda";

/** Anchor discriminator: sha256("global:initialize_extra_account_meta_list")[..8]. */
const REGISTER_DISCRIMINATOR = Buffer.from([92, 197, 174, 197, 41, 124, 19, 3]);

/**
 * Builds the instruction that registers the hook's extra accounts for a mint.
 *
 * `initialize` already includes it for mints with a transfer hook. Use it directly
 * only for mints that were created without it. It fails if the list already exists.
 *
 * @param payer - Pays the rent of the ExtraAccountMetaList account
 * @param mint - The Token-2022 mint address
 * @param programId - The SSS-Token program ID
 * @param hookProgramId - The transfer hook program ID
 */
export function registerTransferHook(
    payer: PublicKey,
    mint: PublicKey,
    programId: PublicKey,
    hookProgramId: PublicKey,
): TransactionInstruction {
    const [extraMetasPda] = findExtraAccountMetaListPda(mint, hookProgramId);

    return new TransactionInstruction({
        programId: hookProgramId,
        keys: [
            { pubkey: payer, isSigner: true, isWritable: true },
            { pubkey: extraMetasPda, isSigner: false, isWritable: true },
            { pubkey: mint, isSigner: false, isWritable: false },
            { pubkey: programId, isSigner: false, isWritable: false },
            { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        data: REGISTER_DISCRIMINATOR,
    });
}

/**
 * Returns the accounts Token-2022 needs to call the hook during a transfer.
 *
 * @param mint - The Token-2022 mint address
 * @param transferAuthority - Who signs the transfer. For a seizure this is the config PDA.
 * @param destinationOwner - The wallet that owns the destination token account
 * @param programId - The SSS-Token program ID
 * @param hookProgramId - The transfer hook program ID
 */
export function getTransferHookAccounts(
    mint: PublicKey,
    transferAuthority: PublicKey,
    destinationOwner: PublicKey,
    programId: PublicKey,
    hookProgramId: PublicKey,
): AccountMeta[] {
    return [
        programId,
        findPauseStatePda(mint, programId)[0],
        findBlacklistPda(mint, transferAuthority, programId)[0],
        findBlacklistPda(mint, destinationOwner, programId)[0],
        hookProgramId,
        findExtraAccountMetaListPda(mint, hookProgramId)[0],
    ].map((pubkey) => ({ pubkey, isSigner: false, isWritable: false }));
}
