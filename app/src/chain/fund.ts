import { ethers } from 'ethers'
/** Top up fresh seat wallets. Local: from the node's unlocked dev account. Sepolia: from the deployer wallet (bank),
 *  with a reserve sized to today's gas price (a seat's gas costs a tiny fraction of it; ethers locks maxFee * gasLimit upfront). */
export async function fund(p: ethers.JsonRpcProvider, addrs: string[], bank?: ethers.Signer) {
  bank ??= await p.getSigner(0)
  const floor = ethers.parseEther('0.0001'), reserve = ((await p.getFeeData()).maxFeePerGas ?? 0n) * 300_000_000n
  const value = bank instanceof ethers.JsonRpcSigner ? ethers.parseEther('1') : reserve > floor ? reserve : floor
  // shortcut: one nonce counter per call; two games funded at the same instant from one bank can clash. Queue fundings if hosting many tables.
  let nonce = await p.getTransactionCount(await bank.getAddress(), 'pending')
  const txs = []
  for (const to of addrs) txs.push(await bank.sendTransaction({ to, value, nonce: nonce++ }))
  await Promise.all(txs.map(t => t.wait()))
}
