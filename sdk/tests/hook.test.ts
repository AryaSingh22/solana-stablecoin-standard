import { createHash } from 'crypto'
import { describe, it, expect } from 'vitest'
import { Keypair, PublicKey } from '@solana/web3.js'
import { SolanaStablecoin, findExtraAccountMetaListPda, hook, sss1Preset, sss2Preset } from '../src'

const PROGRAM_ID = new PublicKey('HLvhfKVfGfKXVNS9tZ1q7SNS4w9mQmcjre758QFhbZDZ')
const HOOK_PROGRAM_ID = new PublicKey('2wcwbEsw7rZ2t36qaDujHUc9HHrg3f5m4opcSHpixNUv')
const AUTHORITY = Keypair.generate().publicKey

const client = SolanaStablecoin.fromConfig({
  rpcUrl: 'http://127.0.0.1:8899',
  programId: PROGRAM_ID,
  hookProgramId: HOOK_PROGRAM_ID,
})

describe('Transfer hook registration', () => {
  it('initialize registers the hook accounts for SSS-2', async () => {
    const args = sss2Preset('USD', 'USD', 'https://test.com', HOOK_PROGRAM_ID)
    const { instructions, mint } = await client.initialize(AUTHORITY, args)

    expect(instructions).toHaveLength(2)
    const register = instructions[1]
    expect(register.programId.equals(HOOK_PROGRAM_ID)).toBe(true)
    expect(register.keys[1].pubkey.equals(findExtraAccountMetaListPda(mint, HOOK_PROGRAM_ID)[0])).toBe(true)
    expect(register.keys[2].pubkey.equals(mint)).toBe(true)
    expect(register.keys[3].pubkey.equals(PROGRAM_ID)).toBe(true)
  })

  it('initialize does not touch the hook for SSS-1', async () => {
    const { instructions } = await client.initialize(AUTHORITY, sss1Preset('USD', 'USD', 'https://test.com'))
    expect(instructions).toHaveLength(1)
  })

  it('uses the Anchor discriminator of initialize_extra_account_meta_list', () => {
    const ix = hook.registerTransferHook(AUTHORITY, Keypair.generate().publicKey, PROGRAM_ID, HOOK_PROGRAM_ID)
    const expected = createHash('sha256').update('global:initialize_extra_account_meta_list').digest().subarray(0, 8)
    expect(Buffer.from(ix.data).equals(expected)).toBe(true)
  })
})
