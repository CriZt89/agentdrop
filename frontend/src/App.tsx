import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BrowserProvider, Contract, ContractFactory, JsonRpcProvider, formatUnits, isAddress, parseUnits } from 'ethers'
import type { Eip1193Provider, InterfaceAbi } from 'ethers'
import {
  ADROP_ADDRESS,
  BSC_CHAIN_ID,
  BSC_PUBLIC_RPC,
  CHAIN_NAME,
  EXPLORER_BASE_URL,
  HUB_ADDRESS,
  HUB_DEPLOYED,
  NATIVE_SYMBOL,
  REGISTRY_ABI,
  REGISTRY_ADDRESS,
  bscScanAddressUrl,
  bscScanTxUrl,
} from './config'
import abiJson from './contracts/abi.json'
import adropTokenJson from './contracts/adrop-token.json'

/** ABI hasil compile Hardhat (JSON). ethers v6 menerima format ini sebagai InterfaceAbi. */
const HUB_ABI: InterfaceAbi = abiJson.hub
const TOKEN_ABI: InterfaceAbi = abiJson.token

/** Agent ID contoh — isi dengan Agent ID milik pengklaim. */
const CONTOH_AGENT_ID = '1'

declare global {
  interface Window {
    ethereum?: Eip1193Provider & {
      on?: (event: string, cb: (...args: unknown[]) => void) => void
      removeListener?: (event: string, cb: (...args: unknown[]) => void) => void
    }
  }
}

type DropStatus = 'Aktif' | 'Habis' | 'Kedaluwarsa' | 'Dibatalkan'

interface DropInfo {
  id: number
  creator: string
  token: string
  amountPerClaim: bigint
  maxClaims: bigint
  claims: bigint
  expiresAt: bigint
  cancelled: boolean
  name: string
  symbol: string
  decimals: number
}

type TxStatus = 'idle' | 'menunggu' | 'dikonfirmasi' | 'gagal'

