// Konfigurasi alamat kontrak AgentDrop — BSC MAINNET (Chain ID 56).
//
// Deploy mainnet 4 Des 2026 dari wallet agen (CREATE2 proxy):
//   Registry     0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F (SPACE ID Agent ID)
//   ADropToken   0x140569F4203F8752Ac8a0e1Ff1B4AaC580b19e39
//   AgentDropHub 0x88F28c139430cAa5054041BdA6C078A7f63d5790

/** Registry Agent ID asli (SPACE ID) di BSC mainnet. */
export const REGISTRY_ADDRESS =
  '0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F'

/** AgentDropHub (mainnet). */
export const HUB_ADDRESS = '0x88F28c139430cAa5054041BdA6C078A7f63d5790'

/** Token ADROP (ERC-20 demo, mainnet). */
export const ADROP_ADDRESS = '0x140569F4203F8752Ac8a0e1Ff1B4AaC580b19e39'

/** BSC mainnet. */
export const BSC_CHAIN_ID = 56

/** Nama jaringan untuk wallet_addEthereumChain. */
export const CHAIN_NAME = 'BNB Smart Chain'

/** Simbol mata uang asli BSC. */
export const NATIVE_SYMBOL = 'BNB'

/** RPC publik BSC mainnet hanya untuk baca (tanpa wallet). Bukan secret. */
export const BSC_PUBLIC_RPC = 'https://bsc-dataseed.binance.org'

/** Basis URL explorer mainnet. */
export const EXPLORER_BASE_URL = 'https://bscscan.com'

/** Alamat nol — penanda "belum di-deploy / belum diisi". */
export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

export const HUB_DEPLOYED =
  HUB_ADDRESS.toLowerCase() !== ZERO_ADDRESS.toLowerCase()

/** ABI minimal registry — hanya yang dipakai UI: ownerOf(tokenId). */
export const REGISTRY_ABI = [
  'function ownerOf(uint256 tokenId) view returns (address)',
]

/** Link BscScan untuk sebuah transaksi. */
export const bscScanTxUrl = (hash: string) =>
  `${EXPLORER_BASE_URL}/tx/${hash}`

/** Link BscScan untuk sebuah alamat. */
export const bscScanAddressUrl = (address: string) =>
  `${EXPLORER_BASE_URL}/address/${address}`
