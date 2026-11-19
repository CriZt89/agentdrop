// Probe: fork BSC at latest (via FORK_BSC=1 config) and read ownerOf immediately.
const { ethers, network } = require("hardhat");

async function main() {
  const registry = await ethers.getContractAt(
    ["function ownerOf(uint256 tokenId) external view returns (address)"],
    "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F"
  );
  const owner = await registry.ownerOf(
    63630042389674789867681959213394516641686427208152784567804667454238504803871n
  );
  console.log("ownerOf(user agentId) =", owner);
  console.log("block:", await ethers.provider.getBlockNumber());
  console.log("FORK PROBE OK");
}

main().catch((e) => { console.error("FORK PROBE FAIL:", e.message.slice(0, 300)); process.exit(1); });