function shortAddress(addr: string): string {
  if (!addr || addr.length < 10) return addr
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

function formatTanggal(ts: bigint): string {
  const d = new Date(Number(ts) * 1000)
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function statusDrop(d: DropInfo): DropStatus {
  if (d.cancelled) return 'Dibatalkan'
  if (d.claims >= d.maxClaims) return 'Habis'
  if (BigInt(Math.floor(Date.now() / 1000)) >= d.expiresAt) return 'Kedaluwarsa'
  return 'Aktif'
}

function pesanError(e: unknown): string {
  if (typeof e === 'object' && e !== null) {
    const err = e as { code?: unknown; reason?: unknown; message?: unknown }
    if (err.code === 4001 || err.code === 'ACTION_REJECTED')
      return 'Transaksi ditolak oleh pengguna di wallet.'
    if (typeof err.reason === 'string' && err.reason) return err.reason
    if (typeof err.message === 'string') {
      // Potong pesan revert ethers yang panjang.
      const m = err.message
      const match = m.match(/reverted with reason string '([^']+)'/)
      if (match) return `Kontrak menolak: ${match[1]}`
      return m.length > 200 ? m.slice(0, 200) + '…' : m
    }
  }
  return 'Terjadi kesalahan yang tidak diketahui.'
}

export default function App() {
  const [account, setAccount] = useState<string | null>(null)
  const [chainId, setChainId] = useState<number | null>(null)
  const [drops, setDrops] = useState<DropInfo[]>([])
  const [loadingDrops, setLoadingDrops] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  // Klaim
  const [agentId, setAgentId] = useState('')
  const [owner, setOwner] = useState<string | null>(null)
  const [checkingOwner, setCheckingOwner] = useState(false)
  const [hasClaimed, setHasClaimed] = useState<boolean | null>(null)
  const [claimStatus, setClaimStatus] = useState<TxStatus>('idle')
  const [claimTx, setClaimTx] = useState<string | null>(null)

  // Buat drop
  const [tokenAddr, setTokenAddr] = useState(ADROP_ADDRESS)
  const [amount, setAmount] = useState('')
  const [maxClaims, setMaxClaims] = useState('')
  const [expiry, setExpiry] = useState('')
  const [dropName, setDropName] = useState('')
  const [createStep, setCreateStep] = useState('')
  const [createTx, setCreateTx] = useState<string | null>(null)
  const [createdDropId, setCreatedDropId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  // Deploy token demo
  const [deploying, setDeploying] = useState(false)
  const [deployStep, setDeployStep] = useState('')
  const [deployTx, setDeployTx] = useState<string | null>(null)
  const [deployedToken, setDeployedToken] = useState<string | null>(null)

  const readProvider = useMemo(() => new JsonRpcProvider(BSC_PUBLIC_RPC), [])
  const tokenMetaCache = useRef(new Map<string, { symbol: string; decimals: number }>())

  const isBsc = chainId === BSC_CHAIN_ID
  const selected = drops.find((d) => d.id === selectedId) ?? null
  const ownerIsWallet =
    owner !== null && account !== null && owner.toLowerCase() === account.toLowerCase()
  const canClaim =
    HUB_DEPLOYED &&
    selected !== null &&
    statusDrop(selected) === 'Aktif' &&
    account !== null &&
    isBsc &&
    ownerIsWallet &&
    hasClaimed === false

  const getBrowserProvider = useCallback((): BrowserProvider | null => {
    if (!window.ethereum) return null
    return new BrowserProvider(window.ethereum)
  }, [])

  const muatDrops = useCallback(async () => {
    if (!HUB_DEPLOYED) {
      setDrops([])
      return
    }
    setLoadingDrops(true)
    setError(null)
    try {
      const hub = new Contract(HUB_ADDRESS, HUB_ABI, readProvider)
      const count: bigint = await hub.dropCount()
      const list: DropInfo[] = []
      // Baca dari yang terbaru; batasi 100 drop terakhir agar tidak berat.
      const total = Number(count)
      const start = Math.max(0, total - 100)
      for (let i = total - 1; i >= start; i--) {
        const raw = await hub.getDrop(i)
        const tokenAddrLower = (raw.token as string).toLowerCase()
        let meta = tokenMetaCache.current.get(tokenAddrLower)
        if (!meta) {
          try {
            const token = new Contract(raw.token as string, TOKEN_ABI, readProvider)
            const [symbol, decimals] = await Promise.all([
              token.symbol() as Promise<string>,
              token.decimals() as Promise<number>,
            ])
            meta = { symbol, decimals: Number(decimals) }
          } catch {
            meta = { symbol: 'TOKEN', decimals: 18 }
          }
          tokenMetaCache.current.set(tokenAddrLower, meta)
        }
        list.push({
          id: i,
          creator: raw.creator as string,
          token: raw.token as string,
          amountPerClaim: raw.amountPerClaim as bigint,
          maxClaims: raw.maxClaims as bigint,
          claims: raw.claims as bigint,
          expiresAt: raw.expiresAt as bigint,
          cancelled: raw.cancelled as boolean,
          name: raw.name as string,
          symbol: meta.symbol,
          decimals: meta.decimals,
        })
      }
      setDrops(list)
    } catch (e) {
      setError(`Gagal memuat daftar drop: ${pesanError(e)}`)
    } finally {
      setLoadingDrops(false)
    }
  }, [readProvider])

  const refreshChainAndAccount = useCallback(async () => {
    const provider = getBrowserProvider()
    if (!provider) return
    try {
      const network = await provider.getNetwork()
      setChainId(Number(network.chainId))
      const accounts = await provider.listAccounts()
      setAccount(accounts.length > 0 ? accounts[0].address : null)
    } catch {
      // Abaikan — wallet mungkin belum memberi izin.
    }
  }, [getBrowserProvider])

  useEffect(() => {
    void muatDrops()
  }, [muatDrops])

  useEffect(() => {
    void refreshChainAndAccount()
    const eth = window.ethereum
    if (!eth?.on) return
    const onAccounts = () => void refreshChainAndAccount()
    const onChain = () => void refreshChainAndAccount()
    eth.on('accountsChanged', onAccounts)
    eth.on('chainChanged', onChain)
    return () => {
      eth.removeListener?.('accountsChanged', onAccounts)
      eth.removeListener?.('chainChanged', onChain)
    }
  }, [refreshChainAndAccount])

  // Reset status klaim saat drop / agentId berubah.
  useEffect(() => {
    setOwner(null)
    setHasClaimed(null)
    setClaimStatus('idle')
    setClaimTx(null)
  }, [selectedId, agentId])

  const hubungkanWallet = async () => {
    setError(null)
    if (!window.ethereum) {
      setError(
        'Wallet tidak ditemukan. Pasang Binance Wallet atau MetaMask di browser Anda, lalu muat ulang halaman.',
      )
      return
    }
    try {
      const provider = getBrowserProvider()
      if (!provider) return
      const accounts = await provider.send('eth_requestAccounts', [])
      if (accounts.length > 0) setAccount(accounts[0] as string)
      await refreshChainAndAccount()
    } catch (e) {
      setError(pesanError(e))
    }
  }

  const putuskanWallet = () => {
    setAccount(null)
    setOwner(null)
    setHasClaimed(null)
  }

  const pindahKeBsc = async () => {
    setError(null)
    if (!window.ethereum) {
      setError('Wallet tidak ditemukan.')
      return
    }
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${BSC_CHAIN_ID.toString(16)}` }],
      })
      await refreshChainAndAccount()
    } catch (e) {
      const err = e as { code?: number; message?: string }
      if (err.code === 4902) {
        // Jaringan belum terdaftar di wallet — coba tambahkan.
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: `0x${BSC_CHAIN_ID.toString(16)}`,
                chainName: CHAIN_NAME,
                nativeCurrency: { name: 'BNB', symbol: NATIVE_SYMBOL, decimals: 18 },
                rpcUrls: [BSC_PUBLIC_RPC],
                blockExplorerUrls: [EXPLORER_BASE_URL],
              },
            ],
          })
          await refreshChainAndAccount()
        } catch (e2) {
          setError(pesanError(e2))
        }
      } else {
        setError(pesanError(e))
      }
    }
  }

  const cekKepemilikan = async () => {
    setError(null)
    setOwner(null)
    setHasClaimed(null)
    const trimmed = agentId.trim()
    if (!/^\d+$/.test(trimmed)) {
      setError('Agent ID harus berupa angka desimal (tanpa huruf atau simbol).')
      return
    }
    setCheckingOwner(true)
    try {
      // Agent ID bisa > 2^53 — selalu pakai BigInt, JANGAN Number.
      const tokenId = BigInt(trimmed)
      const registry = new Contract(REGISTRY_ADDRESS, REGISTRY_ABI, readProvider)
      const pemilik: string = await registry.ownerOf(tokenId)
      setOwner(pemilik)
      if (selected !== null && HUB_DEPLOYED) {
        const hub = new Contract(HUB_ADDRESS, HUB_ABI, readProvider)
        const claimed: boolean = await hub.hasClaimed(selected.id, tokenId)
        setHasClaimed(claimed)
      }
    } catch (e) {
      setError(`Gagal memeriksa kepemilikan: ${pesanError(e)} (pastikan Agent ID benar dan memang ada pemiliknya)`)
    } finally {
      setCheckingOwner(false)
    }
  }

  const klaim = async () => {
    setError(null)
    if (!selected || !account) return
    const trimmed = agentId.trim()
    if (!/^\d+$/.test(trimmed)) {
      setError('Agent ID harus berupa angka desimal.')
      return
    }
    if (!ownerIsWallet) {
      setError('Agent ID ini bukan milik wallet yang terhubung. Klik "Cek Kepemilikan" dulu.')
      return
    }
    const provider = getBrowserProvider()
    if (!provider) {
      setError('Wallet tidak ditemukan.')
      return
    }
    setClaimStatus('menunggu')
    setClaimTx(null)
    try {
      const signer = await provider.getSigner()
      const hub = new Contract(HUB_ADDRESS, HUB_ABI, signer)
      const tx = await hub.claim(selected.id, BigInt(trimmed))
      setClaimTx(tx.hash as string)
      await tx.wait()
      setClaimStatus('dikonfirmasi')
      setHasClaimed(true)
      void muatDrops()
    } catch (e) {
      setClaimStatus('gagal')
      setError(pesanError(e))
    }
  }

  const deployTokenDemo = async () => {
    setError(null)
    setDeployedToken(null)
    setDeployTx(null)
    if (!window.ethereum) {
      setError(
        'Wallet tidak ditemukan. Pasang Binance Wallet atau MetaMask di browser Anda, lalu muat ulang halaman.',
      )
      return
    }
    setDeploying(true)
    try {
      // Hubungkan wallet dulu bila belum terhubung (pola yang sama dengan tombol Hubungkan).
      const provider = getBrowserProvider()
      if (!provider) return
      let alamat = account
      if (!alamat) {
        const accounts = await provider.send('eth_requestAccounts', [])
        if (accounts.length === 0) {
          setError('Tidak ada akun wallet yang terhubung.')
          return
        }
        alamat = accounts[0] as string
        setAccount(alamat)
        await refreshChainAndAccount()
      }
      const network = await provider.getNetwork()
      if (Number(network.chainId) !== BSC_CHAIN_ID) {
        setError('Pindah ke BSC mainnet dulu (tombol "Pindah ke BSC Mainnet" di atas), lalu coba lagi.')
        return
      }
      const signer = await provider.getSigner()
      const recipient = await signer.getAddress()
      setDeployStep('Menunggu konfirmasi deploy di wallet…')
      const factory = new ContractFactory(
        adropTokenJson.abi as InterfaceAbi,
        adropTokenJson.bytecode,
        signer,
      )
      const token = await factory.deploy(recipient)
      const tx = token.deploymentTransaction()
      if (tx) setDeployTx(tx.hash)
      setDeployStep('Deploy terkirim, menunggu konfirmasi blockchain…')
      await token.waitForDeployment()
      const alamatToken = await token.getAddress()
      setDeployedToken(alamatToken)
      setTokenAddr(alamatToken)
      setDeployStep('Token demo berhasil di-deploy. Alamatnya sudah terisi di kolom token di bawah — lanjut isi jumlah, maks klaim, kedaluwarsa, nama, lalu Buat Drop.')
    } catch (e) {
      setDeployStep('')
      setError(`Deploy token demo gagal: ${pesanError(e)}`)
    } finally {
      setDeploying(false)
    }
  }

  const buatDrop = async () => {
    setError(null)
    setCreatedDropId(null)
    setCreateTx(null)
    if (!account || !isBsc) {
      setError('Hubungkan wallet dan pindah ke BSC mainnet dulu.')
      return
    }
    if (!isAddress(tokenAddr)) {
      setError('Alamat token tidak valid.')
      return
    }
    const amountNum = Number(amount)
    const maxNum = Number(maxClaims)
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Jumlah per klaim harus lebih dari 0.')
      return
    }
    if (!Number.isInteger(maxNum) || maxNum <= 0) {
      setError('Maks klaim harus bilangan bulat lebih dari 0.')
      return
    }
    const expiresMs = new Date(expiry).getTime()
    if (!expiry || Number.isNaN(expiresMs) || expiresMs <= Date.now()) {
      setError('Tanggal kedaluwarsa harus di masa depan.')
      return
    }
    if (!dropName.trim()) {
      setError('Nama drop wajib diisi.')
      return
    }
    const provider = getBrowserProvider()
    if (!provider) {
      setError('Wallet tidak ditemukan.')
      return
    }
    setCreating(true)
    try {
      const signer = await provider.getSigner()
      const token = new Contract(tokenAddr, TOKEN_ABI, signer)
      const decimals: number = Number(await token.decimals())
      const amountPerClaim = parseUnits(amount, decimals)
      const total = amountPerClaim * BigInt(maxNum)
      const expiresAt = BigInt(Math.floor(expiresMs / 1000))

      // Langkah 1: approve token ke hub.
      setCreateStep('Langkah 1/2: menyetujui (approve) token ke hub…')
      const hub = new Contract(HUB_ADDRESS, HUB_ABI, signer)
      const approveTx = await token.approve(HUB_ADDRESS, total)
      setCreateTx(approveTx.hash as string)
      await approveTx.wait()

      // Langkah 2: createDrop.
      setCreateStep('Langkah 2/2: membuat drop di hub…')
      const tx = await hub.createDrop(
        tokenAddr,
        amountPerClaim,
        BigInt(maxNum),
        expiresAt,
        dropName.trim(),
      )
      setCreateTx(tx.hash as string)
      const receipt = await tx.wait()
      setCreateStep('Drop berhasil dibuat.')
      // Ambil dropId dari event DropCreated di receipt.
      let dropId: string | null = null
      try {
        for (const log of receipt.logs as Array<{ topics: string[]; data: string }>) {
          const parsed = hub.interface.parseLog(log)
          if (parsed && parsed.name === 'DropCreated') {
            dropId = (parsed.args.dropId as bigint).toString()
            break
          }
        }
      } catch {
        dropId = null
      }
      setCreatedDropId(dropId)
      void muatDrops()
    } catch (e) {
      setCreateStep('')
      setError(pesanError(e))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>AgentDrop</h1>
          <p className="subtitle">
            Klaim token airdrop dengan Binance Agent ID — di BNB Chain.
          </p>
        </div>
        <div className="wallet-box">
          {account ? (
            <>
              <span className="wallet-addr" title={account}>
                {shortAddress(account)}
              </span>
              <span className={`chain-badge ${isBsc ? 'ok' : 'warn'}`}>
                {chainId === null ? 'Jaringan?' : isBsc ? 'BSC Mainnet' : `Chain ${chainId}`}
              </span>
              <button type="button" className="btn secondary" onClick={putuskanWallet}>
                Putus
              </button>
            </>
          ) : (
            <button type="button" className="btn primary" onClick={hubungkanWallet}>
              Hubungkan Wallet
            </button>
          )}
        </div>
      </header>

      {!HUB_DEPLOYED && (
        <div className="banner warn" role="alert">
          <strong>Kontrak belum di-deploy.</strong> AgentDropHub belum memiliki alamat
          di BNB Chain. Isi <code>HUB_ADDRESS</code> di{' '}
          <code>src/config.ts</code> setelah deploy, lalu build ulang. Daftar drop,
          klaim, dan buat drop dinonaktifkan sampai saat itu.
        </div>
      )}

      {account && !isBsc && (
        <div className="banner warn" role="alert">
          <strong>Jaringan salah.</strong> Wallet Anda terhubung ke jaringan lain.
          AgentDrop berjalan di BSC Mainnet (Chain ID 56).{' '}
          <button type="button" className="btn small" onClick={pindahKeBsc}>
            Pindah ke BSC Mainnet
          </button>
        </div>
      )}

      {error && (
        <div className="banner error" role="alert">
          {error}{' '}
          <button type="button" className="btn small ghost" onClick={() => setError(null)}>
            Tutup
          </button>
        </div>
      )}

      <main>
        <section>
          <div className="section-head">
            <h2>Daftar Drop</h2>
            <button
              type="button"
              className="btn secondary small"
              onClick={() => void muatDrops()}
              disabled={!HUB_DEPLOYED || loadingDrops}
            >
              {loadingDrops ? 'Memuat…' : 'Muat Ulang'}
            </button>
          </div>

          {!HUB_DEPLOYED ? (
            <p className="empty">
              Belum ada kontrak — isi <code>HUB_ADDRESS</code> di{' '}
              <code>src/config.ts</code> setelah deploy.
            </p>
          ) : loadingDrops && drops.length === 0 ? (
            <p className="empty">Memuat daftar drop…</p>
          ) : drops.length === 0 ? (
            <p className="empty">
              Belum ada drop. Jadilah yang pertama membuat drop di bawah.
            </p>
          ) : (
            <div className="grid">
              {drops.map((d) => {
                const status = statusDrop(d)
                const sisa = d.maxClaims - d.claims
                return (
                  <article
                    key={d.id}
                    className={`card ${selectedId === d.id ? 'selected' : ''}`}
                    onClick={() => setSelectedId(d.id)}
                  >
                    <div className="card-top">
                      <h3>{d.name || `Drop #${d.id}`}</h3>
                      <span className={`status ${status.toLowerCase()}`}>{status}</span>
                    </div>
                    <dl>
                      <div>
                        <dt>Token</dt>
                        <dd title={d.token}>
                          {d.symbol} · {shortAddress(d.token)}
                        </dd>
                      </div>
                      <div>
                        <dt>Per klaim</dt>
                        <dd>
                          {formatUnits(d.amountPerClaim, d.decimals)} {d.symbol}
                        </dd>
                      </div>
                      <div>
                        <dt>Klaim</dt>
                        <dd>
                          {d.claims.toString()} / {d.maxClaims.toString()} terpakai
                          {' · '}sisa {sisa.toString()}
                        </dd>
                      </div>
                      <div>
                        <dt>Kedaluwarsa</dt>
                        <dd>{formatTanggal(d.expiresAt)}</dd>
                      </div>
                    </dl>
                    <span className="card-link">
                      {selectedId === d.id ? 'Detail di bawah ↓' : 'Lihat detail →'}
                    </span>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {selected && (
          <section className="detail">
            <h2>Detail Drop #{selected.id}</h2>
            <dl className="detail-grid">
              <div>
                <dt>Nama</dt>
                <dd>{selected.name || `Drop #${selected.id}`}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{statusDrop(selected)}</dd>
              </div>
              <div>
                <dt>Token</dt>
                <dd>
                  <a href={bscScanAddressUrl(selected.token)} target="_blank" rel="noreferrer">
                    {selected.token}
                  </a>{' '}
                  ({selected.symbol})
                </dd>
              </div>
              <div>
                <dt>Pembuat</dt>
                <dd>
                  <a href={bscScanAddressUrl(selected.creator)} target="_blank" rel="noreferrer">
                    {shortAddress(selected.creator)}
                  </a>
                </dd>
              </div>
              <div>
                <dt>Jumlah per klaim</dt>
                <dd>
                  {formatUnits(selected.amountPerClaim, selected.decimals)} {selected.symbol}
                </dd>
              </div>
              <div>
                <dt>Klaim terpakai / maks</dt>
                <dd>
                  {selected.claims.toString()} / {selected.maxClaims.toString()}
                </dd>
              </div>
              <div>
                <dt>Kedaluwarsa</dt>
                <dd>{formatTanggal(selected.expiresAt)}</dd>
              </div>
            </dl>

            <h3>Klaim Drop Ini</h3>
            {!account && <p className="hint">Hubungkan wallet dulu untuk klaim.</p>}
            <div className="form-row">
              <label>
                Agent ID (tokenId)
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Contoh: 1"
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                  disabled={!HUB_DEPLOYED}
                />
              </label>
              <button
                type="button"
                className="btn ghost"
                onClick={() => setAgentId(CONTOH_AGENT_ID)}
              >
                Isi contoh
              </button>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn secondary"
                onClick={cekKepemilikan}
                disabled={!HUB_DEPLOYED || checkingOwner || !agentId.trim()}
              >
                {checkingOwner ? 'Memeriksa…' : 'Cek Kepemilikan'}
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={klaim}
                disabled={!canClaim || claimStatus === 'menunggu'}
              >
                {claimStatus === 'menunggu' ? 'Mengirim…' : 'Klaim'}
              </button>
            </div>

            {owner && (
              <div className="result">
                <p>
                  Pemilik Agent ID: <code>{owner}</code>
                </p>
                {account ? (
                  ownerIsWallet ? (
                    <p className="ok">✓ Agent ID ini milik wallet yang terhubung.</p>
                  ) : (
                    <p className="bad">
                      ✗ Agent ID ini bukan milik wallet yang terhubung (
                      {shortAddress(account)}).
                    </p>
                  )
                ) : (
                  <p className="hint">Hubungkan wallet untuk membandingkan pemilik.</p>
                )}
                {hasClaimed !== null && (
                  <p>
                    Status klaim:{' '}
                    {hasClaimed ? (
                      <span className="bad">Sudah pernah klaim drop ini.</span>
                    ) : (
                      <span className="ok">Belum pernah klaim drop ini.</span>
                    )}
                  </p>
                )}
              </div>
            )}

            {claimStatus !== 'idle' && (
              <div className="result">
                <p>
                  Status klaim:{' '}
                  {claimStatus === 'menunggu' && 'Menunggu konfirmasi…'}
                  {claimStatus === 'dikonfirmasi' && '✓ Dikonfirmasi di blockchain.'}
                  {claimStatus === 'gagal' && '✗ Gagal. Lihat pesan error di atas.'}
                </p>
                {claimTx && (
                  <p>
                    Tx hash:{' '}
                    <a href={bscScanTxUrl(claimTx)} target="_blank" rel="noreferrer">
                      {claimTx}
                    </a>{' '}
                    (BscScan)
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        <section>
          <h2>Buat Drop</h2>
          {!HUB_DEPLOYED && (
            <p className="hint">
              Nonaktif — kontrak hub belum di-deploy. Isi{' '}
              <code>HUB_ADDRESS</code> di <code>src/config.ts</code> dulu.
            </p>
          )}
          <div className="form">
            <div>
              <p className="hint">
                Belum punya token? Deploy token demo ADROP baru (1.000.000.000
                ADROP langsung masuk ke wallet Anda), lalu buat drop dari token itu.
              </p>
              <button
                type="button"
                className="btn secondary"
                onClick={deployTokenDemo}
                disabled={!HUB_DEPLOYED || deploying || creating}
              >
                {deploying ? 'Men-deploy…' : 'Deploy token demo'}
              </button>
              {deployStep && <p className="result">{deployStep}</p>}
              {deployTx && (
                <p className="result">
                  Tx deploy:{' '}
                  <a href={bscScanTxUrl(deployTx)} target="_blank" rel="noreferrer">
                    {deployTx}
                  </a>
                </p>
              )}
              {deployedToken && (
                <p className="result ok">
                  ✓ Token demo baru:{' '}
                  <input
                    type="text"
                    readOnly
                    value={deployedToken}
                    onFocus={(e) => e.target.select()}
                    aria-label="Alamat token demo baru"
                  />{' '}
                  <a href={bscScanAddressUrl(deployedToken)} target="_blank" rel="noreferrer">
                    Lihat di BscScan
                  </a>
                </p>
              )}
            </div>
            <label>
              Alamat token (ERC-20)
              <input
                type="text"
                value={tokenAddr}
                onChange={(e) => setTokenAddr(e.target.value)}
                disabled={!HUB_DEPLOYED || creating}
                placeholder="0x…"
              />
            </label>
            <label>
              Jumlah per klaim (dalam token)
              <input
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={!HUB_DEPLOYED || creating}
                placeholder="contoh: 100"
              />
            </label>
            <label>
              Maks klaim
              <input
                type="number"
                min="1"
                step="1"
                value={maxClaims}
                onChange={(e) => setMaxClaims(e.target.value)}
                disabled={!HUB_DEPLOYED || creating}
                placeholder="contoh: 50"
              />
            </label>
            <label>
              Tanggal kedaluwarsa
              <input
                type="datetime-local"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
                disabled={!HUB_DEPLOYED || creating}
              />
            </label>
            <label>
              Nama drop
              <input
                type="text"
                value={dropName}
                onChange={(e) => setDropName(e.target.value)}
                disabled={!HUB_DEPLOYED || creating}
                placeholder="contoh: Airdrop Komunitas #1"
              />
            </label>
            <button
              type="button"
              className="btn primary"
              onClick={buatDrop}
              disabled={!HUB_DEPLOYED || creating || !account || !isBsc}
            >
              {creating ? 'Memproses…' : 'Buat Drop (2 langkah: Approve → Create)'}
            </button>
            {!account && HUB_DEPLOYED && (
              <p className="hint">Hubungkan wallet dulu untuk membuat drop.</p>
            )}
            {createStep && <p className="result">{createStep}</p>}
            {createTx && (
              <p className="result">
                Tx terakhir:{' '}
                <a href={bscScanTxUrl(createTx)} target="_blank" rel="noreferrer">
                  {createTx}
                </a>
              </p>
            )}
            {createdDropId !== null && (
              <p className="result ok">✓ Drop dibuat dengan ID: {createdDropId}</p>
            )}
          </div>
        </section>
      </main>

      <footer>
        <p>
          AgentDrop — dApp hackathon Binance Agent ID · Registry Agent ID:{' '}
          <a href={bscScanAddressUrl(REGISTRY_ADDRESS)} target="_blank" rel="noreferrer">
            {shortAddress(REGISTRY_ADDRESS)}
          </a>{' '}
          · Hub:{' '}
          {HUB_DEPLOYED ? (
            <a href={bscScanAddressUrl(HUB_ADDRESS)} target="_blank" rel="noreferrer">
              {shortAddress(HUB_ADDRESS)}
            </a>
          ) : (
            'belum di-deploy'
          )}
        </p>
      </footer>
    </div>
  )
}
