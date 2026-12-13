import { writeFileSync } from "node:fs";
import { ethers, fhevm, network } from "hardhat";

/** Deploys Hollowmere and writes everything a client needs (contract + Zama FHEVM addresses) to app/public/chain.json. */
async function main() {
  await fhevm.initializeCLIApi();
  const c = await (await ethers.getContractFactory("Hollowmere")).deploy();
  await c.waitForDeployment();
  const meta = network.name === "sepolia" ? null : await ethers.provider.send("fhevm_relayer_metadata", []);
  const out = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    rpc: network.name === "localhost" ? "http://127.0.0.1:8545" : process.env.SEPOLIA_RPC,
    hollowmere: await c.getAddress(),
    fhevm: meta,
    deployedAt: new Date().toISOString(),
  };
  writeFileSync(`${__dirname}/../../app/public/chain.json`, JSON.stringify(out, null, 2));
  const art = await import("../artifacts/contracts/Hollowmere.sol/Hollowmere.json");
  writeFileSync(`${__dirname}/../../app/src/chain/Hollowmere.abi.json`, JSON.stringify(art.abi));
  console.log("Hollowmere deployed:", out.hollowmere, "on", network.name);
}
main().catch((e) => { console.error(e); process.exit(1); });
