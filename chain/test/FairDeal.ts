// The deal is fair: over many encrypted deals on the FHE mock, every seat comes up Hollow about equally often and every
// deal has exactly k Hollow. Quick in the suite; the published run: DEALS=5000 npx hardhat test test/FairDeal.ts
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { Hollowmere, Hollowmere__factory } from "../types";

describe("the deal is fair (many encrypted deals)", function () {
  it("every seat is dealt Hollow about k/n of the time, and every deal has exactly k", async function () {
    if (!fhevm.isMock) this.skip();
    const DEALS = Number(process.env.DEALS ?? 60), n = 9, k = 2;
    this.timeout(0);
    const s = await ethers.getSigners();
    const c = (await ((await ethers.getContractFactory("Hollowmere")) as Hollowmere__factory).deploy()) as Hollowmere;
    const addr = await c.getAddress(), seats = s.slice(1, n + 1), hits = Array(n).fill(0);
    for (let d = 0; d < DEALS; d++) {
      await (await c.connect(seats[0]).createGame(seats.map((x) => x.address), k, 2, 3, 600)).wait();
      const id = await c.games();
      let dealt = 0;
      for (let i = 0; i < n; i++) if (await fhevm.userDecryptEbool(await c.roleHandle(id, i), addr, seats[i])) { hits[i]++; dealt++; }
      expect(dealt).to.equal(k, `deal ${d} had ${dealt} Hollow`);
    }
    // Pearson's chi-square over the seats (n-1 = 8 degrees of freedom): 26.1 is the 0.1% critical value, so a fair deal
    // fails this test about once in a thousand runs, and a deal leaning on any seat fails it quickly.
    const want = (DEALS * k) / n, chi = hits.reduce((a, h) => a + (h - want) ** 2 / want, 0);
    console.log(`      ${DEALS} deals, ${n} seats, ${k} Hollow: seat counts ${hits.join(" ")} (expected ${want.toFixed(1)} each), chi-square ${chi.toFixed(2)} on 8 df`);
    expect(chi).to.be.lessThan(26.1);
  });
});
