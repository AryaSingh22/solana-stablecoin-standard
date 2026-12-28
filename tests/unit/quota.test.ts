/**
 * @file tests/unit/quota.test.ts
 * @description Minter quota periods, and the mint service's instructions.
 *
 * Anchor.toml preloads the quota accounts used here, because a validator's clock cannot be
 * moved to the end of a period. The exact boundaries are covered by the Rust tests in
 * programs/sss-token/tests/test_state.rs. Needs a fresh validator, like `anchor test` starts.
 */

import * as anchor from "@coral-xyz/anchor";
import { BN } from "@coral-xyz/anchor";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { expect } from "chai";
import { QuotaPeriod, RoleType, SolanaStablecoin, findConfigPda, findQuotaPda, sss1Preset } from "../../sdk/src";
import { burnInstruction, decodeQuota, mintInstruction } from "../../services/mint-service/src/program";

const PROGRAM_ID = new PublicKey("HLvhfKVfGfKXVNS9tZ1q7SNS4w9mQmcjre758QFhbZDZ");
const HOOK_PROGRAM_ID = new PublicKey("2wcwbEsw7rZ2t36qaDujHUc9HHrg3f5m4opcSHpixNUv");
const DAY = 24 * 60 * 60;

// Must match the seeds in tests/fixtures/generate.js
const testKeypair = (seed: number) => Keypair.fromSeed(Buffer.alloc(32, seed));

describe("Minter quota", function () {
    this.timeout(60_000);

    const env = anchor.AnchorProvider.env();
    const provider = new anchor.AnchorProvider(env.connection, env.wallet, {
        commitment: "confirmed",
        preflightCommitment: "confirmed",
    });
    const { connection } = provider;
    const authority = provider.wallet.publicKey;
    const client = SolanaStablecoin.fromConfig({
        rpcUrl: connection.rpcEndpoint,
        programId: PROGRAM_ID,
        hookProgramId: HOOK_PROGRAM_ID,
    });

    const mintKeypair = testKeypair(1);
    const mint = mintKeypair.publicKey;
    const [periodOver, oldLayout, oldLayout2] = [testKeypair(2), testKeypair(3), testKeypair(4)];
    const recipient = Keypair.generate().publicKey;

    /** Returns "" if the transaction succeeded, its error and logs otherwise. */
    const send = async (instructions: TransactionInstruction[], signers: Keypair[] = []): Promise<string> => {
        try {
            await provider.sendAndConfirm(new Transaction().add(...instructions), signers);
            return "";
        } catch (err: any) {
            return [`failed: ${err.message}`, ...(err.logs ?? [])].join("\n");
        }
    };
    const mintTokens = async (minter: Keypair, amount: number) =>
        send(await client.mintTokens(mint, minter.publicKey, recipient, new BN(amount)), [minter]);
    const quotaData = async (minter: PublicKey) =>
        (await connection.getAccountInfo(findQuotaPda(mint, minter, PROGRAM_ID)[0], "confirmed"))!.data;

    before(async () => {
        const init = await client.initialize(authority, sss1Preset("Quota USD", "QUSD", "https://example.com"), mintKeypair);
        expect(await send(init.instructions, [mintKeypair])).to.equal("");

        for (const { publicKey } of [periodOver, oldLayout, oldLayout2]) {
            await connection.confirmTransaction(await connection.requestAirdrop(publicKey, LAMPORTS_PER_SOL), "confirmed");
            // Grants the role only, which leaves the preloaded quota as it is
            expect(await send(await client.updateRoles(mint, authority, publicKey, RoleType.Minter, true))).to.equal("");
        }
    });

    it("allows the full limit again once the period is over, but not more", async () => {
        // The quota is used up, and its daily period started in 1970
        expect(await mintTokens(periodOver, 1001)).to.include("MinterQuotaExceeded");
        expect(await mintTokens(periodOver, 1000)).to.equal("");
        expect(await mintTokens(periodOver, 1)).to.include("MinterQuotaExceeded");

        const quota = (await client.getMinterQuota(mint, periodOver.publicKey))!;
        const age = Date.now() / 1000 - quota.periodStart.toNumber();
        expect(quota.used.toNumber()).to.equal(1000);
        expect(quota.periodStart.toNumber() % DAY).to.equal(0); // still on its original schedule
        expect(age).to.be.within(-60, DAY + 60);
    });

    it("keeps the used amount when an old account is upgraded", async () => {
        const minter = oldLayout.publicKey;
        expect(await mintTokens(oldLayout, 1)).to.include("failed");

        const [upgrade] = await client.migrateMinterQuota(mint, authority, minter);
        expect(await send([upgrade])).to.equal("");
        expect(await mintTokens(oldLayout, 401)).to.include("MinterQuotaExceeded");
        expect(await mintTokens(oldLayout, 400)).to.equal("");

        expect(await client.migrateMinterQuota(mint, authority, minter)).to.have.length(0);
        expect(await send([upgrade])).to.include("InvalidConfig");
    });

    it("upgrades an old account and sets a new quota in one transaction", async () => {
        const minter = oldLayout2.publicKey;
        const upgrade = await client.migrateMinterQuota(mint, authority, minter);
        const update = await client.updateMinter(mint, authority, minter, new BN(50), QuotaPeriod.Monthly);
        expect(await send([...upgrade, ...update])).to.equal("");
        expect(await mintTokens(oldLayout2, 50)).to.equal("");
        expect(await mintTokens(oldLayout2, 1)).to.include("MinterQuotaExceeded");

        // The upgrade refuses every other kind of account
        const target = upgrade[0].keys.find((key) => key.isWritable && !key.isSigner)!;
        target.pubkey = findConfigPda(mint, PROGRAM_ID)[0];
        expect(await send(upgrade)).to.include("InvalidConfig");
    });

    it("mint service: mints, burns and reads the quota", async () => {
        const quota = await client.updateMinter(mint, authority, authority, new BN(1000), QuotaPeriod.Daily);
        const burner = await client.updateRoles(mint, authority, authority, RoleType.Burner, true);
        expect(await send([...quota, ...burner])).to.equal("");

        expect(await send([mintInstruction(PROGRAM_ID, mint, authority, authority, 700n)])).to.equal("");
        expect(await send([burnInstruction(PROGRAM_ID, mint, authority, 200n)])).to.equal("");
        expect(await send([mintInstruction(PROGRAM_ID, mint, authority, authority, 301n)])).to.include("MinterQuotaExceeded");

        const data = await quotaData(authority);
        const now = Math.floor(Date.now() / 1000);
        expect(decodeQuota(data, now)).to.deep.equal({ limit: 1000n, used: 700n, period: "daily" });
        expect(decodeQuota(data, now + 2 * DAY)).to.deep.equal({ limit: 1000n, used: 0n, period: "daily" });
    });
});
