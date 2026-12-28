# Solana Stablecoin Standard (SSS)

[![CI](https://github.com/AryaSingh22/solana-stablecoin-standard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AryaSingh22/solana-stablecoin-standard/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](#)
[![Fuzzed](https://img.shields.io/badge/Fuzz_Tested-Trident-orange.svg)](#)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> A modular, production-grade stablecoin framework for Solana using Token-2022 extensions.

## Overview

SSS provides tiered stablecoin configurations with built-in compliance, role-based access control, and real-time transfer enforcement via Token-2022 extensions.

## Core Features (SSS-1, SSS-2, SSS-3)

| Feature | SSS-1 Minimal | SSS-2 Compliant | SSS-3 Experimental |
|---------|--------------|-----------------|--------------------|
| Mint / Burn | ✅ | ✅ | ✅ |
| Freeze / Thaw | ✅ | ✅ | ✅ |
| Pause / Unpause | ✅ | ✅ | ✅ |
| Permanent Delegate | ❌ | ✅ | ✅ |
| Transfer Hook | ❌ | ✅ | ✅ |
| Blacklist Enforcement | ❌ | ✅ | ✅ |
| Token Seizure | ❌ | ✅ | ✅ |
| Confidential Transfers | ❌ | ❌ | ✅ |
| Transfer Allowlist | ❌ | ❌ | ✅ |

## Quick Start

### 1. CLI Usage
```bash
# Build from source (the packages are not on npm yet)
yarn install
yarn workspace @stbr/sss-token build && yarn workspace @stbr/sss-cli build
alias sss-token="node $PWD/cli/dist/index.js"

# Save your program IDs once (these are the addresses from Anchor.toml)
sss-token config set \
  --program-id HLvhfKVfGfKXVNS9tZ1q7SNS4w9mQmcjre758QFhbZDZ \
  --hook-program-id 2wcwbEsw7rZ2t36qaDujHUc9HHrg3f5m4opcSHpixNUv

# Initialize an SSS-1 stablecoin, or use --preset sss2 for the compliance features
sss-token init --preset sss1 --name "My Stablecoin" --symbol MYUSD --uri https://example.com/meta.json

# Allow a wallet to mint, then mint with it
sss-token minters add <MINTER_WALLET> --mint <MINT_ADDRESS> --limit 1000000000 --confirm
sss-token mint --mint <MINT_ADDRESS> --recipient <WALLET> --amount 1000000

# Check status
sss-token status --mint <MINT_ADDRESS>
```

### 2. SDK Usage
```typescript
import { PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { SolanaStablecoin, sss2Preset } from "@stbr/sss-token";

const hookProgramId = new PublicKey("2wcwbEsw7rZ2t36qaDujHUc9HHrg3f5m4opcSHpixNUv");
const client = await SolanaStablecoin.create({
  rpcUrl: "https://api.devnet.solana.com",
  programId: new PublicKey("HLvhfKVfGfKXVNS9tZ1q7SNS4w9mQmcjre758QFhbZDZ"),
  hookProgramId,
});

const { instructions, mint, mintKeypair } = await client.initialize(
  adminKeypair.publicKey,
  sss2Preset("My Stablecoin", "MYUSD", "https://example.com/meta.json", hookProgramId),
);
await sendAndConfirmTransaction(
  client.connection,
  new Transaction().add(...instructions),
  [adminKeypair, mintKeypair],
);
```

### 3. Docker (Backend Services)
```bash
docker compose up -d
```

## Architecture Layers

```
Layer 3 (Standards)   ┌──────────┐  ┌──────────┐  ┌──────────┐
                      │  SSS-1   │  │  SSS-2   │  │  SSS-3   │
                      │ (Basic)  │  │(Compliant│  │ (Exper.) │
                      └────┬─────┘  └────┬─────┘  └────┬─────┘
                           │              │             │
Layer 2 (Modules)    ┌─────┴──────────────┴─────────────┴─────┐
                     │ Role Mgmt │ Compliance │ Oracle Gating │
                     │ Quota     │ Blacklist  │ ZK Transfers  │
                     │ Pause     │ Seizure    │ Allowlist     │
                     └────────────┬───────────┴───────────────┘
                                  │
Layer 1 (Base SDK)   ┌────────────┴───────────────────────────┐
                     │           SolanaStablecoin             │
                     │       Token-2022 CPI Operations        │
                     │             PDA Derivation             │
                     └────────────────────────────────────────┘
```

## API Services Map

| Service | Port | Description |
|---------|------|-------------|
| `mint-service` | 3001 | Mint/burn API with quota management |
| `webhook-service` | 3002 | Webhook registration & delivery |
| `compliance-service` | 3003 | Blacklisting and regulatory monitoring |
| `oracle-service` | 3004 | Price feed gating and management |

## Repository Structure

```
solana-stablecoin-standard/
├── programs/
│   ├── sss-token/           # Main Anchor program (16 instructions)
│   ├── transfer-hook/       # Compliance enforcement hook
│   └── oracle-module/       # Oracle price feed gating
├── sdk/                     # TypeScript SDK (@stbr/sss-token)
├── cli/                     # CLI tool (sss-token)
├── services/
│   ├── mint-service/        # Mint/burn API (Fastify)
│   ├── webhook-service/     # Webhook delivery service
│   ├── compliance-service/  # AML/KYC enforcement service
│   └── oracle-service/      # Price feed service
├── tests/                   # Anchor integration + unit tests
├── evidence/                # Raw test outputs and screenshots
├── scripts/                 # Deploy, verify, and setup scripts
└── docs/                    # Full specification documentation
```

## Test Suites & Evidence

All test runs, logs, and screenshots are captured in the `evidence/` directory.

- **Cargo / Rust Units**: 219 passed
- **Anchor Integration**: 10 passing
- **Vitest SDK**: 15 passing
- **Vitest CLI**: 8 passing
- **Vitest Security**: 15 passing
- **Trident Fuzz**: 0 bugs/crashes in 120s (SSS-1 and SSS-2)
- **TypeScript**: `tsc --noEmit` 0 errors across 4 workspaces

## Bonus Features Showcased

1. **Terminal UI (TUI)**: A fully functional TUI application for operators tracking mints, roles, and blacklists.
2. **React Dashboard**: A sleek, dark-themed dashboard frontend mapping all tokens and metrics in real-time.
3. **Oracle Price Gating**: `oracle-module` to ensure stablecoins are never minted if the reference asset drops below peg.

## Documentation Reference

- [Architecture Details](docs/ARCHITECTURE.md)
- [Deployment Guide](DEPLOYMENT.md)
- [SSS-1 Byte-Level Spec](docs/SSS-1.md)
- [SSS-2 Compliance Spec](docs/SSS-2.md)
- [SSS-3 Experimental Spec](docs/SSS-3.md)
- [Operations Runbook](docs/OPERATIONS.md)
- [Compliance Framework](docs/COMPLIANCE.md)
- [API Reference](docs/API.md)
- [Security Model](docs/SECURITY.md)

## License

MIT © Solana Stablecoin Standard Contributors
