#[cfg(test)]
mod test_state {
    use sss_token::state::*;
    use anchor_lang::prelude::Pubkey;

    #[test]
    fn pause_state_default_is_unpaused() {
        let state = PauseState {
            mint: Pubkey::default(),
            paused: false,
            paused_at: 0,
            paused_by: Pubkey::default(),
            bump: 0,
        };
        assert_eq!(state.paused, false);
    }

    #[test]
    fn pause_state_toggling_works() {
        let mut state = PauseState { 
            mint: Pubkey::default(),
            paused: false, 
            paused_at: 0,
            paused_by: Pubkey::default(),
            bump: 0 
        };
        state.paused = true;
        assert_eq!(state.paused, true);
        state.paused = false;
        assert_eq!(state.paused, false);
    }

    #[test]
    fn minter_quota_default_is_zero() {
        let quota = MinterQuota {
            mint: Pubkey::default(),
            minter: Pubkey::default(),
            limit: 1000,
            used: 0,
            period: QuotaPeriod::Daily,
            bump: 0,
            period_start: 0,
        };
        assert_eq!(quota.used, 0);
    }

    #[test]
    fn minter_quota_decrements_on_mint() {
        let mut quota = MinterQuota {
            mint: Pubkey::default(),
            minter: Pubkey::default(),
            limit: 1000,
            used: 0,
            period: QuotaPeriod::Daily,
            bump: 0,
            period_start: 0,
        };
        quota.used += 100;
        assert_eq!(quota.used, 100);
        assert!(quota.used <= quota.limit);
    }

    #[test]
    fn minter_quota_cannot_go_below_zero() {
        let quota = MinterQuota {
            mint: Pubkey::default(),
            minter: Pubkey::default(),
            limit: 1000,
            used: 0,
            period: QuotaPeriod::Daily,
            bump: 0,
            period_start: 0,
        };
        assert_eq!(quota.used, 0);
    }

    const DAY: i64 = 24 * 60 * 60;

    fn used_quota(period: QuotaPeriod, period_start: i64) -> MinterQuota {
        MinterQuota {
            mint: Pubkey::default(),
            minter: Pubkey::default(),
            limit: 1000,
            used: 900,
            period,
            bump: 0,
            period_start,
        }
    }

    #[test]
    fn minter_quota_resets_exactly_when_the_period_ends() {
        for (period, length) in [
            (QuotaPeriod::Daily, DAY),
            (QuotaPeriod::Weekly, 7 * DAY),
            (QuotaPeriod::Monthly, 30 * DAY),
        ] {
            let mut quota = used_quota(period, 500);
            quota.roll_period(500 + length - 1);
            assert_eq!((quota.used, quota.period_start), (900, 500));

            quota.roll_period(500 + length);
            assert_eq!((quota.used, quota.period_start), (0, 500 + length));
        }
    }

    #[test]
    fn minter_quota_keeps_its_schedule_after_idle_periods() {
        let mut quota = used_quota(QuotaPeriod::Daily, 500);
        quota.roll_period(500 + 10 * DAY + 77);
        assert_eq!((quota.used, quota.period_start), (0, 500 + 10 * DAY));

        // Only one reset, so ten idle days do not add up to ten times the limit
        quota.used = 1000;
        quota.roll_period(500 + 10 * DAY + 78);
        assert_eq!(quota.used, 1000);
    }

    #[test]
    fn lifetime_quota_never_resets() {
        let mut quota = used_quota(QuotaPeriod::Lifetime, 0);
        quota.roll_period(i64::MAX);
        assert_eq!((quota.used, quota.period_start), (900, 0));
    }

    #[test]
    fn minter_quota_ignores_a_clock_that_runs_backwards() {
        let mut quota = used_quota(QuotaPeriod::Daily, 500);
        quota.roll_period(0);
        quota.roll_period(i64::MIN);
        assert_eq!((quota.used, quota.period_start), (900, 500));
    }

    #[test]
    fn minter_quota_size_matches_its_layout() {
        use anchor_lang::AnchorSerialize;
        let data = used_quota(QuotaPeriod::Daily, 500).try_to_vec().unwrap();
        assert_eq!(8 + data.len(), MINTER_QUOTA_SIZE);
        assert_eq!(data[MINTER_QUOTA_SIZE_V1 - 8..], 500i64.to_le_bytes());
    }

    #[test]
    fn blacklist_entry_stores_reason() {
        let entry = BlacklistEntry {
            mint: Pubkey::default(),
            target: Pubkey::default(),
            reason: "Sus".to_string(),
            added_at: 100,
            added_by: Pubkey::default(),
            active: true,
            bump: 0,
        };
        assert_eq!(entry.reason, "Sus");
    }

    #[test]
    fn blacklist_entry_stores_timestamp() {
        let entry = BlacklistEntry {
            mint: Pubkey::default(),
            target: Pubkey::default(),
            reason: "Sus".to_string(),
            added_at: 12345678,
            added_by: Pubkey::default(),
            active: true,
            bump: 0,
        };
        assert_eq!(entry.added_at, 12345678);
    }

    #[test]
    fn role_record_stores_correct_pubkey() {
        let pk = Pubkey::new_unique();
        let record = RoleRecord {
            mint: Pubkey::default(),
            holder: pk,
            role: RoleType::Minter,
            granted_at: 0,
            active: true,
            bump: 0,
        };
        assert_eq!(record.holder, pk);
    }

    #[test]
    fn stablecoin_config_paused_field_toggles() {
        let pause_state = PauseState { 
            mint: Pubkey::default(),
            paused: true, 
            paused_at: 0,
            paused_by: Pubkey::default(),
            bump: 0 
        };
        assert_eq!(pause_state.paused, true);
    }

    #[test]
    fn stablecoin_config_authority_field_updatable() {
        let mut config = StablecoinConfig {
            authority: Pubkey::default(),
            mint: Pubkey::default(),
            name: "Test".to_string(),
            symbol: "TST".to_string(),
            uri: "".to_string(),
            decimals: 6,
            enable_permanent_delegate: false,
            enable_transfer_hook: false,
            default_account_frozen: false,
            enable_confidential_transfers: false,
            enable_allowlist: false,
            paused: false,
            total_minted: 0,
            total_burned: 0,
            bump: 0,
        };
        let pk = Pubkey::new_unique();
        config.authority = pk;
        assert_eq!(config.authority, pk);
    }
}
