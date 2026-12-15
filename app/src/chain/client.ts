/** A seat at a sealed Hollowmere table: one wallet, its own FHE keys, and the contract.
 *  Runs in the browser (your seat) and in Node (the bot runner, one per bot seat) with the same code.
 *  Local: Zama's mock FHEVM on a Hardhat node. Testnet: Zama's relayer on Sepolia. */
import { ethers } from 'ethers'
import ABI from './Hollowmere.abi.json' with { type: 'json' }

export const NONE = 255
export type ChainInfo = {
  network: string; chainId: number; rpc?: string; hollowmere: string; silver?: string // silver: the cSILVER (ERC-7984) token
  fhevm: { gatewayChainId: number; ACLAddress: string; KMSVerifierAddress: string; InputVerifierAddress: string } | null
}
export type DayMove = { botch?: boolean; candles?: number; slate?: number | null; join?: boolean; earned?: number; order?: number } // earned: today's coins; order: items to buy | used up << 4
export type NightMove = { blade?: number | null; letter?: number | null; spare?: boolean } // spare: the blade is a kill without candles (sent as SPARE + seat)
export type DayResult = { banished: number | null; botches: number; over: Winner; tx?: string } // tx: the proof's transaction
export type NightResult = { victim: number | null; held: boolean; over: Winner; tx?: string }
export type Winner = 'none' | 'keepers' | 'hollow'
/** How far a sealed phase has got: the guests' moves on chain, the contract's encrypted count, the KMS's decryption. */
export type Stage = 'bots' | 'count' | 'kms'
const WIN: Winner[] = ['none', 'keepers', 'hollow']

/** The minimal FHE instance surface we use (Zama's relayer SDK and the mock share it). */
type Fhe = {
  createEncryptedInput(contract: string, user: string): { addBool(v: boolean): unknown; add8(v: number): unknown; add16(v: number): unknown; encrypt(): Promise<{ handles: Uint8Array[]; inputProof: Uint8Array }> }
  generateKeypair(): { publicKey: string; privateKey: string }
  createEIP712(publicKey: string, contracts: string[], start: number, days: number): { domain: ethers.TypedDataDomain; types: Record<string, ethers.TypedDataField[]>; message: Record<string, unknown> }
  userDecrypt(h: { handle: string; contractAddress: string }[], priv: string, pub: string, sig: string, contracts: string[], user: string, start: number, days: number): Promise<Record<string, bigint | boolean | string>>
  publicDecrypt(handles: string[]): Promise<{ abiEncodedClearValues: string; decryptionProof: string }>
}

/** Zama's testnet relayer sometimes drops a request under load: retry with backoff (1, 2, 4, 8 s). */
async function retry<T>(f: () => Promise<T>, tries = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f() } catch (e) { if (i >= tries - 1) throw e; await new Promise(r => setTimeout(r, 1000 * 2 ** i)) }
  }
}

const inNode = typeof (globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node === 'string'

/** One plaintext to encrypt: 'b' a bool, '8' a uint8. */
export type Op = ['b', boolean] | ['8', number] | ['16', number]
export type Encrypted = { handles: Uint8Array[]; inputProof: Uint8Array }
const dayOps = (m: DayMove): Op[] => [['b', !!m.botch], ['8', Math.max(0, Math.min(255, m.candles ?? 0))], ['8', m.slate ?? NONE], ['b', !!m.join],
  ['16', Math.max(0, Math.min(65535, m.earned ?? 0))], ['8', (m.order ?? 0) & 255]]
const nightOps = (m: NightMove): Op[] => [['8', m.blade ?? NONE], ['8', m.letter ?? NONE]]

/** Build an input and its proof (the slow part: ~20 s of CPU on Sepolia, almost nothing on the local mock). */
export function encryptWith(fhe: Fhe, contract: string, user: string, ops: Op[]): Promise<Encrypted> {
  const i = fhe.createEncryptedInput(contract, user)
  for (const [t, v] of ops) { if (t === 'b') i.addBool(v); else if (t === '16') i.add16(v); else i.add8(v) }
  return i.encrypt()
}

// In the browser on Sepolia the proof is made on a worker thread: on the page it froze the castle for ~24 s.
let worker: Worker | null = null, jobs = 0
const waiting = new Map<number, { ok: (e: Encrypted) => void; no: (e: Error) => void }>()
function inWorker(info: ChainInfo, user: string, ops: Op[]): Promise<Encrypted> {
  if (!worker) {
    worker = new Worker(new URL('./encrypt.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (ev: MessageEvent<{ id: number; error?: string } & Partial<Encrypted>>) => {
      const w = waiting.get(ev.data.id); waiting.delete(ev.data.id)
      if (ev.data.error) w?.no(new Error(ev.data.error)); else w?.ok(ev.data as Encrypted)
    }
  }
  const id = ++jobs
  return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker!.postMessage({ id, info, user, ops }) })
}

