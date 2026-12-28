# SSS Operations Runbook

> **Audience:** Stablecoin operators, compliance officers, and DevOps engineers.
>
> **Scope:** Practical end-to-end procedures for operating an SSS stablecoin on Solana using the `sss-token` CLI and API services.

---

## 1. Prerequisites

### Environment Setup
- **Solana CLI** 1.18+
- **Anchor CLI** 0.30+
- **Node.js** 20 LTS
- **Docker Compose** 2.20+ (for API services)

### Required Environment Variables (.env)
```bash
SOLANA_RPC_URL=https://api.devnet.solana.com
SSS_PROGRAM_ID=HLvhfKVfGfKXVNS9tZ1q7SNS4w9mQmcjre758QFhbZDZ
TRANSFER_HOOK_PROGRAM_ID=2wcwbEsw7rZ2t36qaDujHUc9HHrg3f5m4opcSHpixNUv
DATABASE_URL=postgresql://sss:sss_dev_password@localhost:5432/sss_db
REDIS_URL=redis://localhost:6379
MINTER_KEYPAIR=~/.config/solana/minter.json
MASTER_KEYPAIR=~/.config/solana/master.json
LOG_LEVEL=info
```

---

## 2. Token Initialization

**Goal:** Deploy a new SSS-2 Compliant stablecoin.

```bash
# Save the RPC endpoint and program IDs once
sss-token config set \
  --rpc-url https://api.devnet.solana.com \
  --program-id <PROGRAM_ID> \
  --hook-program-id <HOOK_PROGRAM_ID>

# Initialize using the CLI
sss-token init \
  --preset sss2 \
  --name "Regulated USD" \
  --symbol "RUSD" \
  --decimals 6 \
  --keypair ~/.config/solana/master.json

# Take note of the <MINT_ADDRESS> output for subsequent commands
```

`init` also registers the accounts that the transfer hook needs. If a mint was created without them, its transfers and seizures fail until you run:

```bash
sss-token register-hook --mint <MINT_ADDRESS> --keypair ~/.config/solana/master.json
```

---

## 3. Daily Operations (Mint & Burn)

### Minting Tokens
*Requires Minter role and sufficient quota.*

SSS-2 accounts start frozen, and minting to a frozen account fails. Create and thaw the recipient's token account before the first mint:

```bash
spl-token create-account <MINT_ADDRESS> \
  --owner <RECIPIENT_PUBKEY> \
  --program-id TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb \
  --fee-payer ~/.config/solana/master.json
sss-token thaw --mint <MINT_ADDRESS> --target <RECIPIENT_TOKEN_ACCOUNT> --keypair ~/.config/solana/master.json
```

```bash
# Give the minter its role and quota (once, as Master Authority)
# --period: daily, weekly, monthly or lifetime (default)
sss-token minters add <MINTER_PUBKEY> \
  --mint <MINT_ADDRESS> \
  --limit 5000000 \
  --period daily \
  --keypair ~/.config/solana/master.json \
  --confirm

# Verify quota: limit, used in this period, and when it resets
sss-token minters list --mint <MINT_ADDRESS>

# Execute mint
sss-token mint \
  --mint <MINT_ADDRESS> \
  --recipient <RECIPIENT_PUBKEY> \
  --amount 1000000 \
  --keypair ~/.config/solana/minter.json
```

A period starts when the quota is set and lasts 24 hours, 7 days or 30 days. Unused allowance does not carry over. Running `minters add` again sets a new limit and starts a new period.

> **Upgrading a deployment:** quotas created before the program stored a period start cannot mint until they are upgraded. Run `minters add` once for each minter after the redeploy. It upgrades the account as well.

### Burning Tokens
*Requires Burner role. Burns tokens from the caller's associated token account.*

```bash
sss-token burn \
  --mint <MINT_ADDRESS> \
  --amount 500000 \
  --keypair ~/.config/solana/burner.json
```

---

## 4. Compliance Operations (SSS-2)

### Freeze an Account
*Requires the Master Authority.*

```bash
sss-token freeze \
  --mint <MINT_ADDRESS> \
  --target <USER_TOKEN_ACCOUNT> \
  --keypair ~/.config/solana/master.json \
  --confirm
```

### Blacklist a Wallet (Enables Transfer Blocking)
*Requires Blacklister role.*

```bash
sss-token blacklist \
  --mint <MINT_ADDRESS> \
  --target <USER_WALLET_PUBKEY> \
  --reason "OFAC Sanctions List Match - Case #12345" \
  --keypair ~/.config/solana/compliance.json \
  --confirm
```

### Seize Assets from Blacklisted Wallet
*Requires Seizer role. Target must be blacklisted and actively frozen.*

```bash
sss-token seize \
  --mint <MINT_ADDRESS> \
  --source-authority <TARGET_WALLET_PUBKEY> \
  --source <TARGET_TOKEN_ACCOUNT> \
  --treasury <TREASURY_TOKEN_ACCOUNT> \
  --keypair ~/.config/solana/seizer.json \
  --confirm
```

---

## 5. Emergency Procedures

### Scenario: Severe Protocol Exploit / Global Hack
**Action:** Halt all transfers globally.
*Requires Pauser role.*

```bash
sss-token pause \
  --mint <MINT_ADDRESS> \
  --keypair ~/.config/solana/pauser.json
```
*(Resume later using `sss-token unpause`)*

### Scenario: Operator Key Compromise
**Action:** Rotate the Master Authority immediately.
*Requires current Master Authority.*

```bash
sss-token transfer-authority \
  --mint <MINT_ADDRESS> \
  --new-authority <NEW_SAFE_WALLET_PUBKEY> \
  --keypair ~/.config/solana/compromised-master.json \
  --confirm
```

---

## 6. Docker & API Services

Instead of using the CLI directly, operators can run the backend services to expose robust REST APIs.

### Start the Infrastructure

```bash
# Starts Postgres, Redis, Mint, Indexer, Compliance, Webhook, and Oracle services
docker compose up -d
```

### Checking Service Health

```bash
# Mint Service (Port 3001)
curl http://localhost:3001/health

# Webhook Service (Port 3002)
curl http://localhost:3002/health

# Compliance Service (Port 3003)
curl http://localhost:3003/health

# Oracle Service (Port 3004)
curl http://localhost:3004/health
```

### Stopping Services Gracefully

```bash
docker compose down
```
