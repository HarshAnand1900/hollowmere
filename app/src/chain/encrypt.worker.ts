/** Makes an encrypted input and its proof off the page (see inWorker in client.ts). Holds no key and signs nothing:
 *  an input needs only Zama's public key and the (contract, user) pair its proof is bound to. */
import { fheFor, encryptWith, type ChainInfo, type Op } from './client.ts'

self.onmessage = async (ev: MessageEvent<{ id: number; info: ChainInfo; user: string; ops: Op[] }>) => {
  const { id, info, user, ops } = ev.data
  try {
    const e = await encryptWith(await fheFor(info, null as never), info.hollowmere, user, ops) // the Sepolia path never uses the provider
    postMessage({ id, handles: e.handles, inputProof: e.inputProof })
  } catch (err) { postMessage({ id, error: (err as Error).message ?? String(err) }) }
}
