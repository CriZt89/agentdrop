# AgentDrop — Frontend

Frontend dApp AgentDrop (hackathon Binance Agent ID): klaim token airdrop
dengan Binance Agent ID di BNB Chain. Vite + React 19 + TypeScript + ethers v6.
CSS murni, tanpa framework CSS berat. Build statis (base relatif `./`) sehingga
bisa di-host di path apa pun, termasuk GitHub Pages.

## Jalankan lokal (dev)

```bash
cd frontend
npm install
npm run dev
```

Buka URL yang ditampilkan Vite (biasanya http://localhost:5173).

## Build

```bash
npm run build
```

Output di `dist/` (statis). Cek hasil build:

```bash
npm run preview
# lalu di terminal lain:
curl -s http://localhost:4173/ | head
```

## Isi alamat kontrak (setelah deploy)

Edit `src/config.ts`:

| Konstanta | Isi |
|---|---|
| `REGISTRY_ADDRESS` | Sudah benar: `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F` (SPACE ID Agent ID, BNB Chain mainnet) |
| `HUB_ADDRESS` | Alamat `AgentDropHub` hasil deploy — ganti dari alamat nol |
| `ADROP_ADDRESS` | Alamat token ADROP (ERC-20) hasil deploy |

Selama `HUB_ADDRESS` masih alamat nol, UI menampilkan banner
"Kontrak belum di-deploy" dan menonaktifkan klaim / buat drop — tanpa data palsu.

`src/contracts/abi.json` berisi ABI hub + token. File ini adalah placeholder
sementara yang **akan ditimpa tim kontrak** dengan ABI hasil compile (format
sama: `{"hub": [...], "token": [...]}`).

## Deploy ke GitHub Pages

```bash
npm run build
# Salin isi dist/ ke branch gh-pages, atau pakai GitHub Actions
# "Deploy static content" dengan folder frontend/dist sebagai artefak.
# Karena vite.config.ts memakai base './', build bekerja di path apa pun
# (mis. https://<user>.github.io/<repo>/).
```

Contoh cepat (dari root repo, branch `gh-pages`):

```bash
npm --prefix frontend run build
git checkout --orphan gh-pages
cp -r frontend/dist/* .
git add . && git commit -m "Deploy AgentDrop frontend"
git push origin gh-pages --force
```

## Fitur

- **Hubungkan Wallet** — via `window.ethereum` (Binance Wallet / MetaMask);
  alamat tampil terpotong, ada tombol Putus. Cek jaringan: kalau bukan BNB
  Chain (56), tampil tombol "Pindah ke BNB Chain" (`wallet_switchEthereumChain`).
- **Daftar drop** — baca `dropCount` + `getDrop` dari hub; kartu berisi nama,
  token, jumlah per klaim, klaim terpakai/sisa, kedaluwarsa, status
  (Aktif/Habis/Kedaluwarsa/Dibatalkan).
- **Detail drop** — klik kartu; tampil semua field + status klaim wallet.
- **Klaim** — input Agent ID (string/BigInt, bukan `Number` — tokenId bisa
  > 2^53); tombol "Cek Kepemilikan" memanggil `registry.ownerOf(agentId)`;
  tombol "Klaim" aktif hanya bila pemilik == wallet terhubung dan belum pernah
  klaim. Status tx + hash + link BscScan ditampilkan.
- **Buat Drop** — form token, jumlah per klaim, maks klaim, kedaluwarsa, nama;
  langkah 1 approve token ke hub, langkah 2 `createDrop`; dropId hasil
  dibaca dari event `DropCreated` di receipt.

## Keamanan

- Tidak ada private key / seed / secret di repo ini. Jangan pernah menambahkannya.
- Tidak ada deploy mainnet/testnet dari frontend ini dan tidak ada transaksi
  yang dikirim tanpa klik + konfirmasi wallet oleh pengguna.
