import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { Hollowmere, Hollowmere__factory, HollowmereSilver } from "../types";

/** The token, then the game pointed at it, then the token locked to the game: the same order as scripts/deploy.ts. */
export async function deployGame() {
  const silver = (await (await ethers.getContractFactory("HollowmereSilver")).deploy()) as unknown as HollowmereSilver;
  const c = (await ((await ethers.getContractFactory("Hollowmere")) as Hollowmere__factory).deploy(await silver.getAddress())) as Hollowmere;
  await (await silver.setGame(await c.getAddress())).wait();
  return { c, silver };
}

export const NONE = 255;
export type DayMove = { botch?: boolean; candles?: number; slate?: number; join?: boolean; earned?: number; order?: number };
export type NightMove = { blade?: number; letter?: number };

/** One game table: each seat acts from its own wallet, exactly as the browser and the bot runner do. */
export class Table {
  id = 1n;
  hcu: Record<string, number> = {};
  /** Bot runner mode: seat 1's wallet operates seats 1..n-1 with ONE encrypted input (one proof) per phase; seat 0 is the human. */
  batched = false;
  depth: Record<string, number> = {};
  silver!: HollowmereSilver;
  constructor(
    public c: Hollowmere,
    public addr: string,
    public seats: HardhatEthersSigner[],
    public outsider: HardhatEthersSigner,
  ) {}

  static async open(n = 9, k = 2, candleNeed = 2, candleCap = 3, phaseSecs = 600) {
    const s = await ethers.getSigners();
    const { c, silver } = await deployGame();
    const t = new Table(c, await c.getAddress(), s.slice(1, n + 1), s[n + 1]);
    t.silver = silver;
    await t.create(k, candleNeed, candleCap, phaseSecs);
    return t;
  }

  async create(k: number, candleNeed: number, candleCap: number, phaseSecs: number) {
    const tx = await this.c.connect(this.seats[0]).createGame(this.seats.map((x) => x.address), k, candleNeed, candleCap, phaseSecs);
    this.track("createGame", await tx.wait());
    this.id = await this.c.games();
  }

  track(name: string, receipt: unknown) {
    const h = fhevm.computeTransactionHCU(receipt as never);
    this.hcu[name] = Math.max(this.hcu[name] ?? 0, h.globalHCU);
    this.depth[name] = Math.max(this.depth[name] ?? 0, h.maxHCUDepth);
  }

  /** What seat i can see of its own role (and only its own). */
  role(i: number, as = this.seats[i]) {
    return this.c.roleHandle(this.id, i).then((h) => fhevm.userDecryptEbool(h, this.addr, as));
  }
  async roles() { // one at a time: the mock coprocessor reads its event log in order
    const out: boolean[] = [];
    for (let i = 0; i < this.seats.length; i++) out.push(await this.role(i));
    return out;
  }
  async mates(i: number) {
    const m = await fhevm.userDecryptEuint(FhevmType.euint16, await this.c.matesHandle(this.id, i), this.addr, this.seats[i]);
    return this.seats.map((_, j) => j).filter((j) => (m >> BigInt(j)) & 1n);
  }
  async lettered(i: number) {
    return fhevm.userDecryptEbool(await this.c.letterHandle(this.id, i), this.addr, this.seats[i]);
  }
  async alive() {
    const st = await this.c.state(this.id);
    return this.seats.map((_, i) => ((Number(st.alive) >> i) & 1) === 1);
  }
  async living() {
    return (await this.alive()).map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
  }

  /** Every bot seat lets the runner (seat 1's wallet) send its moves; each from its own wallet. */
  async useOperator() {
    for (let i = 1; i < this.seats.length; i++) await (await this.c.connect(this.seats[i]).setOperator(this.id, this.seats[1].address)).wait();
    this.batched = true;
  }
  get op() { return this.seats[1]; }
  async sendDayBatch(idx: number[], moves: Record<number, DayMove>) {
    const inp = fhevm.createEncryptedInput(this.addr, this.op.address);
    for (const i of idx) inp.addBool(!!moves[i]?.botch).add8(moves[i]?.candles ?? 0).add8(moves[i]?.slate ?? NONE).addBool(!!moves[i]?.join).add16(moves[i]?.earned ?? 0).add8(moves[i]?.order ?? 0);
    const e = await inp.encrypt();
    for (const [k, i] of idx.entries()) {
      const h = e.handles.slice(6 * k, 6 * k + 6);
      this.track("submitDayFor", await (await this.c.connect(this.op).submitDayFor(this.id, i, h[0], h[1], h[2], h[3], h[4], h[5], e.inputProof)).wait());
    }
  }
  async sendNightBatch(idx: number[], moves: Record<number, NightMove>) {
    const inp = fhevm.createEncryptedInput(this.addr, this.op.address);
    for (const i of idx) inp.add8(moves[i]?.blade ?? NONE).add8(moves[i]?.letter ?? NONE);
    const e = await inp.encrypt();
    for (const [k, i] of idx.entries()) {
      const h = e.handles.slice(2 * k, 2 * k + 2);
      this.track("submitNightFor", await (await this.c.connect(this.op).submitNightFor(this.id, i, h[0], h[1], e.inputProof)).wait());
    }
  }

