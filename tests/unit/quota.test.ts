/**
 * @file tests/unit/quota.test.ts
 * @description Minter quotas over time, and the mint service's instructions.
 *
 * Runs the built program in LiteSVM, because a test validator cannot skip days.
 */

import { Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";
import { expect } from "chai";
import { QuotaPeriod, RoleType, SolanaStablecoin, findConfigPda, findQuotaPda, sss1Preset } from "../../sdk/src";
import { burnInstruction, decodeQuota, mintInstruction } from "../../services/mint-service/src/program";

const PROGRAM_ID = new PublicKey("HLvhfKVfGfKXVNS9tZ1q7SNS4w9mQmcjre758QFhbZDZ");
const HOOK_PROGRAM_ID = new PublicKey("2wcwbEsw7rZ2t36qaDujHUc9HHrg3f5m4opcSHpixNUv");
const DAY = 24 * 60 * 60;
const START = 1_800_000_000;

// LiteSVM's native code leaves the FPU in a state that aborts Node 20 in its garbage collector
const isSupported = Number(process.versions.node.split(".")[0]) >= 22;

(isSupported ? describe : describe.skip)("Minter quota (needs Node 22 or newer)", () => {
    let svm: LiteSVM;
    let client: SolanaStablecoin;
    let mint: PublicKey;
    let quotaPda: PublicKey;
    const authority = Keypair.generate();
    const me = authority.publicKey;
    const recipient = Keypair.generate().publicKey;

    const setTime = (seconds: number) => {
        const clock = svm.getClock();
        clock.unixTimestamp = BigInt(seconds);
        svm.setClock(clock);
    };
    /** Returns "" if the transaction succeeded, its logs otherwise. */
    const send = (instructions: TransactionInstruction[], signers: Keypair[] = []): string => {
        svm.expireBlockhash();
        const tx = new Transaction().add(...instructions);
        tx.recentBlockhash = svm.latestBlockhash();
        tx.feePayer = me;
        tx.sign(authority, ...signers);
        const result = svm.sendTransaction(tx);
        return result instanceof FailedTransactionMetadata ? `failed\n${result.meta().logs().join("\n")}` : "";
    };
    const setQuota = async (limit: number, period: QuotaPeriod) =>
        send(await client.updateMinter(mint, me, me, new BN(limit), period));
    const mintTokens = async (amount: number) => send(await client.mintTokens(mint, me, recipient, new BN(amount)));
    const quotaData = () => Buffer.from(svm.getAccount(quotaPda)!.data);

    beforeEach(async () => {
        svm = new LiteSVM();
        svm.addProgramFromFile(PROGRAM_ID, "target/deploy/sss_token.so");
        svm.airdrop(me, BigInt(100 * LAMPORTS_PER_SOL));
        setTime(START);

        client = SolanaStablecoin.fromConfig({
            rpcUrl: "http://127.0.0.1:8899",
            programId: PROGRAM_ID,
            hookProgramId: HOOK_PROGRAM_ID,
        });
        // The only RPC call that these tests make through the SDK
        (client.connection as any).getAccountInfo = async (key: PublicKey) => svm.getAccount(key);

        const init = await client.initialize(me, sss1Preset("Quota USD", "QUSD", "https://example.com"));
        expect(send(init.instructions, [init.mintKeypair])).to.equal("");
        mint = init.mint;
        quotaPda = findQuotaPda(mint, me, PROGRAM_ID)[0];
    });

    it("allows the full limit again once the period is over", async () => {
        await setQuota(1000, QuotaPeriod.Daily);
        expect(await mintTokens(1000)).to.equal("");

        setTime(START + DAY - 1);
        expect(await mintTokens(1)).to.include("MinterQuotaExceeded");

        setTime(START + DAY);
        expect(await mintTokens(1001)).to.include("MinterQuotaExceeded");
        expect(await mintTokens(1000)).to.equal("");
        expect(await mintTokens(1)).to.include("MinterQuotaExceeded");
    });

    it("does not add up the allowance of idle periods", async () => {
        await setQuota(1000, QuotaPeriod.Weekly);
        setTime(START + 70 * DAY);
        expect(await mintTokens(1001)).to.include("MinterQuotaExceeded");
        expect(await mintTokens(1000)).to.equal("");
        expect(await mintTokens(1)).to.include("MinterQuotaExceeded");
    });

    it("never resets a lifetime quota", async () => {
        await setQuota(1000, QuotaPeriod.Lifetime);
        expect(await mintTokens(1000)).to.equal("");
        setTime(START + 5000 * DAY);
        expect(await mintTokens(1)).to.include("MinterQuotaExceeded");
    });

    describe("account in the old layout", () => {
        beforeEach(async () => {
            await setQuota(1000, QuotaPeriod.Daily);
            await mintTokens(600);
            const account = svm.getAccount(quotaPda)!;
            svm.setAccount(quotaPda, {
                ...account,
                data: account.data.slice(0, 90),
                lamports: Number(svm.minimumBalanceForRentExemption(90n)),
            });
            setTime(START + 3 * DAY);
        });

        it("keeps the used amount when upgraded, and resets a period later", async () => {
            expect(await mintTokens(1)).to.include("failed");
            expect(send(await client.migrateMinterQuota(mint, me, me))).to.equal("");

            expect(await mintTokens(401)).to.include("MinterQuotaExceeded");
            expect(await mintTokens(400)).to.equal("");
            setTime(START + 4 * DAY);
            expect(await mintTokens(1000)).to.equal("");
        });

        it("can be upgraded and given a new quota in one transaction", async () => {
            const upgrade = await client.migrateMinterQuota(mint, me, me);
            const update = await client.updateMinter(mint, me, me, new BN(50), QuotaPeriod.Monthly);
            expect(send([...upgrade, ...update])).to.equal("");
            expect(await mintTokens(50)).to.equal("");
            expect(await mintTokens(1)).to.include("MinterQuotaExceeded");
        });

        it("is upgraded only once, and nothing else can be", async () => {
            const [upgrade] = await client.migrateMinterQuota(mint, me, me);
            expect(send([upgrade])).to.equal("");
            expect(await client.migrateMinterQuota(mint, me, me)).to.have.length(0);
            expect(send([upgrade])).to.include("InvalidConfig");

            const target = upgrade.keys.find((key) => key.pubkey.equals(quotaPda))!;
            target.pubkey = findConfigPda(mint, PROGRAM_ID)[0];
            expect(send([upgrade])).to.include("InvalidConfig");
        });
    });

    it("mint service: mints, burns and reads the quota", async () => {
        await setQuota(1000, QuotaPeriod.Daily);
        send(await client.updateRoles(mint, me, me, RoleType.Burner, true));

        expect(send([mintInstruction(PROGRAM_ID, mint, me, me, 700n)])).to.equal("");
        expect(send([burnInstruction(PROGRAM_ID, mint, me, 200n)])).to.equal("");
        expect(send([mintInstruction(PROGRAM_ID, mint, me, me, 301n)])).to.include("MinterQuotaExceeded");

        expect(decodeQuota(quotaData(), START + DAY - 1)).to.deep.equal({ limit: 1000n, used: 700n, period: "daily" });
        expect(decodeQuota(quotaData(), START + DAY)).to.deep.equal({ limit: 1000n, used: 0n, period: "daily" });
    });
});
