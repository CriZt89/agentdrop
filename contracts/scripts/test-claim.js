const { ethers } = require("hardhat");

// End-to-end claim test on BSC testnet (chain 97) — testnet only.
//
// Usage:
//   BSC_TESTNET_PRIVATE_KEY=<key> npx hardhat run scripts/test-claim.js --network bscTestnet
//
// Flow: approve Hub -> createDrop (100 ADROP x 10) -> claim with test Agent
// ID #1 -> verify state -> attempt double-claim (must revert).
// The deployer key must come from the environment only.
async function main() {
  const [deployer] = await ethers.getSigners();
  const net = await ethers.provider.getNetwork();
  console.log("Tester:", deployer.address);
  if (net.chainId !== 97n) {
    throw new Error("Refusing: this script is testnet-only (expected chainId 97)");
  }

  const HUB = "0x5b52Ab2efCd8a1c479F0D632e7433456fFA8fA15";
  const TOKEN = "0x5CDE5710913d7129a76f9Ea35657083Ed5b0b20d";
  const TEST_AGENT_ID = 1n;

  const token = await ethers.getContractAt("ADropToken", TOKEN);
  const hub = await ethers.getContractAt("AgentDropHub", HUB);

  const balBefore = await token.balanceOf(deployer.address);
  console.log("ADROP balance before:", ethers.formatEther(balBefore));

  // 1. Approve escrow.
  await (await token.approve(HUB, ethers.parseEther("1000"))).wait();
  console.log("Approved Hub for 1000 ADROP");

  // 2. Create drop: 100 ADROP per claim, 10 max claims, expires in 1 day.
  const expiresAt = Math.floor(Date.now() / 1000) + 24 * 3600;
  const tx = await hub.createDrop(TOKEN, ethers.parseEther("100"), 10, expiresAt, "Testnet demo drop");
  const receipt = await tx.wait();
  console.log("createDrop tx:", receipt.hash);
  console.log("dropCount:", (await hub.dropCount()).toString());

  // 3. Claim with test Agent ID #1.
  const claimTx = await hub.claim(0, TEST_AGENT_ID);
  const claimReceipt = await claimTx.wait();
  console.log("claim tx:", claimReceipt.hash);

  // 4. Verify state.
  const claimed = await hub.hasClaimed(0, TEST_AGENT_ID);
  const count = await hub.claimsCount(0);
  const balAfter = await token.balanceOf(deployer.address);
  console.log("hasClaimed(0, 1):", claimed);
  console.log("claimsCount(0):", count.toString());
  console.log("ADROP balance after:", ethers.formatEther(balAfter));
  const expected = balBefore - ethers.parseEther("900"); // 1000 escrowed - 100 claimed back
  console.log("Expected balance:", ethers.formatEther(expected));
  if (!claimed || count !== 1n || balAfter !== expected) {
    throw new Error("STATE MISMATCH after claim");
  }

  // 5. Double-claim must revert.
  try {
    await hub.claim.staticCall(0, TEST_AGENT_ID);
    throw new Error("DOUBLE CLAIM DID NOT REVERT");
  } catch (e) {
    if (e.message.includes("DOUBLE CLAIM DID NOT REVERT")) throw e;
    console.log("Double-claim reverts as expected:", e.message.slice(0, 120));
  }

  console.log("\n--- CLAIM TEST PASSED ---");
  console.log("Drop 0 claimed once by Agent ID #1; double-claim blocked.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
