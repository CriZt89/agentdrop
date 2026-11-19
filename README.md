# AgentDrop — Klaim Free Drop dengan Agent ID

dApp di BNB Chain untuk Binance Agent ID Hackathon (deadline submit **9 Des 2026 15:00 WIB**).
Creator mendaftarkan free drop, pemegang Agent ID mengklaimnya **1x per Agent ID**,
diverifikasi on-chain lewat registry Agent ID — anti-sybil beneran, bukan sekadar
cek alamat wallet.

## Arsitektur

```
agentdrop/
├── contracts/   # Hardhat: AgentDropHub + ADropToken + MockAgentID + test
└── frontend/    # Vite + React + TypeScript + ethers v6 (build statis, GitHub Pages)
```

- **AgentDropHub** (`contracts/contracts/AgentDropHub.sol`): creator escrow token saat
  `createDrop(token, amountPerClaim, maxClaims, expiresAt, name)`; `claim(dropId, agentId)`
  mensyaratkan `registry.ownerOf(agentId) == msg.sender` dan belum pernah klaim drop itu
  dengan agentId itu; `cancelDrop` mengembalikan sisa dana ke creator. `ReentrancyGuard`
  + checks-effects-interactions. Event untuk semua aksi.
- **ADropToken** (`contracts/contracts/ADropToken.sol`): ERC-20 demo "AgentDrop Demo"
  (ADROP), supply 1.000.000.000 ke deployer. Dipakai untuk mendanai drop demo pertama.
  BUKAN token asli siapa pun.
- **Registry Agent ID** (BNB Chain mainnet): `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`
  (ERC-721 "SPACE ID Agent ID", symbol AI). Hanya `ownerOf(uint256)` yang dipakai.
  `totalSupply()` revert di registry — jangan dipakai.

## Test (sudah dijalankan & lolos — lihat `contracts/README.md` untuk detail)

```bash
cd contracts
npm install
npx hardhat test            # 16 unit test (mock registry)
REPORT_GAS=1 npx hardhat test   # unit + 4 fork test mainnet BSC + gas report
```

Hasil verifikasi independen (19 Nov 2026): **20 passing, 0 failing**.
Fork test membaca `ownerOf` registry asli: Agent ID user
`63630042389674789867681959213394516641686427208152784567804667454238504803871`
= `0x9Fc19BEBf38778d4161E0da205BaD408dDD4d962` ✅; double-claim revert ✅;
claim dengan Agent ID milik orang lain revert ✅ (agentId asli ditemukan live dari
event Transfer registry).

Gas (rata-rata): `createDrop` 221.213 · `claim` 117.001 · `cancelDrop` 72.178 ·
deploy Hub 1.098.456 · deploy ADropToken 558.419.

## Frontend

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173
npm run build   # output dist/ (statis, base './' — siap GitHub Pages)
```

Fitur: hubungkan wallet (injected), daftar drop aktif, detail drop, klaim (input Agent ID
+ cek `ownerOf` + status klaim), buat drop (approve → createDrop). Semua teks UI baru
Bahasa Indonesia. Alamat kontrak diisi di `src/config.ts` (`HUB_ADDRESS`,
`ADROP_ADDRESS` — masih alamat nol sampai deploy); UI menampilkan banner dan
menonaktifkan klaim/buat-drop selama kontrak belum di-deploy.

## Deploy (HANYA setelah persetujuan eksplisit user — mainnet = signing/spending)

```bash
cd contracts
# Testnet dulu (disarankan):
BSC_TESTNET_PRIVATE_KEY=<key> npx hardhat run scripts/deploy.js --network bscTestnet
# Mainnet (butuh persetujuan eksplisit + preview biaya):
BSC_MAINNET_PRIVATE_KEY=<key> npx hardhat run scripts/deploy.js --network bsc
```

Jangan pernah menulis private key/seed ke repo, chat, atau file apa pun.
Setelah deploy: isi `HUB_ADDRESS`/`ADROP_ADDRESS` di `frontend/src/config.ts`,
`npm run build` ulang, verifikasi + open-source kontrak di BscScan, lalu deploy
frontend ke GitHub Pages.

## Yang masih kurang sebelum deploy mainnet

1. Persetujuan eksplisit user untuk deploy mainnet + biaya gas (preview dulu).
2. Deploy Hub + ADROP (disarankan testnet dulu), verifikasi BscScan.
3. Isi alamat kontrak di frontend, rebuild, uji klaim end-to-end sekali dengan wallet.
4. Hosting GitHub Pages + repo publik.
5. Distribusi: drop demo gratis pertama → undang ≥30 alamat Agent ID unik untuk
   klaim (syarat Innovation Award).
