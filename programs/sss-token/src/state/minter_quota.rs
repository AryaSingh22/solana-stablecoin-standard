//! Minter quota account.
//!
//! Controls how many tokens a minter can mint within a given period.
//! A limit of 0 means unlimited minting is allowed.

use anchor_lang::prelude::*;

// Space = 8 (discriminator)
//       + 32 (mint Pubkey)
//       + 32 (minter Pubkey)
//       + 8 (limit u64)
//       + 8 (used u64)
//       + 1 (period QuotaPeriod enum variant)
//       + 1 (bump u8)
//       + 8 (period_start i64)
//       = 98
/// Size of the [`MinterQuota`] account in bytes, including the 8-byte discriminator.
pub const MINTER_QUOTA_SIZE: usize = MINTER_QUOTA_SIZE_V1 + 8;

/// Size of quota accounts created before `period_start` existed.
/// `migrate_minter_quota` grows them to [`MINTER_QUOTA_SIZE`].
pub const MINTER_QUOTA_SIZE_V1: usize = 8 + 32 + 32 + 8 + 8 + 1 + 1;

/// Tracks the minting allowance for a specific minter on a specific mint.
///
/// Derived as a PDA from `[SEED_QUOTA, mint.key(), minter.key()]`.
/// The `used` counter is checked against `limit` before each mint operation.
/// A `limit` of 0 indicates unlimited minting.
#[account]
#[derive(Debug)]
pub struct MinterQuota {
    /// The mint this quota applies to.
    pub mint: Pubkey,
    /// The minter's public key.
    pub minter: Pubkey,
    /// Maximum number of tokens allowed to be minted in the period. 0 = unlimited.
    pub limit: u64,
    /// Number of tokens already minted in the current period.
    pub used: u64,
    /// The time period over which the quota resets.
    pub period: QuotaPeriod,
    /// PDA bump seed for this account.
    pub bump: u8,
    /// Unix timestamp at which the current period started.
    /// Must stay the last field, because `migrate_minter_quota` appends it.
    pub period_start: i64,
}

impl MinterQuota {
    /// Starts a new period with nothing used, if the current one is over.
    ///
    /// Periods follow each other without gaps from the time the quota was set, so
    /// unused allowance never carries over, however long the minter was idle.
    pub fn roll_period(&mut self, now: i64) {
        let Some(length) = self.period.seconds() else {
            return;
        };
        let elapsed = now.saturating_sub(self.period_start);
        if elapsed >= length {
            self.used = 0;
            self.period_start = now - elapsed % length;
        }
    }
}

/// The time period over which a minter's quota resets.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum QuotaPeriod {
    /// Quota resets every 24 hours.
    Daily,
    /// Quota resets every 7 days.
    Weekly,
    /// Quota resets every 30 days.
    Monthly,
    /// Quota never resets — lifetime cumulative limit.
    Lifetime,
}

impl QuotaPeriod {
    /// Length of the period in seconds, or `None` if the quota never resets.
    pub fn seconds(self) -> Option<i64> {
        const DAY: i64 = 24 * 60 * 60;
        match self {
            QuotaPeriod::Daily => Some(DAY),
            QuotaPeriod::Weekly => Some(7 * DAY),
            QuotaPeriod::Monthly => Some(30 * DAY),
            QuotaPeriod::Lifetime => None,
        }
    }
}