const instances = new Map<string, Promise<Fhe>>()
/** One FHE instance per chain, shared by every seat in this process. */
export function fheFor(info: ChainInfo, provider: ethers.JsonRpcProvider): Promise<Fhe> {
  const key = `${info.chainId}:${info.hollowmere}`
  if (!instances.has(key)) instances.set(key, (async () => {
    if (info.network === 'sepolia') { // Zama's relayer and KMS: the browser loads the WASM build, the bot runner the Node build
      type Sdk = { initSDK?(): Promise<void>; createInstance(c: unknown): Promise<Fhe>; SepoliaConfig: object }
      const sdk = (inNode ? await import('@zama-fhe/relayer-sdk/node') : await import('@zama-fhe/relayer-sdk/web')) as unknown as Sdk
      await sdk.initSDK?.()
      return sdk.createInstance({ ...sdk.SepoliaConfig, network: info.rpc })
    }
    // in the browser the mock's Node import is aliased to the web build (vite.config.ts), whose WASM must load first
    if (typeof window !== 'undefined') await ((await import('@zama-fhe/relayer-sdk/web')) as unknown as { initSDK(): Promise<void> }).initSDK()
    const { MockFhevmInstance } = await import('@fhevm/mock-utils')
    const f = info.fhevm!
    const domain = async (addr: string) => {
      const d = await new ethers.Contract(addr, ['function eip712Domain() view returns (bytes1,string,string,uint256,address,bytes32,uint256[])'], provider).eip712Domain()
      return d[4] as string
    }
    return MockFhevmInstance.create(provider as never, provider as never, {
      aclContractAddress: f.ACLAddress as `0x${string}`, chainId: info.chainId, gatewayChainId: f.gatewayChainId,
      inputVerifierContractAddress: f.InputVerifierAddress as `0x${string}`, kmsContractAddress: f.KMSVerifierAddress as `0x${string}`,
      verifyingContractAddressDecryption: await domain(f.KMSVerifierAddress) as `0x${string}`,
      verifyingContractAddressInputVerification: await domain(f.InputVerifierAddress) as `0x${string}`,
    }, { inputVerifierProperties: {}, kmsVerifierProperties: {} }) as unknown as Fhe
  })())
  return instances.get(key)!
}

export class Seat {
  readonly c: ethers.Contract
  readonly info: ChainInfo
  readonly wallet: ethers.Wallet
  readonly fhe: Fhe
  id = 0n
  private auth?: { pub: string; priv: string; sig: string; start: number }
  constructor(info: ChainInfo, wallet: ethers.Wallet, fhe: Fhe) {
    this.info = info; this.wallet = wallet; this.fhe = fhe
    this.c = new ethers.Contract(info.hollowmere, ABI, wallet)
  }
  static async open(info: ChainInfo, wallet: ethers.Wallet) {
    return new Seat(info, wallet, await fheFor(info, wallet.provider as ethers.JsonRpcProvider))
  }
  get address() { return this.wallet.address }

  async create(seats: string[], hollow: number, candleNeed: number, candleCap: number, phaseSecs: number) {
    const rc = await (await this.c.createGame(seats, hollow, candleNeed, candleCap, phaseSecs)).wait()
    this.id = BigInt(this.parse(rc, 'GameCreated').id)
    return this.id
  }
  seatOf(who = this.address) { return this.c.seatOf(this.id, who).then(Number) }

  /** Decrypt handles this wallet is allowed to read (one signed key-pair per session, as Zama's SDK intends). */
  /** One signature covers both contracts: the game's handles and your cSILVER balance. */
  private async decrypt(handles: string[], contract = this.info.hollowmere) {
    const list = [this.info.hollowmere, ...this.info.silver ? [this.info.silver] : []]
    if (!this.auth) {
      const kp = this.fhe.generateKeypair(), start = Math.floor(Date.now() / 1000)
      const e = this.fhe.createEIP712(kp.publicKey, list, start, 1)
      const types = { UserDecryptRequestVerification: e.types.UserDecryptRequestVerification }
      this.auth = { pub: kp.publicKey, priv: kp.privateKey, sig: await this.wallet.signTypedData(e.domain, types, e.message), start }
    }
    const a = this.auth
    return retry(() => this.fhe.userDecrypt(handles.map(handle => ({ handle, contractAddress: contract })), a.priv, a.pub, a.sig, list, this.address, a.start, 1))
  }
  async myRole() { const s = await this.seatOf(), h = await this.c.roleHandle(this.id, s); return !!(await this.decrypt([h]))[h] }
  async myMates() {
    const s = await this.seatOf(), h = await this.c.matesHandle(this.id, s), m = BigInt((await this.decrypt([h]))[h] as bigint)
    return [...Array(12).keys()].filter(j => (m >> BigInt(j)) & 1n)
  }
  async gotLetter() { const s = await this.seatOf(), h = await this.c.letterHandle(this.id, s); return !!(await this.decrypt([h]))[h] }

