const { expect } = require("chai");
const { ethers, network } = require("hardhat");

// Verified context (do NOT re-guess):
// - Real registry: 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F (SPACE ID Agent ID, ERC-721)
// - User Agent ID: 63630042389674789867681959213394516641686427208152784567804667454238504803871
// - Its owner: 0x9Fc19BEBf38778d4161E0da205BaD408dDD4d962
// - totalSupply() REVERTS on the real registry — never call it.
const REGISTRY = "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";
const USER_AGENT_ID =
  63630042389674789867681959213394516641686427208152784567804667454238504803871n;
const USER_WALLET = "0x9Fc19BEBf38778d4161E0da205BaD408dDD4d962";
const BSC_RPC = process.env.BSC_RPC_URL || "https://bsc-dataseed.binance.org/";

// Public-RPC notes (verified 2026-11-19, all from live probes):
// - bsc-dataseed.binance.org: state reads OK, but eth_getLogs always
//   "limit exceeded", and forking fails with "missing trie node" for
//   never-seen accounts (pruned PBSS state on its load-balanced backends).
// - bsc-dataseed.bnbchain.org: forking works, but eth_getLogs is blocked.
// - 1rpc.io/bnb: eth_getLogs works but ONLY in 0-50 block ranges, and it
//   rate-limits heavy traffic ("usage limit") — use it ONLY for the log scan.
// So: fork on bnbchain.org, scan logs on 1rpc.io, and scan FIRST so the
// fork block is as fresh as possible when state is read from it.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe("AgentDropHub — BSC mainnet fork", function () {
  this.timeout(600000);

  let hub, token, registry, userSigner;
  let otherAgentId = null;
  let otherOwner = null;

  before(async function () {
    // ---- Step 1: find a real Agent ID owned by someone else (log scan) ----
    // Direct provider only; does not touch the Hardhat fork.
    const logProvider = new ethers.JsonRpcProvider("https://1rpc.io/bnb");
    const logRegistry = new ethers.Contract(
      REGISTRY,
      ["function ownerOf(uint256 tokenId) external view returns (address)"],
      logProvider
    );
    const transferTopic = ethers.id("Transfer(address,address,uint256)");
    const scanLatest = await logProvider.getBlockNumber();
    const seen = new Set();
    let scanned = 0;
    let logsOk = true;
    outer: for (let to = scanLatest; to > scanLatest - 3000; to -= 50) {
      const from = Math.max(to - 49, scanLatest - 3000);
      let logs = null;
      for (let attempt = 1; attempt <= 3 && logs === null; attempt++) {
        try {
          logs = await logProvider.getLogs({
            address: REGISTRY,
            topics: [transferTopic],
            fromBlock: from,
            toBlock: to,
          });
        } catch (e) {
          console.log(`    getLogs ${from}-${to} attempt ${attempt} failed: ${String(e.message || e).slice(0, 90)}`);
          await sleep(8000);
        }
      }
      if (logs === null) { logsOk = false; break; }
      scanned += logs.length;
      for (const log of logs) {
        const tokenId = BigInt(log.topics[3]);
        if (seen.has(tokenId.toString()) || tokenId === USER_AGENT_ID) continue;
        seen.add(tokenId.toString());
        try {
          const owner = await logRegistry.ownerOf(tokenId);
          if (owner && owner.toLowerCase() !== USER_WALLET.toLowerCase()) {
            otherAgentId = tokenId;
            otherOwner = owner;
            break outer;
          }
        } catch {
          // token burned / stale log — skip
        }
        if (seen.size > 200) break outer;
      }
    }
    console.log(
      `    log scan: latest ${scanLatest}, scanned ${scanned} Transfer logs (logsOk=${logsOk}), ` +
        `otherAgentId=${otherAgentId === null ? "NOT FOUND" : otherAgentId.toString()} ` +
        `owner=${otherOwner || "-"}`
    );

    // ---- Step 2: fork BSC mainnet (fresh pin, retry on pruned-node errors) ----
    const candidates = ["https://bsc-dataseed.bnbchain.org/", BSC_RPC];
    let forkBlock = 0;
    let forked = false;
    let lastErr = null;
    for (let round = 1; round <= 3 && !forked; round++) {
      for (const url of [...new Set(candidates)]) {
        try {
          const probe = new ethers.JsonRpcProvider(url);
          const latest = await probe.getBlockNumber();
          forkBlock = latest - 16;
          await network.provider.send("hardhat_reset", [
            { forking: { jsonRpcUrl: url, blockNumber: forkBlock } },
          ]);
          const code = await ethers.provider.getCode(REGISTRY);
          if (code === "0x") throw new Error("registry has no code at fork block");
          console.log(`    fork: ${url} @ block ${forkBlock} (round ${round})`);
          forked = true;
          break;
        } catch (e) {
          lastErr = e;
          console.log(`    fork attempt failed on ${url} (round ${round}): ${String(e.message || e).slice(0, 110)}`);
        }
      }
      if (!forked) await sleep(5000);
    }
    if (!forked) throw lastErr || new Error("could not establish BSC fork");

    registry = await ethers.getContractAt(
      ["function ownerOf(uint256 tokenId) external view returns (address)"],
      REGISTRY
    );

    // ---- Step 3: impersonate user, fund with BNB, deploy hub + token ----
    // The public dataseed backends are load-balanced and occasionally serve
    // a node without the fork block's state ("missing trie node"), so retry
    // the whole impersonate+deploy sequence with a fresh fork pin.
    let deployed = false;
    for (let round = 1; round <= 3 && !deployed; round++) {
      try {
        await network.provider.send("hardhat_impersonateAccount", [USER_WALLET]);
        await network.provider.send("hardhat_setBalance", [
          USER_WALLET,
          "0x8AC7230489E80000", // 10 BNB
        ]);
        userSigner = await ethers.getSigner(USER_WALLET);

        const Hub = await ethers.getContractFactory("AgentDropHub", userSigner);
        hub = await Hub.deploy(REGISTRY);
        await hub.waitForDeployment();

        const Token = await ethers.getContractFactory("ADropToken", userSigner);
        token = await Token.deploy(USER_WALLET);
        await token.waitForDeployment();

        console.log(`    deployed on fork @ ${forkBlock}: hub=${await hub.getAddress()} token=${await token.getAddress()}`);
        deployed = true;
      } catch (e) {
        console.log(`    impersonate/deploy round ${round} failed: ${String(e.message || e).slice(0, 110)}`);
        if (round < 3) {
          const probe = new ethers.JsonRpcProvider(candidates[0]);
          const latest = await probe.getBlockNumber();
          forkBlock = latest - 16;
          await network.provider.send("hardhat_reset", [
            { forking: { jsonRpcUrl: candidates[0], blockNumber: forkBlock } },
          ]);
          await sleep(3000);
        } else {
          throw e;
        }
      }
    }
  });

  after(async function () {
    try {
      await network.provider.send("hardhat_stopImpersonatingAccount", [USER_WALLET]);
    } catch { /* ignore */ }
  });

  it("(a) ownerOf(real registry, user agentId) == 0x9Fc19BEBf38778d4161E0da205BaD408dDD4d962", async function () {
    const owner = await registry.ownerOf(USER_AGENT_ID);
    expect(owner.toLowerCase()).to.equal(USER_WALLET.toLowerCase());
  });

  it("(b) impersonated user creates a drop and claims with their real Agent ID", async function () {
    const amount = ethers.parseEther("10");
    const maxClaims = 3;
    const block = await ethers.provider.getBlock("latest");
    const expiresAt = Number(block.timestamp) + 3600;

    await token.connect(userSigner).approve(await hub.getAddress(), amount * BigInt(maxClaims));
    await expect(
      hub.connect(userSigner).createDrop(
        await token.getAddress(), amount, maxClaims, expiresAt, "Fork Drop"
      )
    ).to.emit(hub, "DropCreated");

    const before = await token.balanceOf(USER_WALLET);
    await expect(hub.connect(userSigner).claim(0, USER_AGENT_ID))
      .to.emit(hub, "Claimed")
      .withArgs(0, USER_AGENT_ID, USER_WALLET, amount);
    expect(await token.balanceOf(USER_WALLET)).to.equal(before + amount);
    expect(await hub.hasClaimed(0, USER_AGENT_ID)).to.equal(true);
    expect(await hub.claimsCount(0)).to.equal(1);
  });

  it("(c) second claim with the same Agent ID reverts", async function () {
    await expect(hub.connect(userSigner).claim(0, USER_AGENT_ID)).to.be.revertedWith(
      "AgentDropHub: already claimed"
    );
  });

  it("(d) claim with an Agent ID owned by someone else reverts", async function () {
    if (otherAgentId === null) {
      console.log("    NOTE: no other-owner Agent ID found in scanned Transfer logs; falling back to agentId 1");
      otherAgentId = 1n;
    } else {
      // Re-verify on the fork: the log-scan owner must still hold it here.
      // If ownership changed (or it is somehow the user's), fall back to
      // agentId 1 so the test still proves the ownership check.
      const ownerOnFork = await registry.ownerOf(otherAgentId);
      if (ownerOnFork.toLowerCase() === USER_WALLET.toLowerCase()) {
        console.log(`    NOTE: scanned agentId ${otherAgentId} is owned by user on fork; falling back to agentId 1`);
        otherAgentId = 1n;
      } else {
        console.log(`    (d) using real agentId ${otherAgentId}, owner on fork ${ownerOnFork}`);
      }
    }
    await expect(hub.connect(userSigner).claim(0, otherAgentId)).to.be.revertedWith(
      "AgentDropHub: caller does not own agentId"
    );
  });
});
