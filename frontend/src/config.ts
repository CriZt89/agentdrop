// Konfigurasi alamat kontrak AgentDrop (BNB Chain mainnet).
//
// Cara isi setelah deploy:
//   1. Deploy AgentDropHub (lihat ../contracts).
//   2. Salin alamat hub + alamat token ADROP ke bawah ini.
//   3. `npm run build` ulang lalu deploy ulang ke GitHub Pages.

/** SPACE ID Agent ID Registry (ERC-721) — sudah live di BNB Chain mainnet. */
export const REGISTRY_ADDRESS =
  '0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F'

/** AgentDropHub — TODO: isi setelah deploy. Selama masih alamat nol, UI
 *  menampilkan banner "Kontrak belum di-deploy" dan menonaktifkan
 *  klaim / buat drop. */
export const HUB_ADDRESS = '0x0000000000000000000000000000000000000000'

/** Token ADROP (ERC-20) — TODO: isi setelah deploy. */
export const ADROP_ADDRESS = '0x0000000000000000000000000000000000000000'

/** BNB Chain mainnet. */
export const BSC_CHAIN_ID = 56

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
  `https://bscscan.com/tx/${hash}`

/** Link BscScan untuk sebuah alamat. */
export const bscScanAddressUrl = (address: string) =>
  `https://bscscan.com/address/${address}`
