// One command for a local sealed table: a Hardhat node with Zama's mock FHEVM, then Hollowmere deployed on it.
// The app reads app/public/chain.json to find both. Ctrl+C stops the node.
import { spawn } from 'node:child_process'
const node = spawn('npx', ['hardhat', 'node'], { stdio: ['ignore', 'pipe', 'inherit'] })
let deployed = false
node.stdout.on('data', d => {
  const s = String(d)
  if (!deployed && s.includes('Started HTTP')) {
    deployed = true
    const dep = spawn('npx', ['hardhat', 'run', 'scripts/deploy.ts', '--network', 'localhost'], { stdio: 'inherit' })
    dep.on('exit', c => console.log(c === 0 ? '\nSealed table ready. Start the game (cd app && npm run dev) and pick SEALED in the lobby.' : 'Deploy failed.'))
  }
})
process.on('SIGINT', () => { node.kill('SIGINT'); process.exit(0) })
