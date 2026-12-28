/**
 * @file tests/integration/sdk-hook.integration.ts
 * @description Checks that SSS-2 tokens created with the SDK can be transferred and seized.
 *
 * Transfers are built with spl-token's own helper, which is how wallets find the
 * hook accounts, so this fails if the SDK registers none or the wrong ones.
 */

import * as anchor from "@coral-xyz/anchor";
import { BN } from "@coral-xyz/anchor";
import { Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
    TOKEN_2022_PROGRAM_ID,
    createAssociatedTokenAccountInstruction,
    createTransferCheckedWithTransferHookInstruction,
    getAccount,
    getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { expect } from "chai";
import { QuotaPeriod, RoleType, SolanaStablecoin, sss2Preset } from "../../sdk/src";

// Not read from anchor.workspace: it caches the program with the provider set at that
// moment, which would change the commitment that the other test files run with
const PROGRAM_ID = new PublicKey("HLvhfKVfGfKXVNS9tZ1q7SNS4w9mQmcjre758QFhbZDZ");
const HOOK_PROGRAM_ID = new PublicKey("2wcwbEsw7rZ2t36qaDujHUc9HHrg3f5m4opcSHpixNUv");

describe("SDK — SSS-2 transfer hook", () => {
    const env = anchor.AnchorProvider.env();
    const provider = new anchor.AnchorProvider(env.connection, env.wallet, {
        commitment: "confirmed",
        preflightCommitment: "confirmed",
    });
    const { connection } = provider;
    const authority = provider.wallet.publicKey;

    const client = SolanaStablecoin.fromConfig(
        {
            rpcUrl: connection.rpcEndpoint,
            programId: PROGRAM_ID,
            hookProgramId: HOOK_PROGRAM_ID,
        },
        provider.wallet as any,
    );
    const holder = Keypair.generate();
    const receiver = Keypair.generate();
    const treasury = Keypair.generate();
    let mint: PublicKey;

    const send = (ixs: TransactionInstruction[], signers: Keypair[] = []) =>
        provider.sendAndConfirm(new Transaction().add(...ixs), signers);
    const ataOf = (owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, false, TOKEN_2022_PROGRAM_ID);
    const balanceOf = async (owner: PublicKey) =>
        Number((await getAccount(connection, ataOf(owner), "confirmed", TOKEN_2022_PROGRAM_ID)).amount);
    const transfer = async (amount: bigint) =>
        send(
            [
                await createTransferCheckedWithTransferHookInstruction(
                    connection, ataOf(holder.publicKey), mint, ataOf(receiver.publicKey), holder.publicKey,
                    amount, 6, [], "confirmed", TOKEN_2022_PROGRAM_ID,
                ),
            ],
            [holder],
        );

    it("creates the token with the longest allowed metadata in one transaction", async () => {
        const uri = "https://example.com/".padEnd(200, "x");
        const init = await client.initialize(authority, {
            ...sss2Preset("N".repeat(32), "S".repeat(10), uri, HOOK_PROGRAM_ID),
            defaultAccountFrozen: false,
        });
        await send(init.instructions, [init.mintKeypair]);
        mint = init.mint;

        await send(await client.updateMinter(mint, authority, authority, new BN(1_000_000), QuotaPeriod.Lifetime));
        await send(await client.mintTokens(mint, authority, holder.publicKey, new BN(1_000)));
        await send([receiver, treasury].map(({ publicKey }) =>
            createAssociatedTokenAccountInstruction(authority, ataOf(publicKey), publicKey, mint, TOKEN_2022_PROGRAM_ID)
        ));
    });

    it("transfers tokens through the hook", async () => {
        await transfer(400n);
        expect(await balanceOf(receiver.publicKey)).to.equal(400);
    });

    it("blocks transfers while paused", async () => {
        await send(await client.pause(mint, authority, RoleType.MasterAuthority));
        let logs = "";
        try {
            await transfer(1n);
        } catch (err: any) {
            logs = (err.logs ?? []).join("\n");
        }
        expect(logs).to.include("TokensPaused");
        await send(await client.unpause(mint, authority, RoleType.MasterAuthority));
    });

    it("seizes tokens without being given the hook accounts", async () => {
        const compliance = client.compliance(mint);
        await send([
            ...(await client.updateRoles(mint, authority, authority, RoleType.Blacklister, true)),
            ...(await client.updateRoles(mint, authority, authority, RoleType.Seizer, true)),
            ...(await compliance.addToBlacklist(authority, holder.publicKey, "integration test")),
        ]);
        await send(await compliance.seize(authority, holder.publicKey, ataOf(holder.publicKey), ataOf(treasury.publicKey)));

        expect(await balanceOf(holder.publicKey)).to.equal(0);
        expect(await balanceOf(treasury.publicKey)).to.equal(600);
    });
});