  async sendDay(i: number, m: DayMove = {}) {
    const e = await fhevm
      .createEncryptedInput(this.addr, this.seats[i].address)
      .addBool(!!m.botch)
      .add8(m.candles ?? 0)
      .add8(m.slate ?? NONE)
      .addBool(!!m.join)
      .add16(m.earned ?? 0)
      .add8(m.order ?? 0)
      .encrypt();
    const tx = await this.c.connect(this.seats[i]).submitDay(this.id, e.handles[0], e.handles[1], e.handles[2], e.handles[3], e.handles[4], e.handles[5], e.inputProof);
    this.track("submitDay", await tx.wait());
  }
  /** A finished room task: the contract rolls for a relic. Returns what seat i found (0 = nothing), read with i's key. */
  async search(i: number, score: number) {
    this.track("searchRoom", await (await this.c.connect(this.seats[i]).searchRoom(this.id, score)).wait());
    return this.found(i);
  }
  /** Seat i's cSILVER (ERC-7984) balance, read with i's key. */
  async purse(i: number) {
    return Number(await fhevm.userDecryptEuint(FhevmType.euint64, await this.silver.confidentialBalanceOf(this.seats[i].address), await this.silver.getAddress(), this.seats[i]));
  }
  async bag(i: number) { return Number(await fhevm.userDecryptEuint(FhevmType.euint8, await this.c.bagHandle(this.id, i), this.addr, this.seats[i])); }
  async found(i: number, as = this.seats[i]) {
    return Number(await fhevm.userDecryptEuint(FhevmType.euint8, await this.c.foundHandle(this.id, i), this.addr, as));
  }
  async relic(i: number) {
    return Number(await fhevm.userDecryptEuint(FhevmType.euint8, await this.c.relicHandle(this.id, i), this.addr, this.seats[i]));
  }
  /** Seat i raises its Lantern at `target`. Returns what i reads: 0 no Lantern, 1 a Keeper, 2 Hollow. */
  async lantern(i: number, target: number) {
    this.track("raiseLantern", await (await this.c.connect(this.seats[i]).raiseLantern(this.id, target)).wait());
    return Number(await fhevm.userDecryptEuint(FhevmType.euint8, await this.c.litHandle(this.id, i), this.addr, this.seats[i]));
  }
  /** Seat i holds its Séance over `guests`. Returns what i reads: 0 refused, 1 none Hollow, 2 at least one. */
  async seance(i: number, guests: number[]) {
    const e = await fhevm.createEncryptedInput(this.addr, this.seats[i].address).add16(guests.reduce((m, g) => m | (1 << g), 0)).encrypt();
    this.track("seance", await (await this.c.connect(this.seats[i]).seance(this.id, e.handles[0], e.inputProof)).wait());
    return Number(await fhevm.userDecryptEuint(FhevmType.euint8, await this.c.spiritHandle(this.id, i), this.addr, this.seats[i]));
  }
  async sendNight(i: number, m: NightMove = {}) {
    const e = await fhevm
      .createEncryptedInput(this.addr, this.seats[i].address)
      .add8(m.blade ?? NONE)
      .add8(m.letter ?? NONE)
      .encrypt();
    const tx = await this.c.connect(this.seats[i]).submitNight(this.id, e.handles[0], e.handles[1], e.inputProof);
    this.track("submitNight", await tx.wait());
  }

  /** Every living seat sends (moves default to dummies), close, publicly decrypt with the KMS proof, resolve. */
  async day(moves: Record<number, DayMove> = {}) {
    const live = await this.living();
    if (this.batched) {
      if (live.includes(0)) await this.sendDay(0, moves[0]);
      await this.sendDayBatch(live.filter((i) => i !== 0), moves);
    } else for (const i of live) await this.sendDay(i, moves[i]);
    this.track("closeDay", await (await this.c.closeDay(this.id)).wait());
    const r = await this.decryptPending();
    const rc = await (await this.c.connect(this.outsider).resolveDay(this.id, r.abiEncodedClearValues, r.decryptionProof)).wait();
    const ev = this.event(rc, "SlateResolved");
    return { banished: Number(ev.banished), botches: Number(ev.botches) };
  }
  async night(moves: Record<number, NightMove> = {}) {
    const live = await this.living();
    if (this.batched) {
      if (live.includes(0)) await this.sendNight(0, moves[0]);
      await this.sendNightBatch(live.filter((i) => i !== 0), moves);
    } else for (const i of live) await this.sendNight(i, moves[i]);
    this.track("closeNight", await (await this.c.closeNight(this.id)).wait());
    const r = await this.decryptPending();
    const rc = await (await this.c.connect(this.outsider).resolveNight(this.id, r.abiEncodedClearValues, r.decryptionProof)).wait();
    const ev = this.event(rc, "NightResolved");
    return { victim: Number(ev.victim), held: ev.held as boolean };
  }
  async decryptPending() {
    return fhevm.publicDecrypt([...(await this.c.pendingHandles(this.id))]);
  }
  event(rc: unknown, name: string) {
    for (const log of (rc as { logs: { topics: string[]; data: string }[] }).logs) {
      try {
        const p = this.c.interface.parseLog(log);
        if (p?.name === name) return p.args;
      } catch {
        /* another contract's log (the FHE executor) */
      }
    }
    throw new Error(`no ${name} event`);
  }
  async winner() {
    return Number((await this.c.state(this.id)).winner); // 0 none, 1 keepers, 2 hollow
  }
}
