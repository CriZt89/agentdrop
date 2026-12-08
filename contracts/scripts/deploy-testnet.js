const { ethers } = require("hardhat");

// Deploy AgentDrop to BSC TESTNET (chain 97) with a mock Agent ID registry.
//
// Usage:
//   BSC_TESTNET_PRIVATE_KEY=<key> npx hardhat run scripts/deploy-testnet.js --network bscTestnet
//
// Why a mock registry: the real SPACE ID Agent ID registry
// (0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F) exists only on BNB mainnet.
// On testnet we deploy MockAgentID (same name/symbol/interface, permissionless
// mint) and point the Hub at it, so the claim flow can be tested end-to-end.
//
// NEVER run this against mainnet, and NEVER hardcode a private key here or in
// the repo. The deployer key must come from the environment only.
async function main() {
  const [deployer] = await ethers.getSigners();
  const net = await ethers.provider.getNetwork();
  console.log("Deployer:", deployer.address);
  console.log("Network:", net.name, "chainId:", net.chainId);
  if (net.chainId !== 97n) {
    throw new Error("Refusing: this script is testnet-only (expected chainId 97)");
  }

  // 1. Mock Agent ID registry + a test Agent ID for the deployer.
  const Mock = await ethers.getContractFactory("MockAgentID");
  const mock = await Mock.deploy();
  await mock.waitForDeployment();
  const mockAddr = await mock.getAddress();
  console.log("MockAgentID deployed:", mockAddr);

  const TEST_AGENT_ID = 1n;
  await (await mock.mint(deployer.address, TEST_AGENT_ID)).wait();
  console.log("Test Agent ID #1 minted to deployer:", deployer.address);

  // 2. Demo token.
  const Token = await ethers.getContractFactory("ADropToken");
  const token = await Token.deploy(deployer.address);
  await token.waitForDeployment();
  console.log("ADropToken deployed:", await token.getAddress());

  // 3. Hub pointed at the mock registry.
  const Hub = await ethers.getContractFactory("AgentDropHub");
  const hub = await Hub.deploy(mockAddr);
  await hub.waitForDeployment();
  console.log("AgentDropHub deployed:", await hub.getAddress());
  console.log("Hub registry:", await hub.registry());

  console.log("\n--- TESTNET DEPLOY SUMMARY ---");
  console.log("MockAgentID:", mockAddr);
  console.log("ADropToken:", await token.getAddress());
  console.log("AgentDropHub:", await hub.getAddress());
  console.log("Test Agent ID:", TEST_AGENT_ID.toString(), "owner:", deployer.address);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
