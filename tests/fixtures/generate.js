/**
 * Generates the quota accounts that Anchor.toml preloads into the test validator.
 *
 * A validator's clock cannot be moved, so the tests need quotas whose period ended long
 * ago, and quotas in the layout from before `period_start` existed.
 *
 * Run from the repository root: node tests/fixtures/generate.js
 */
const fs = require("fs");
const path = require("path");
const { createHash } = require("crypto");
const { Keypair, PublicKey } = require("@solana/web3.js");

const PROGRAM_ID = new PublicKey("HLvhfKVfGfKXVNS9tZ1q7SNS4w9mQmcjre758QFhbZDZ");
const DISCRIMINATOR = createHash("sha256").update("account:MinterQuota").digest().subarray(0, 8);
const DAILY = 0;

// Must match the seeds in tests/unit/quota.test.ts
const key = (seed) => Keypair.fromSeed(Buffer.alloc(32, seed)).publicKey;
const mint = key(1);

const u64 = (value) => {
    const buffer = Buffer.alloc(8);
    buffer.writeBigUInt64LE(BigInt(value));
    return buffer;
};

function writeQuota(name, minter, { limit, used, periodStart }) {
    const [address, bump] = PublicKey.findProgramAddressSync(
        [Buffer.from("minter_quota"), mint.toBuffer(), minter.toBuffer()],
        PROGRAM_ID,
    );
    const data = Buffer.concat([
        DISCRIMINATOR, mint.toBuffer(), minter.toBuffer(), u64(limit), u64(used), Buffer.from([DAILY, bump]),
        ...(periodStart === undefined ? [] : [u64(periodStart)]),
    ]);
    const account = {
        pubkey: address.toBase58(),
        account: {
            lamports: (data.length + 128) * 6960, // rent exempt
            data: [data.toString("base64"), "base64"],
            owner: PROGRAM_ID.toBase58(),
            executable: false,
            rentEpoch: 0,
            space: data.length,
        },
    };
    fs.writeFileSync(path.join(__dirname, `${name}.json`), JSON.stringify(account, null, 2) + "\n");
    console.log(`[[test.validator.account]]\naddress = "${account.pubkey}"\nfilename = "tests/fixtures/${name}.json"\n`);
}

writeQuota("quota-period-over", key(2), { limit: 1000, used: 1000, periodStart: 0 });
writeQuota("quota-old-layout", key(3), { limit: 1000, used: 600 });
writeQuota("quota-old-layout-2", key(4), { limit: 1000, used: 600 });
