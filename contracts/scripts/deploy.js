const { ethers } = require("hardhat");

// Deploy AgentDropHub + ADropToken.
//
// Usage (BSC testnet):
//   BSC_TESTNET_PRIVATE_KEY=<key> npx hardhat run scripts/deploy.js --network bscTestnet
//
// NEVER run this against mainnet with a real key unless the deploy is
// explicitly approved, and NEVER hardcode a private key here or in the repo.
// The deployer key must come from the environment only.
async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);
  console.log("Network:", (await ethers.provider.getNetwork()).name,
    "chainId:", (await ethers.provider.getNetwork()).chainId);

  // SPACE ID Agent ID registry (BNB Chain mainnet). On testnet, pass a
  // different registry via REGISTRY env var (e.g. a deployed MockAgentID).
  const registry = process.env.REGISTRY || "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";
  console.log("Registry:", registry);

  const Token = await ethers.getContractFactory("ADropToken");
  const token = await Token.deploy(deployer.address);
  await token.waitForDeployment();
  console.log("ADropToken deployed:", await token.getAddress());

  const Hub = await ethers.getContractFactory("AgentDropHub");
  const hub = await Hub.deploy(registry);
  await hub.waitForDeployment();
  console.log("AgentDropHub deployed:", await hub.getAddress());
  console.log("Hub registry:", await hub.registry());
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
