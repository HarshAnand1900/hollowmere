import { ethers } from "hardhat";

/** Prints the Sepolia deployer address and balance (never the key). */
async function main() {
  const [d] = await ethers.getSigners();
  console.log(d.address, ethers.formatEther(await ethers.provider.getBalance(d.address)), "ETH");
}
main().catch((e) => { console.error(e); process.exit(1); });
