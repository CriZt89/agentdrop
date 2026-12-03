require("@nomicfoundation/hardhat-toolbox");
require("hardhat-gas-reporter");

const BSC_RPC = "https://bsc-dataseed.binance.org/";
// Real SPACE ID Agent ID registry on BNB Chain mainnet.
const AGENT_ID_REGISTRY = "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24", // ^0.8.20; OZ 5.1 needs >=0.8.20, Paris EVM (BSC-safe, no mcopy)
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    hardhat: {
      // Forking is ENABLED only when FORK_BSC=1, so plain `npx hardhat test`
      // runs fast unit tests against mocks, while
      //   FORK_BSC=1 npx hardhat test test/fork.test.js
      // runs the fork tests against real BSC mainnet state.
      ...(process.env.FORK_BSC === "1"
        ? {
            forking: {
              url: process.env.BSC_RPC_URL || BSC_RPC,
            },
          }
        : {}),
    },
    // Placeholder only — no private key is ever committed here.
    // Deploy with: BSC_TESTNET_PRIVATE_KEY=<key> npx hardhat run scripts/deploy.js --network bscTestnet
    // (key must come from the environment / a local .env that is gitignored).
    bscTestnet: {
      url: "https://data-seed-prebsc-1-s1.binance.org:8545",
      accounts: process.env.BSC_TESTNET_PRIVATE_KEY
        ? [process.env.BSC_TESTNET_PRIVATE_KEY]
        : [],
    },
    // BNB Chain mainnet (chain 56). Defining the network deploys nothing;
    // a mainnet deploy still needs the user's explicit approval first.
    // Key comes from the environment only — never commit a real key.
    bsc: {
      url: process.env.BSC_RPC_URL || BSC_RPC,
      chainId: 56,
      accounts: process.env.BSC_MAINNET_PRIVATE_KEY
        ? [process.env.BSC_MAINNET_PRIVATE_KEY]
        : [],
    },
  },
  // BscScan source verification (hardhat-verify via toolbox).
  // API key from the environment only; empty string keeps local
  // compile/test working without a key.
  etherscan: {
    apiKey: {
      bsc: process.env.BSCSCAN_API_KEY || "",
      bscTestnet: process.env.BSCSCAN_API_KEY || "",
    },
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS === "1",
    currency: "USD",
    outputFile: "gas-report.txt",
    noColors: true,
  },
  mocha: {
    timeout: 120000,
  },
};

module.exports.AGENT_ID_REGISTRY = AGENT_ID_REGISTRY;
