// Konfigurasi alamat kontrak AgentDrop — SAAT INI: BSC TESTNET (Chain ID 97).
//
// Deploy testnet 19 Nov 2026 (lihat ../deployments/bscTestnet.json):
//   MockAgentID  0x68A88F8d60157Ab72E46eBD58B7637486Ab7CAfa
//   ADropToken   0x5CDE5710913d7129a76f9Ea35657083Ed5b0b20d
//   AgentDropHub 0x5b52Ab2efCd8a1c479F0D632e7433456fFA8fA15
//
// Saat pindah ke mainnet: ganti nilai di bawah dengan alamat mainnet,
// registry asli 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F,
// BSC_CHAIN_ID 56, dan RPC + explorer mainnet.

/** Registry Agent ID di testnet — MOCK (registry asli hanya ada di mainnet).
 *  Mock ini bernama sama ("SPACE ID Agent ID", "AI") dan punya ownerOf. */
export const REGISTRY_ADDRESS =
  '0x68A88F8d60157Ab72E46eBD58B7637486Ab7CAfa'

/** AgentDropHub (testnet). */
export const HUB_ADDRESS = '0x5b52Ab2efCd8a1c479F0D632e7433456fFA8fA15'

/** Token ADROP (ERC-20, testnet). */
export const ADROP_ADDRESS = '0x5CDE5710913d7129a76f9Ea35657083Ed5b0b20d'

/** BSC Testnet. */
export const BSC_CHAIN_ID = 97

/** Nama jaringan untuk wallet_addEthereumChain. */
export const CHAIN_NAME = 'BNB Smart Chain Testnet'

/** Simbol mata uang asli testnet. */
export const NATIVE_SYMBOL = 'tBNB'

/** RPC publik BSC Testnet hanya untuk baca (tanpa wallet). Bukan secret. */
export const BSC_PUBLIC_RPC = 'https://data-seed-prebsc-1-s1.binance.org:8545'

/** Basis URL explorer testnet. */
export const EXPLORER_BASE_URL = 'https://testnet.bscscan.com'

/** Alamat nol — penanda "belum di-deploy / belum diisi". */
export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

export const HUB_DEPLOYED =
  HUB_ADDRESS.toLowerCase() !== ZERO_ADDRESS.toLowerCase()

/** ABI minimal registry — hanya yang dipakai UI: ownerOf(tokenId). */
export const REGISTRY_ABI = [
  'function ownerOf(uint256 tokenId) view returns (address)',
]

/** Link BscScan testnet untuk sebuah transaksi. */
export const bscScanTxUrl = (hash: string) =>
  `${EXPLORER_BASE_URL}/tx/${hash}`

/** Link BscScan testnet untuk sebuah alamat. */
export const bscScanAddressUrl = (address: string) =>
  `${EXPLORER_BASE_URL}/address/${address}`
