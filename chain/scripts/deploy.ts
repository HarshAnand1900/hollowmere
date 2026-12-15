import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { ethers, fhevm, network } from "hardhat";

/** Deploys cSILVER (ERC-7984) and Hollowmere, locks the token to the game, and writes everything a client needs
 *  (contracts + Zama FHEVM addresses) to app/public/chain.json. */
async function main() {
  await fhevm.initializeCLIApi();
  const silver = await (await ethers.getContractFactory("HollowmereSilver")).deploy();
  await silver.waitForDeployment();
  const c = await (await ethers.getContractFactory("Hollowmere")).deploy(await silver.getAddress());
  await c.waitForDeployment();
  await (await silver.setGame(await c.getAddress())).wait();
  const meta = network.name === "sepolia" ? null : await ethers.provider.send("fhevm_relayer_metadata", []);
  const out = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    rpc: network.name === "localhost" ? "http://127.0.0.1:8545" : process.env.SEPOLIA_RPC,
    hollowmere: await c.getAddress(),
    silver: await silver.getAddress(),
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
  const tok = await import("../artifacts/contracts/HollowmereSilver.sol/HollowmereSilver.json");
  writeFileSync(`${__dirname}/../../app/src/chain/HollowmereSilver.abi.json`, JSON.stringify(tok.abi));
  console.log("Hollowmere deployed:", out.hollowmere, "with cSILVER", out.silver, "on", network.name);
  if (network.name === "sepolia")
    console.log(`Verify:\n  npx hardhat verify --network sepolia ${out.silver}\n  npx hardhat verify --network sepolia ${out.hollowmere} ${out.silver}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
