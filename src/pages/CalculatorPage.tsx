import { useMemo, useState } from 'react'
import { Calculator, ShieldAlert } from 'lucide-react'
import { listAccounts } from '../lib/api'
import { defaultContractSize, defaultPipSize, fmtMoney, fromUsd, pipValuePerLot, safeLot, toUsd } from '../lib/calc'
import { useAsync } from '../lib/useAsync'
import { Field, PageHeader, Select } from '../components/ui'

const PAIRS = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'GBPJPY', 'EURGBP']

export function CalculatorPage() {
  const accounts = useAsync(() => listAccounts(), [])
  const [accountId, setAccountId] = useState<string>('')
  const [balance, setBalance] = useState('1000')
  const [riskPct, setRiskPct] = useState('1')
  const [pair, setPair] = useState('EURUSD')
  const [pipSize, setPipSize] = useState(String(defaultPipSize('EURUSD')))
  const [contract, setContract] = useState(String(defaultContractSize('EURUSD')))
  const [price, setPrice] = useState('')
  const [conversion, setConversion] = useState('')
  const [slPrice, setSlPrice] = useState('')
  const [entryPrice, setEntryPrice] = useState('')
  const [slPips, setSlPips] = useState('20')
  // Mata uang input saldo: 'USC' kalau diisi dari akun cent, supaya angka yang diketik = angka statement.
  const [currency, setCurrency] = useState('USD')

  function applyAccount(id: string) {
    setAccountId(id)
    const a = (accounts.data ?? []).find((x) => x.id === id)
    if (a) {
      setCurrency(a.currency)
      setBalance(String(fromUsd(a.initial_balance, a.currency)))
      setRiskPct(String(a.risk_limit_pct))
      setPipSize(String(a.pip_size))
      setContract(String(a.contract_size))
    } else {
      setCurrency('USD')
    }
  }

  function applyPair(p: string) {
    setPair(p)
    setPipSize(String(defaultPipSize(p)))
    setContract(String(defaultContractSize(p)))
  }

  const pv = useMemo(
    () =>
      pipValuePerLot({
        pair,
        pipSize: Number(pipSize),
        contractSize: Number(contract),
        price: price ? Number(price) : null,
        conversionRate: conversion ? Number(conversion) : null,
      }),
    [pair, pipSize, contract, price, conversion],
  )

  const effectiveSlPips = useMemo(() => {
    if (entryPrice && slPrice && Number(pipSize) > 0) {
      return Math.abs(Number(entryPrice) - Number(slPrice)) / Number(pipSize)
    }
    return Number(slPips)
  }, [entryPrice, slPrice, slPips, pipSize])

  const balanceUsd = toUsd(Number(balance), currency)
  const result = useMemo(
    () =>
      pv == null
        ? null
        : safeLot({ balance: balanceUsd, riskPct: Number(riskPct), slPips: effectiveSlPips, pipValuePerLot: pv }),
    [pv, balanceUsd, riskPct, effectiveSlPips],
  )

  const riskUsd = (balanceUsd * Number(riskPct)) / 100

  return (
    <>
      <PageHeader title="Kalkulator Lot Aman" subtitle="Hitung ukuran lot dari saldo, risiko, jarak SL, dan nilai pip." />

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="card p-5 md:p-6">
          {!(accounts.data ?? []).length && (
            <p className="mb-4 rounded-xl bg-[var(--app-surface-2)] px-3 py-2 text-xs muted">
              Belum ada akun. Isi manual saja, atau buat akun dulu di halaman Akun.
            </p>
          )}
          {(accounts.data ?? []).length > 0 && (
            <div className="mb-4">
              <Field label="Isi dari akun (opsional)" htmlFor="c-acc">
                <Select
                  id="c-acc"
                  value={accountId}
                  onChange={applyAccount}
                  groups={[
                    {
                      label: '',
                      options: [
                        { value: '', label: 'Isi manual' },
                        ...(accounts.data ?? []).map((a) => ({
                          value: a.id,
                          label: `${a.name} · ${fmtMoney(a.initial_balance, a.currency)} · risiko ${a.risk_limit_pct}%`,
                        })),
                      ],
                    },
                  ]}
                />
              </Field>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pair" htmlFor="c-pair">
              <input id="c-pair" className="app-input uppercase" list="c-pairs" value={pair} onChange={(e) => applyPair(e.target.value.toUpperCase())} />
              <datalist id="c-pairs">
                {PAIRS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            <Field label={`Saldo akun (${currency === 'USC' ? 'cent' : 'USD'})`} htmlFor="c-bal">
              <input id="c-bal" className="app-input" type="number" step="0.01" min="0" value={balance} onChange={(e) => setBalance(e.target.value)} />
            </Field>
            <Field label="Risiko per trade (%)" htmlFor="c-risk">
              <input id="c-risk" className="app-input" type="number" step="0.01" min="0.01" value={riskPct} onChange={(e) => setRiskPct(e.target.value)} />
            </Field>
            <Field label="Ukuran pip" htmlFor="c-pip">
              <input id="c-pip" className="app-input" type="number" step="0.00001" value={pipSize} onChange={(e) => setPipSize(e.target.value)} />
            </Field>
            <Field label="Contract size" htmlFor="c-contract">
              <input id="c-contract" className="app-input" type="number" step="0.01" value={contract} onChange={(e) => setContract(e.target.value)} />
            </Field>
            <Field label="Jarak SL (pips)" hint="Dipakai kalau Entry/SL harga kosong." htmlFor="c-slpips">
              <input id="c-slpips" className="app-input" type="number" step="0.1" min="0" value={slPips} onChange={(e) => setSlPips(e.target.value)} />
            </Field>
            <Field label="Entry (opsional)" htmlFor="c-entry">
              <input id="c-entry" className="app-input" type="number" step="0.00001" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} />
            </Field>
            <Field label="SL harga (opsional)" htmlFor="c-slprice">
              <input id="c-slprice" className="app-input" type="number" step="0.00001" value={slPrice} onChange={(e) => setSlPrice(e.target.value)} />
            </Field>
            <Field label="Harga saat ini / konversi" hint="Wajib untuk USDxxx (mis. USDJPY) dan pair silang." htmlFor="c-price">
              <input id="c-price" className="app-input" type="number" step="0.00001" value={price} onChange={(e) => setPrice(e.target.value)} />
            </Field>
            <Field label="Kurs konversi quote→USD" hint="Hanya pair silang (mis. EURGBP)." htmlFor="c-conv">
              <input id="c-conv" className="app-input" type="number" step="0.00001" value={conversion} onChange={(e) => setConversion(e.target.value)} />
            </Field>
          </div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="card overflow-hidden">
            <div className="bg-plum p-5 text-white">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-white/70">
                <Calculator className="size-3.5" aria-hidden /> Lot aman
              </p>
              <p className="dark-num mt-2 text-4xl font-black text-lime">{result ? result.lot.toFixed(2) : '—'}</p>
              <p className="text-xs text-white/70">lot</p>
            </div>
            <dl className="space-y-2 p-5 text-sm">
              <Row label="Risiko maksimal" value={fmtMoney(riskUsd, currency)} />
              <Row label="SL efektif" value={`${effectiveSlPips.toFixed(1)} pips`} />
              <Row label="Nilai pip / lot" value={pv != null ? fmtMoney(pv, currency) : 'butuh harga/kurs'} />
              <Row label="Contract size" value={Number(contract).toLocaleString('id-ID')} />
              <Row label="Pip size" value={String(pipSize)} />
            </dl>
          </div>

          {result?.warning && (
            <p className="flex items-start gap-2 rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {result.warning}
            </p>
          )}
          <p className="text-[11px] faint">
            Rumus: (saldo × risiko%) ÷ (SL pips × nilai pip per lot), dibulatkan ke bawah per 0.01.
          </p>
        </aside>
      </div>
    </>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="muted">{label}</dt>
      <dd className="dark-num font-bold">{value}</dd>
    </div>
  )
}
