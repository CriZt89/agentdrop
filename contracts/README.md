# AgentDrop — Smart Contracts

Escrow hub for Agent-ID-gated token drops on BNB Chain, built for the
Binance Agent ID Hackathon.

- **Registry (SPACE ID Agent ID, BNB mainnet):**
  `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F` (ERC-721, symbol `AI`).
  Only `ownerOf(uint256)` is used — **`totalSupply()` REVERTS on the real
  registry, never call it.**
- **AgentDropHub:** a creator escrows ERC-20 tokens; any wallet that owns a
  given Agent ID can claim once per Agent ID per drop.
- **ADropToken:** demo ERC-20 (`ADROP`, 1,000,000,000 minted to deployer).

## Architecture

```
contracts/
├── AgentDropHub.sol        # escrow hub (ReentrancyGuard, checks-effects-interactions)
├── ADropToken.sol          # demo ERC-20 (OpenZeppelin)
└── mocks/MockAgentID.sol   # ERC-721 mock registry for unit tests
test/
├── AgentDropHub.test.js    # 16 unit tests (mock registry)
└── fork.test.js            # 4 tests against a real BSC mainnet fork
scripts/
├── deploy.js               # deploy hub + token (env key only, never hardcoded)
└── probe-fork.js           # minimal fork sanity probe (ownerOf on real registry)
```

### AgentDropHub — key functions

| Function | Notes |
|---|---|
| `constructor(address _registry)` | stores `registry` as `address public immutable` |
| `createDrop(token, amountPerClaim, maxClaims, expiresAt, name)` | escrows `amountPerClaim * maxClaims` via `transferFrom`; emits `DropCreated` |
| `claim(dropId, agentId)` | requires `registry.ownerOf(agentId) == msg.sender`; one claim per Agent ID; emits `Claimed` |
| `cancelDrop(dropId)` | creator only; refunds `(maxClaims - claims) * amountPerClaim`; emits `DropCancelled` |
| `getDrop / hasClaimed / claimsCount / dropCount` | views |

Events: `DropCreated(dropId, creator, token, amountPerClaim, maxClaims,
expiresAt, name)`, `Claimed(dropId, agentId, claimer, amount)`,
`DropCancelled(dropId, creator, refunded)`.

## Install

```bash
cd contracts
npm install
```

Solidity 0.8.24 (within `^0.8.20`), optimizer on (200 runs).
OpenZeppelin Contracts 5.1.0 — pinned deliberately: 5.6.x needs the Cancun
`mcopy` opcode, which is not safe to assume on BSC; 5.1.0 compiles for the
Paris EVM target.

## Test

```bash
# Unit tests only (mock registry, fast, no network)
npx hardhat test test/AgentDropHub.test.js

# Full suite: unit + BSC mainnet fork (needs internet)
npx hardhat test

# Fork tests only
npx hardhat test test/fork.test.js

# With gas report (writes gas-report.txt)
REPORT_GAS=1 npx hardhat test
```

Fork tests (`test/fork.test.js`) do `hardhat_reset` to a live BSC fork
themselves, so no special config flag is needed. They:

1. read `ownerOf` on the **real** registry for the user's Agent ID
   `63630042389674789867681959213394516641686427208152784567804667454238504803871`
   and assert the owner is `0x9Fc19BEBf38778d4161E0da205BaD408dDD4d962`;
2. impersonate that wallet (`hardhat_impersonateAccount` + `hardhat_setBalance`),
   deploy hub + token on the fork, create a drop and claim with the real
   Agent ID;
3. assert a second claim with the same Agent ID reverts;
4. assert a claim with a real Agent ID owned by someone else reverts
   (found live from registry `Transfer` events; falls back to agentId `1`
   and says so if no such ID is found).

### Public-RPC quirks (verified 2026-11-19)

Public BSC endpoints are inconsistent — the test works around them:

- `bsc-dataseed.binance.org`: `eth_getLogs` always returns
  `limit exceeded`; forking fails with `missing trie node` for never-seen
  accounts (pruned PBSS state behind its load balancer).
- `bsc-dataseed.bnbchain.org`: forking works, `eth_getLogs` is blocked.
- `1rpc.io/bnb`: `eth_getLogs` works but **only in 0–50 block ranges**, and
  it rate-limits heavy traffic — used only for the log scan, never as the
  fork RPC.

So the fork runs on `bnbchain.org` (pinned to latest − 16 blocks, with
retries on `missing trie node`) and the log scan runs on `1rpc.io` in
50-block chunks **before** forking, so the fork block stays fresh. If a
public endpoint degrades, the test retries and reports the failure instead
of silently passing.

## Gas report (measured, `REPORT_GAS=1 npx hardhat test`, 2026-11-19)

| Method | Avg gas | Min – Max |
|---|---|---|
| `createDrop` | **221,213** | 221,202 – 221,214 |
| `claim` | **117,001** | 105,777 – 122,451 |
| `cancelDrop` | 72,178 | — |
| Deploy `AgentDropHub` | 1,098,456 | — |
| Deploy `ADropToken` | 558,419 | — |

Full table: [`gas-report.txt`](gas-report.txt).

## Deploy

```bash
# BSC testnet — key ONLY from the environment, never committed:
BSC_TESTNET_PRIVATE_KEY=<key> npx hardhat run scripts/deploy.js --network bscTestnet
# Override the registry (e.g. a deployed MockAgentID on testnet):
REGISTRY=<address> BSC_TESTNET_PRIVATE_KEY=<key> npx hardhat run scripts/deploy.js --network bscTestnet
```

**Never run this against mainnet unless the deploy is explicitly approved,
and never put a private key or seed phrase in the repo, in chat, or in any
file.** `scripts/deploy.js` reads the key from the environment only.
Local sanity check (no real gas): `npx hardhat run scripts/deploy.js`.

## Frontend ABI

After compiling, the ABIs are exported to
`../frontend/src/contracts/abi.json` as `{ hub: [...], token: [...] }`
(`AgentDropHub` + `ADropToken`). Regenerate after any contract change:

```bash
npx hardhat compile
node -e "
const hub = require('./artifacts/contracts/AgentDropHub.sol/AgentDropHub.json');
const token = require('./artifacts/contracts/ADropToken.sol/ADropToken.json');
const fs = require('fs');
fs.writeFileSync('../frontend/src/contracts/abi.json',
  JSON.stringify({ hub: hub.abi, token: token.abi }, null, 2));"
```

## Test results (2026-11-19)

`REPORT_GAS=1 npx hardhat test` — **20 passing, 0 failing** (16 unit +
4 fork). Fork run found a real other-owner Agent ID live from `Transfer`
events (e.g. `39036277326896223504720171313424832026078426854391731710999428223381012608067`,
owner `0xE02104Deced88D8aCb94357C4D7037F5A706bf4c`) and verified the
ownership revert against it on the fork.
