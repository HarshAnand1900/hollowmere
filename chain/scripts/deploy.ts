import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
    earlier: [] as { hollowmere: string; deployedAt: string }[], // older contracts on this network: their games stay checkable (?verify=ID&c=ADDRESS, ?proof)
  };
  const file = `${__dirname}/../../app/public/chain.json`, was = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  if (was?.chainId === out.chainId && was.hollowmere && was.hollowmere !== out.hollowmere)
    out.earlier = [{ hollowmere: was.hollowmere, deployedAt: was.deployedAt }, ...(was.earlier ?? [])];
  writeFileSync(file, JSON.stringify(out, null, 2));
  const art = await import("../artifacts/contracts/Hollowmere.sol/Hollowmere.json");
  writeFileSync(`${__dirname}/../../app/src/chain/Hollowmere.abi.json`, JSON.stringify(art.abi));
  console.log("Hollowmere deployed:", out.hollowmere, "on", network.name);
}
main().catch((e) => { console.error(e); process.exit(1); });