  /** A finished room task rolls for a relic on chain (encrypted odds by score 0..3). Returns what you found: 0 none, 1-4 a relic. */
  async search(score: number, read = true) {
    await (await this.c.searchRoom(this.id, Math.max(0, Math.min(3, Math.round(score))))).wait()
    if (!read) return 0 // bots: the relic is theirs on chain (a Ward guards them); nobody needs to read it here
    const h = await this.c.foundHandle(this.id, await this.seatOf())
    return Number((await this.decrypt([h]))[h] ?? 0)
  }
  /** Raise your Lantern relic at a seat: 0 no Lantern, 1 a Keeper, 2 Hollow, read with your key only. */
  async lantern(target: number) {
    await (await this.c.raiseLantern(this.id, target)).wait()
    const h = await this.c.litHandle(this.id, await this.seatOf())
    return Number((await this.decrypt([h]))[h] ?? 0)
  }
  /** Your Séance, once a game: does any of these 1-3 seats hold a Hollow? 0 refused, 1 no, 2 yes. The question
   *  goes encrypted from this tab and the answer is decrypted with your key only. */

  /** The relic in your pocket now (a Ward that turned a blade is gone). */
  /** The Séance: 1-2 seats as an encrypted mask; the answer (0 refused, 1 none Hollow, 2 at least one) is for your key only. */
  async seance(seats: number[]) {
    const e = await this.encrypt([['16', seats.reduce((m, i) => m | (1 << i), 0)]])
    await (await this.c.seance(this.id, e.handles[0], e.inputProof)).wait()
    const h = await this.c.spiritHandle(this.id, await this.seatOf())
    return Number((await this.decrypt([h]))[h] ?? 0)
  }
  /** Your cSILVER (ERC-7984) balance, decrypted with your key; null on a contract without the token. */
  /** Your cSILVER, with its handle: every day's mint and burn makes a new handle, so the same one back means a stale read. */
  async mySilver(stale?: string) {
    if (!this.info.silver) return null
    const h: string = await new ethers.Contract(this.info.silver, ['function confidentialBalanceOf(address) view returns (bytes32)'], this.c.runner).confidentialBalanceOf(this.address)
    if (stale && h === stale) throw new Error('stale cSILVER handle')
    return { h, n: h === ethers.ZeroHash ? 0 : Number((await this.decrypt([h], this.info.silver))[h] ?? 0) }
  }
  async myRelic() { const h = await this.c.relicHandle(this.id, await this.seatOf()); return Number((await this.decrypt([h]))[h] ?? 0) }

  /** Your own input: on a worker thread in the browser on Sepolia, right here otherwise. */
  private encrypt(ops: Op[]) {
    const offPage = !inNode && this.info.network === 'sepolia' && typeof Worker !== 'undefined'
    return retry(() => offPage ? inWorker(this.info, this.address, ops) : encryptWith(this.fhe, this.info.hollowmere, this.address, ops))
  }

