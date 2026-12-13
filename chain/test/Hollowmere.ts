import { expect } from "chai";
import { ethers, fhevm, network } from "hardhat";
import { NONE, Table, type DayMove, type NightMove } from "./harness";
import { readFileSync } from "node:fs";
import ts from "typescript";
import type { nightVerdict as NV } from "../../app/src/chain/verdict";
// the app's own verdict code (an ES module), compiled here so the test checks the exact file the game runs
const nightVerdict: typeof NV = (() => {
  const js = ts.transpileModule(readFileSync(`${__dirname}/../../app/src/chain/verdict.ts`, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const m = { exports: {} as { nightVerdict: typeof NV } };
  new Function("module", "exports", js)(m, m.exports);
  return m.exports.nightVerdict;
})();

const HCU_TX_LIMIT = 20_000_000; // Zama's per-transaction HCU budget on the coprocessor networks
const HCU_DEPTH_LIMIT = 5_000_000; // and its limit on the longest chain of dependent FHE ops in one transaction

describe("Hollowmere (FHE)", function () {
  this.timeout(600_000);
  beforeEach(function () {
    if (!fhevm.isMock) this.skip();
  });

  async function rolesOf(t: Table) {
    const r = await t.roles();
    return { r, hollow: r.map((h, i) => (h ? i : -1)).filter((i) => i >= 0), keepers: r.map((h, i) => (h ? -1 : i)).filter((i) => i >= 0) };
  }

  describe("the deal", () => {
    it("deals exactly k Hollow, different seats across games", async () => {
      const seen = new Set<string>();
      for (let g = 0; g < 5; g++) {
        const t = await Table.open(9, 2);
        const { hollow } = await rolesOf(t);
        expect(hollow).to.have.length(2);
        seen.add(hollow.join(","));
      }
      expect(seen.size).to.be.greaterThan(1, "the encrypted random deal never varied");
    });

    it("works for other table sizes (5 seats / 1 Hollow, 12 seats / 3 Hollow)", async () => {
      expect((await rolesOf(await Table.open(5, 1))).hollow).to.have.length(1);
      expect((await rolesOf(await Table.open(12, 3))).hollow).to.have.length(3);
    });

    it("each Hollow can read its partners; a Keeper's partner mask is empty", async () => {
      const t = await Table.open(9, 3);
      const { hollow, keepers } = await rolesOf(t);
      for (const h of hollow) expect(await t.mates(h)).to.deep.equal(hollow);
      for (const k of keepers.slice(0, 3)) expect(await t.mates(k)).to.deep.equal([]);
    });

    it("no seat can decrypt another seat's role, nor can an outsider (ACL)", async () => {
      const t = await Table.open(9, 2);
      await expect(t.role(1, t.seats[0])).to.be.rejected;
      await expect(t.role(0, t.outsider)).to.be.rejected;
      expect(typeof (await t.role(0))).to.equal("boolean");
    });

    it("rejects bad setups", async () => {
      const t = await Table.open(9, 2);
      const a = t.seats.map((s) => s.address);
      await expect(t.c.createGame(a.slice(0, 3), 1, 2, 3, 60)).to.be.revertedWithCustomError(t.c, "BadSetup");
      await expect(t.c.createGame(a.slice(0, 6), 3, 2, 3, 60)).to.be.revertedWithCustomError(t.c, "BadSetup");
      await expect(t.c.createGame([a[0], a[0], a[1], a[2], a[3]], 1, 2, 3, 60)).to.be.revertedWithCustomError(t.c, "BadSetup");
    });
  });

  describe("the Round Table (slates)", () => {
    it("banishes the most-chalked seat and reveals only their role", async () => {
      const t = await Table.open(9, 2);
      const { r, hollow } = await rolesOf(t);
      const target = hollow[0];
      const moves = Object.fromEntries(t.seats.map((_, i) => [i, { slate: i === target ? (target + 1) % 9 : target }]));
      const out = await t.day(moves);
      expect(out.banished).to.equal(target);
      expect(out.wasHollow).to.equal(r[target]);
      expect((await t.alive())[target]).to.equal(false);
    });

    it("a tie banishes nobody", async () => {
      const t = await Table.open(8, 2);
      const moves = Object.fromEntries(t.seats.map((_, i) => [i, { slate: i < 4 ? 6 : 7 }]));
      expect((await t.day(moves)).banished).to.equal(NONE);
    });

    it("more blank slates than any name banishes nobody", async () => {
      const t = await Table.open(9, 2);
      expect((await t.day({ 0: { slate: 3 }, 1: { slate: 3 } })).banished).to.equal(NONE); // 2 votes, 7 blanks
    });

    it("counts only the Hollow's botches, and only the count is published", async () => {
      const t = await Table.open(9, 2);
      const { hollow, keepers } = await rolesOf(t);
      const moves = { [hollow[0]]: { botch: true }, [hollow[1]]: { botch: true }, [keepers[0]]: { botch: true }, [keepers[1]]: { botch: true } };
      expect((await t.day(moves)).botches).to.equal(2);
    });
  });

  describe("the night", () => {
    async function toNight(t: Table, candles: number, hollow: number[]) {
      await t.day(Object.fromEntries(hollow.map((h) => [h, { candles }])));
    }

    it("the blade falls on the most-chalked Keeper when the altar is lit", async () => {
      const t = await Table.open(9, 2, 2);
      const { hollow, keepers } = await rolesOf(t);
      await toNight(t, 1, hollow); // 1 + 1 = 2 candles: enough
      const out = await t.night({ [hollow[0]]: { blade: keepers[0] }, [hollow[1]]: { blade: keepers[0] } });
      expect(out.victim).to.equal(keepers[0]);
      expect(out.held).to.equal(false);
      expect((await t.alive())[keepers[0]]).to.equal(false);
    });

    it("no blade without enough candles (and a Keeper's candles don't count)", async () => {
      const t = await Table.open(9, 2, 3);
      const { hollow, keepers } = await rolesOf(t);
      await t.day({ [hollow[0]]: { candles: 1 }, [keepers[0]]: { candles: 3 }, [keepers[1]]: { candles: 3 } });
      expect((await t.night({ [hollow[0]]: { blade: keepers[2] } })).victim).to.equal(NONE);
    });

    it("a claim is capped: one seat can't light the whole altar", async () => {
      const t = await Table.open(9, 2, 4, 3);
      const { hollow, keepers } = await rolesOf(t);
      await t.day({ [hollow[0]]: { candles: 200 } }); // capped to 3 < 4
      expect((await t.night({ [hollow[0]]: { blade: keepers[0] } })).victim).to.equal(NONE);
    });

    it("a Keeper's vigil over the victim stops the blade, and says so", async () => {
      const t = await Table.open(9, 2, 2);
      const { hollow, keepers } = await rolesOf(t);
      await toNight(t, 2, hollow);
      const out = await t.night({ [hollow[0]]: { blade: keepers[0] }, [keepers[1]]: { vigil: keepers[0] } });
      expect(out).to.deep.equal({ victim: NONE, held: true });
    });

    it("a Hollow's vigil counts for nothing, and the ritual refuses a partner", async () => {
      const t = await Table.open(9, 2, 2);
      const { hollow, keepers } = await rolesOf(t);
      await toNight(t, 2, hollow);
      const out = await t.night({ [hollow[0]]: { blade: hollow[1], vigil: keepers[0] }, [hollow[1]]: { blade: keepers[0], vigil: keepers[0] } });
      expect(out.victim).to.equal(keepers[0]); // the partner chalk added nothing; the Hollow "vigil" didn't block
    });

    it("a Keeper's blade counts for nothing", async () => {
      const t = await Table.open(9, 2, 2);
      const { hollow, keepers } = await rolesOf(t);
      await toNight(t, 2, hollow);
      expect((await t.night({ [keepers[0]]: { blade: keepers[1] }, [keepers[2]]: { blade: keepers[1] } })).victim).to.equal(NONE);
    });
  });

  describe("instant night: the castle's clear verdict matches the contract's", () => {
    it("random nights, played on chain, give exactly the verdict nightVerdict() predicts", async () => {
      let r = 0x5eed;
      const rnd = (k: number) => { r = (r * 48271) % 2147483647; return Math.floor((r / 2147483647) * k); };
      const seen = { death: 0, held: 0, quiet: 0 };
      for (let game = 0; game < 2; game++) {
        const t = await Table.open(9, 2, 2);
        const { hollow } = await rolesOf(t);
        const isH = t.seats.map((_, i) => hollow.includes(i));
        for (let night = 0; night < 3; night++) {
          const alive = await t.alive();
          const live = alive.map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
          if (!live.some((i) => isH[i]) || (await t.c.state(t.id)).phase !== 1n) break;
          const day: Record<number, DayMove> = {};
          for (const h of hollow) if (alive[h]) day[h] = { candles: rnd(3) }; // sometimes short of the 2 candles
          await t.day(day);
          const moves: Record<number, NightMove> = {}, blade: (number | null)[] = [], vigil: (number | null)[] = [];
          for (let i = 0; i < 9; i++) {
            const pick = isH[i] && rnd(3) ? live.find((k) => !isH[k])! : live[rnd(live.length)], b = rnd(4) ? pick : null, v = rnd(3) ? null : live[rnd(live.length)]; // Hollow mostly agree on one Keeper
            blade.push(alive[i] ? b : null); vigil.push(alive[i] ? v : null);
            if (alive[i]) moves[i] = { ...(b === null ? {} : { blade: b }), ...(v === null ? {} : { vigil: v }) };
          }
          const altar = hollow.filter((h) => alive[h]).reduce((a, h) => a + Math.min(day[h]?.candles ?? 0, 3), 0);
          const want = nightVerdict({ alive, hollow: isH, blade, vigil, altar, need: 2, ward: alive.map(() => false) });
          const got = await t.night(moves);
          expect({ victim: got.victim === NONE ? null : got.victim, held: got.held }).to.deep.equal({ victim: want.victim, held: want.held });
          seen[want.victim !== null ? "death" : want.held ? "held" : "quiet"]++;
        }
      }
      expect(seen.death, JSON.stringify(seen)).to.be.greaterThan(0);
      expect(seen.quiet, JSON.stringify(seen)).to.be.greaterThan(0);
    });
  });

  describe("relics (encrypted odds)", () => {
    it("public odds, private results: a perfect task finds about half the time, a failed one never, a Hollow never", async () => {
      const t = await Table.open(9, 2, 2);
      const { hollow, keepers } = await rolesOf(t);
      expect(await t.c.relicOdds(3)).to.equal(128);
      let hits = 0, draws = 0;
      for (let day = 0; day < 2; day++) {
        for (const k of keepers) for (let s = 0; s < 3; s++) { const f = await t.search(k, 3); draws++; if (f) { hits++; expect(f).to.be.within(1, 4); } }
        for (const h of hollow) for (let s = 0; s < 3; s++) expect(await t.search(h, 99), "a Hollow's search finds nothing").to.equal(0);
        await t.day();
        await t.night();
      }
      expect(hits / draws).to.be.within(0.25, 0.75); // 42 draws at 50%: outside this in under 1 run in 1,000
      const t0 = await Table.open(9, 2, 2);
      for (let s = 0; s < 3; s++) expect(await t0.search(0, 0)).to.equal(0);
    });

    it("only the finder can read the draw; three searches a day; none at night", async () => {
      const t = await Table.open(9, 2, 2);
      await t.search(0, 3);
      await expect(t.found(0, t.seats[1])).to.be.rejected;
      await expect(t.found(0, t.outsider)).to.be.rejected;
      await t.search(0, 3);
      await t.search(0, 3);
      await expect(t.c.connect(t.seats[0]).searchRoom(t.id, 3)).to.be.revertedWithCustomError(t.c, "NoSearchesLeft");
      await expect(t.c.connect(t.outsider).searchRoom(t.id, 3)).to.be.revertedWithCustomError(t.c, "NotSeated");
      await t.day();
      await expect(t.c.connect(t.seats[0]).searchRoom(t.id, 3)).to.be.revertedWithCustomError(t.c, "WrongPhase");
    });

    it("a Ward stops one blade under encryption, then shatters", async () => {
      const t = await Table.open(9, 2, 2);
      const { hollow, keepers } = await rolesOf(t);
      let warded = -1;
      for (let day = 0; day < 6 && warded < 0; day++) {
        for (const k of keepers) for (let s = 0; s < 3 && warded < 0; s++) if ((await t.search(k, 3)) === 1) warded = k;
        if (warded < 0) { await t.day(); await t.night(); }
      }
      expect(warded, "no Keeper found a Ward in 6 days").to.be.at.least(0);
      await t.day(Object.fromEntries(hollow.map((h) => [h, { candles: 1 }])));
      const out = await t.night(Object.fromEntries(hollow.map((h) => [h, { blade: warded }])));
      expect(out).to.deep.equal({ victim: NONE, held: true }); // the table can't tell a Ward from a vigil
      expect(await t.relic(warded)).to.equal(0);
      await t.day(Object.fromEntries(hollow.map((h) => [h, { candles: 1 }])));
      expect((await t.night(Object.fromEntries(hollow.map((h) => [h, { blade: warded }])))).victim).to.equal(warded);
    });
  });

  describe("the red letter (recruit)", () => {
    it("after a Hollow is banished, a letter + a yes turns a Keeper; partners learn of each other", async () => {
      const t = await Table.open(9, 2, 1);
      const { hollow, keepers } = await rolesOf(t);
      const [gone, left] = hollow;
      await t.day(Object.fromEntries(t.seats.map((_, i) => [i, { slate: gone, candles: i === left ? 1 : 0 }])));
      expect((await t.c.state(t.id)).letterOpen).to.equal(true);
      const target = keepers.find((k) => k !== gone)!;
      await t.night({ [left]: { letter: target }, [keepers[3]]: { letter: keepers[4] } }); // a Keeper's letter is a dud
      expect(await t.lettered(target)).to.equal(true);
      expect(await t.lettered(keepers[4])).to.equal(false);
      await t.day({ [target]: { join: true }, [keepers[4]]: { join: true } }); // only the lettered "yes" counts
      expect(await t.role(target)).to.equal(true);
      expect(await t.role(keepers[4])).to.equal(false);
      const all = [gone, left, target].sort((a, b) => a - b); // the banished Hollow's role is public already
      expect(await t.mates(target)).to.deep.equal(all);
      expect(await t.mates(left)).to.deep.equal(all);
    });

    it("a refusal changes nothing, and the letter goes out only once a game", async () => {
      const t = await Table.open(9, 2, 9);
      const { hollow, keepers } = await rolesOf(t);
      await t.day(Object.fromEntries(t.seats.map((_, i) => [i, { slate: hollow[0] }])));
      await t.night({ [hollow[1]]: { letter: keepers[0] } });
      await t.day({ [keepers[0]]: { join: false } });
      expect(await t.role(keepers[0])).to.equal(false);
      expect((await t.c.state(t.id)).letterOpen).to.equal(false);
    });
  });

  describe("winning", () => {
    it("Keepers win when the last Hollow is banished, and every role becomes public", async () => {
      const t = await Table.open(5, 1);
      const { hollow, r } = await rolesOf(t);
      await t.day(Object.fromEntries(t.seats.map((_, i) => [i, { slate: hollow[0] === i ? (i + 1) % 5 : hollow[0] }])));
      expect(await t.winner()).to.equal(1);
      for (let i = 0; i < 5; i++) expect(await fhevm.publicDecryptEbool(await t.c.roleHandle(t.id, i))).to.equal(r[i]);
    });

    it("the Hollow win at parity", async () => {
      const t = await Table.open(5, 2 - 1, 1); // 1 Hollow, 4 Keepers
      const { hollow, keepers } = await rolesOf(t);
      // banish a Keeper (4 left: 1H 3K), kill a Keeper (1H 2K), banish a Keeper (1H 1K) -> Hollow win
      await t.day(Object.fromEntries(t.seats.map((_, i) => [i, { slate: keepers[0] === i ? keepers[1] : keepers[0], candles: i === hollow[0] ? 1 : 0 }])));
      await t.night({ [hollow[0]]: { blade: keepers[1] } });
      expect(await t.winner()).to.equal(0);
      const alive = await t.living();
      await t.day(Object.fromEntries(alive.map((i) => [i, { slate: keepers[2] === i ? keepers[3] : keepers[2] }])));
      expect(await t.winner()).to.equal(2);
    });
  });

  describe("turn rules", () => {
    it("one submission per seat per phase; outsiders and the dead can't act", async () => {
      const t = await Table.open(9, 2);
      await t.sendDay(0);
      await expect(t.sendDay(0)).to.be.revertedWithCustomError(t.c, "AlreadySent");
      const e = await fhevm.createEncryptedInput(t.addr, t.outsider.address).addBool(false).add8(0).add8(0).addBool(false).encrypt();
      await expect(t.c.connect(t.outsider).submitDay(t.id, e.handles[0], e.handles[1], e.handles[2], e.handles[3], e.inputProof)).to.be.revertedWithCustomError(t.c, "NotSeated");
      await expect(t.sendNight(1)).to.be.revertedWithCustomError(t.c, "WrongPhase");
    });

    it("the phase can't close early, but anyone can close it after the deadline", async () => {
      const t = await Table.open(9, 2, 2, 3, 60);
      await t.sendDay(0);
      await expect(t.c.closeDay(t.id)).to.be.revertedWithCustomError(t.c, "NotReady");
      await network.provider.send("evm_increaseTime", [61]);
      await network.provider.send("evm_mine");
      await t.c.connect(t.outsider).closeDay(t.id);
      expect((await t.c.state(t.id)).awaiting).to.equal(true);
    });

    it("a forged decryption result is refused (KMS signatures checked on chain)", async () => {
      const t = await Table.open(9, 2);
      for (const i of await t.living()) await t.sendDay(i, { slate: 0 });
      await t.c.closeDay(t.id);
      const r = await t.decryptPending();
      const fake = ethers.AbiCoder.defaultAbiCoder().encode(["uint8", "bool", "uint8", "uint8"], [5, false, 0, 0]);
      await expect(t.c.resolveDay(t.id, fake, r.decryptionProof)).to.be.reverted;
      await t.c.resolveDay(t.id, r.abiEncodedClearValues, r.decryptionProof);
    });
  });

  describe("the bot runner (one proof for every bot seat)", () => {
    it("bot seats played by an operator, one encrypted input per phase, give the same verdicts", async () => {
      const t = await Table.open(9, 2, 2);
      await t.useOperator();
      const { hollow, keepers } = await rolesOf(t);
      const target = keepers.find((k) => k !== 0)!;
      // the Hollow light the altar; everyone chalks a Keeper, who is banished
      const day = await t.day(Object.fromEntries(t.seats.map((_, i) => [i, { slate: target, candles: hollow.includes(i) ? 1 : 0 }])));
      expect(day).to.deep.equal({ banished: target, wasHollow: false, botches: 0 });
      const victim = keepers.find((k) => k !== target)!;
      const night = await t.night(Object.fromEntries(hollow.map((h) => [h, { blade: victim }])));
      expect(night).to.deep.equal({ victim, held: false });
    });

    it("only a seat sets its own operator; an operator plays only seats that chose it", async () => {
      const t = await Table.open(9, 2);
      await expect(t.c.connect(t.outsider).setOperator(t.id, t.outsider.address)).to.be.revertedWithCustomError(t.c, "NotSeated");
      await t.useOperator(); // seats 1..8 chose seat 1's wallet; seat 0 (the human) did not
      const e = await fhevm.createEncryptedInput(t.addr, t.op.address).addBool(false).add8(0).add8(NONE).addBool(false).encrypt();
      const h = e.handles;
      await expect(t.c.connect(t.op).submitDayFor(t.id, 0, h[0], h[1], h[2], h[3], e.inputProof)).to.be.revertedWithCustomError(t.c, "NotSeated");
      await expect(t.c.connect(t.op).submitDayFor(t.id, 9, h[0], h[1], h[2], h[3], e.inputProof)).to.be.revertedWithCustomError(t.c, "NotSeated");
      const f = await fhevm.createEncryptedInput(t.addr, t.outsider.address).addBool(false).add8(0).add8(NONE).addBool(false).encrypt();
      await expect(t.c.connect(t.outsider).submitDayFor(t.id, 2, f.handles[0], f.handles[1], f.handles[2], f.handles[3], f.inputProof)).to.be.revertedWithCustomError(t.c, "NotSeated");
      await t.c.connect(t.op).submitDayFor(t.id, 2, h[0], h[1], h[2], h[3], e.inputProof);
      await expect(t.c.connect(t.op).submitDayFor(t.id, 2, h[0], h[1], h[2], h[3], e.inputProof)).to.be.revertedWithCustomError(t.c, "AlreadySent");
      await expect(t.sendDay(2)).to.be.revertedWithCustomError(t.c, "AlreadySent"); // the seat itself can't send twice either
      await expect(t.c.connect(t.op).submitNightFor(t.id, 3, h[1], h[2], h[2], e.inputProof)).to.be.revertedWithCustomError(t.c, "WrongPhase");
    });
  });

  it("every transaction stays inside Zama's HCU budget (12 seats, worst case)", async () => {
    const t = await Table.open(12, 3, 1);
    await t.useOperator(); // the bots go through the runner, the human (seat 0) sends its own: both paths measured
    const { hollow, keepers } = await rolesOf(t);
    await t.search(keepers[0], 3);
    await t.day(Object.fromEntries(t.seats.map((_, i) => [i, { slate: hollow[0], candles: 1 }])));
    await t.night({ [hollow[1]]: { blade: keepers[0], letter: keepers[1] } });
    await t.day({ [keepers[1]]: { join: true } }); // closeDay with a recruit: the heaviest close
    console.log("      HCU per transaction:", JSON.stringify(t.hcu), "\n      HCU depth:", JSON.stringify(t.depth));
    for (const [name, h] of Object.entries(t.hcu)) expect(h, name).to.be.lessThan(HCU_TX_LIMIT);
    for (const [name, d] of Object.entries(t.depth)) expect(d, name).to.be.lessThan(HCU_DEPTH_LIMIT);
  });
});