  async sendDay(m: DayMove = {}) {
    const e = await this.encrypt(dayOps(m))
    await this.padded('submitDay', [this.id, ...e.handles.slice(0, 6), e.inputProof])
  }
  async sendNight(m: NightMove = {}) {
    const e = await this.encrypt(nightOps(m))
    await this.padded('submitNight', [this.id, e.handles[0], e.handles[1], e.inputProof])
  }
  /** Your own move, with gas to spare: the bots' moves land in the same blocks and make it cost more than the estimate.
   *  If it still fails (and isn't already on chain), it goes once more with the same encrypted input. */
  private async padded(fn: 'submitDay' | 'submitNight', args: unknown[]) {
    const f = this.c.getFunction(fn)
    for (let i = 0; ; i++) try {
      return await (await f(...args, { gasLimit: (await f.estimateGas(...args)) * 3n / 2n })).wait()
    } catch (e) { if (i || ((await this.state()).sent >> (await this.seatOf())) & 1) throw e }
  }
  /** Let `op` send this seat's moves (the bot runner). Only this seat's own wallet can grant it. */
  async setOperator(op: string) { await (await this.c.setOperator(this.id, op)).wait() }
  /** The bot runner: every bot seat's day in ONE encrypted input, so one proof (the slow part, ~20 s of CPU) for all
   *  of them; then one transaction per seat, sent back to back so they land together. */
  async sendDayFor(moves: [number, DayMove][], after?: Promise<unknown>) {
    const e = await this.encrypt(moves.flatMap(([, m]) => dayOps(m))), h = e.handles
    await after // this wallet's own earlier transaction (its relic roll) must take its nonce first
    return this.burst('submitDayFor', moves.map(([seat], k) => [this.id, seat, ...h.slice(6 * k, 6 * k + 6), e.inputProof]))
  }
  async sendNightFor(moves: [number, NightMove][], after?: Promise<unknown>) {
    const e = await this.encrypt(moves.flatMap(([, m]) => nightOps(m))), h = e.handles
    await after // this wallet's own earlier transaction (its relic roll) must take its nonce first
    return this.burst('submitNightFor', moves.map(([seat], k) => [this.id, seat, h[2 * k], h[2 * k + 1], e.inputProof]))
  }
  /** Sends one transaction per seat in nonce order (a node may refuse a gap) without waiting for each to be mined.
   *  Every seat's move costs the same gas, so it is estimated once. `next` is this wallet's next nonce, for a close
   *  sent right behind (same sender: it runs after these, in the same block). */
  private async burst(fn: 'submitDayFor' | 'submitNightFor', args: unknown[][]) {
    const f = this.c.getFunction(fn), gasLimit = (await f.estimateGas(...args[0])) * 6n / 5n
    const n0 = await this.wallet.getNonce('pending'), txs: ethers.TransactionResponse[] = []
    for (const [k, a] of args.entries()) txs.push(await f(...a, { nonce: n0 + k, gasLimit }))
    return { mined: Promise.all(txs.map(t => t.wait())), next: n0 + args.length }
  }

  async state() {
    const s = await this.c.state(this.id)
    return { phase: Number(s.phase), day: Number(s.day), alive: Number(s.alive), sent: Number(s.sent), winner: WIN[Number(s.winner)], awaiting: s.awaiting as boolean, seanced: Number(s.seanced) }
  }

  /** Close the phase, have the KMS publicly decrypt only its result, and hand the proof to the contract. Anyone may do this. */
  /** `nonce`: send it now, behind this wallet's own pending moves, without an estimate (it would see them unmined). */
  async closeDay(note?: (stage: Stage) => void, nonce?: number): Promise<DayResult> {
    await (await this.c.closeDay(this.id, nonce === undefined ? {} : { nonce, gasLimit: 14_000_000n })).wait(); note?.('count')
    const rc = await this.resolve('resolveDay', note), ev = this.parse(rc, 'SlateResolved')
    const b = Number(ev.banished)
    return { banished: b === NONE ? null : b, botches: Number(ev.botches), over: (await this.state()).winner, tx: rc.hash }
  }
  async closeNight(note?: (stage: Stage) => void, nonce?: number): Promise<NightResult> {
    await (await this.c.closeNight(this.id, nonce === undefined ? {} : { nonce, gasLimit: 12_000_000n })).wait(); note?.('count')
    const rc = await this.resolve('resolveNight', note), ev = this.parse(rc, 'NightResolved')
    const v = Number(ev.victim)
    return { victim: v === NONE ? null : v, held: ev.held, over: (await this.state()).winner, tx: rc.hash }
  }
  private async resolve(fn: 'resolveDay' | 'resolveNight', note?: (stage: Stage) => void) {
    const handles: string[] = [...await this.c.pendingHandles(this.id)]
    const r = await retry(() => this.fhe.publicDecrypt(handles)); note?.('kms')
    return (await this.c[fn](this.id, r.abiEncodedClearValues, r.decryptionProof)).wait()
  }
  /** After the game: every role is public; anyone can read the whole truth. */
  async chronicle(n: number) {
    const hs: string[] = []
    for (let i = 0; i < n; i++) hs.push(await this.c.roleHandle(this.id, i))
    const r = await retry(() => this.fhe.publicDecrypt(hs))
    return ethers.AbiCoder.defaultAbiCoder().decode(hs.map(() => 'bool'), r.abiEncodedClearValues).map(Boolean)
  }
  private parse(rc: ethers.TransactionReceipt | null, name: string) {
    for (const log of rc?.logs ?? []) { try { const p = this.c.interface.parseLog(log); if (p?.name === name) return p.args } catch { /* the FHE executor's own logs */ } }
    throw new Error(`no ${name} event`)
  }
}
