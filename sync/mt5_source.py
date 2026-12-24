"""Baca histori akun MT5 (HFM) dan ubah jadi payload jurnal FXJournal.

Semua hasil sudah dalam satuan internal jurnal (USD) dan siap dikirim ke Supabase.
Modul ini murni logika (tanpa import MetaTrader5) supaya bisa diuji unit.
"""
from __future__ import annotations

import datetime as dt
import re
from typing import Any

CENT_FACTOR = 100
DEAL_TYPE_BUY = 0
DEAL_TYPE_SELL = 1
DEAL_TYPE_BALANCE = 2
DEAL_ENTRY_IN = 0

COMMENT_LEVEL_RE = re.compile(r"\[(sl|tp)\s+([0-9]+(?:\.[0-9]+)?)\]", re.IGNORECASE)


def normalize_pair(symbol: str) -> str:
    """'XAUUSDc' -> 'XAUUSD' (HFM menambah akhiran huruf kecil untuk akun cent)."""
    s = (symbol or "").strip()
    s = re.sub(r"[a-z]+$", "", s)
    return s.upper()


def pair_pip_size(pair: str) -> float:
    p = (pair or "").upper()
    if p.startswith("XAU") or p.startswith("XAG"):
        return 0.1
    if p.endswith("JPY"):
        return 0.01
    return 0.0001


def pair_contract_size(pair: str, currency: str | None = "USD") -> float:
    p = (pair or "").upper()
    base = 100.0 if (p.startswith("XAU") or p.startswith("XAG")) else 100000.0
    # Akun cent (USC): 1 lot di MT5 = 1/100 lot standar (contract 1000 utk forex, 1 utk XAU).
    if (currency or "").upper() == "USC":
        return base / CENT_FACTOR
    return base


def scale_money(amount: Any, currency: str | None) -> float:
    """Akun cent (USC): 100 cent = 1 USD. Akun USD: apa adanya."""
    v = float(amount or 0)
    if (currency or "").upper() == "USC":
        return v / CENT_FACTOR
    return v


def round2(v: float) -> float:
    return round(float(v) + 0.0, 2)


def iso_utc(ts: int | float) -> str:
    return dt.datetime.fromtimestamp(int(ts), dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def normalize_iso(value: str) -> str:
    """Samakan format waktu dari Postgres/JS ('...Z' atau '+00:00') ke '...000Z'."""
    s = (value or "").strip().replace("Z", "+00:00")
    d = dt.datetime.fromisoformat(s)
    if d.tzinfo is None:
        d = d.replace(tzinfo=dt.timezone.utc)
    d = d.astimezone(dt.timezone.utc)
    return d.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _vwap(deals: list[Any]) -> float:
    vol = sum(float(d.volume) for d in deals)
    if vol <= 0:
        return float(deals[-1].price)
    total = sum(float(d.price) * float(d.volume) for d in deals)
    return total / vol


def _order_levels(orders: list[Any], pid: int) -> tuple[float | None, float | None]:
    sl: float | None = None
    tp: float | None = None
    for o in orders:
        if int(getattr(o, "position_id", 0) or 0) != pid:
            continue
        o_sl = float(getattr(o, "sl", 0) or 0)
        o_tp = float(getattr(o, "tp", 0) or 0)
        if sl is None and o_sl > 0:
            sl = o_sl
        if tp is None and o_tp > 0:
            tp = o_tp
    return sl, tp


def _comment_levels(deals: list[Any]) -> tuple[float | None, float | None]:
    sl: float | None = None
    tp: float | None = None
    for d in deals:
        for kind, val in COMMENT_LEVEL_RE.findall(getattr(d, "comment", "") or ""):
            if kind.lower() == "sl" and sl is None:
                sl = float(val)
            elif kind.lower() == "tp" and tp is None:
                tp = float(val)
    return sl, tp


def build_trades(
    deals: list[Any],
    orders: list[Any],
    currency: str | None = "USD",
    contract_sizes: dict[str, float] | None = None,
) -> list[dict]:
    """Deal MT5 -> daftar trade tertutup (satu posisi = satu trade)."""
    groups: dict[int, list[Any]] = {}
    for d in deals:
        if int(getattr(d, "type", -1)) not in (DEAL_TYPE_BUY, DEAL_TYPE_SELL):
            continue
        pid = int(getattr(d, "position_id", 0) or 0)
        if pid == 0:
            continue
        groups.setdefault(pid, []).append(d)

    result: list[dict] = []
    for pid, ds in sorted(groups.items(), key=lambda kv: min(int(d.time) for d in kv[1])):
        ins = [d for d in ds if int(getattr(d, "entry", -1)) == DEAL_ENTRY_IN]
        outs = [d for d in ds if int(getattr(d, "entry", -1)) != DEAL_ENTRY_IN]
        if not ins or not outs:
            continue  # masih terbuka
        vol_in = sum(float(d.volume) for d in ins)
        vol_out = sum(float(d.volume) for d in outs)
        if vol_out <= 0 or abs(vol_in - vol_out) > 0.005:
            continue  # tertutup sebagian, sisanya masih terbuka

        pair = normalize_pair(ins[0].symbol)
        symbol = str(getattr(ins[0], "symbol", "") or "")
        contract = None
        if contract_sizes:
            contract = contract_sizes.get(symbol) or contract_sizes.get(pair)
        if not contract:
            contract = pair_contract_size(pair, currency)
        direction = "BUY" if int(ins[0].type) == DEAL_TYPE_BUY else "SELL"
        entry = _vwap(ins)
        exit_ = _vwap(outs)
        sl, tp = _order_levels(orders, pid)
        c_sl, c_tp = _comment_levels(ds)
        if sl is None:
            sl = c_sl
        if tp is None:
            tp = c_tp

        gross = scale_money(sum(float(getattr(d, "profit", 0) or 0) for d in ds), currency)
        swap = scale_money(sum(float(getattr(d, "swap", 0) or 0) for d in ds), currency)
        comm = scale_money(
            sum(float(getattr(d, "commission", 0) or 0) + float(getattr(d, "fee", 0) or 0) for d in ds),
            currency,
        )
        comment = (getattr(ins[0], "comment", "") or "").strip()

        result.append(
            {
                "pair": pair,
                "direction": direction,
                "lot": round(vol_in, 2),
                "opened_at": iso_utc(min(int(d.time) for d in ins)),
                "closed_at": iso_utc(max(int(d.time) for d in outs)),
                "entry_price": round(entry, 5),
                "sl_price": sl,
                "tp_price": tp,
                "exit_price": round(exit_, 5),
                "gross_profit": round2(gross),
                "swap": round2(swap),
                "commission": round2(abs(comm)),
                "notes": comment or None,
                "contract_size": contract,
                "pip_size": pair_pip_size(pair),
            }
        )
    return result


def build_cash_flows(deals: list[Any], currency: str | None = "USD") -> list[dict]:
    """Setoran/penarikan (deal balance) -> transaksi DEPOSIT/WITHDRAW."""
    out: list[dict] = []
    for d in deals:
        if int(getattr(d, "type", -1)) != DEAL_TYPE_BALANCE:
            continue
        raw = float(getattr(d, "profit", 0) or 0)
        if abs(raw) < 1e-9:
            continue
        amount = round2(scale_money(abs(raw), currency))
        if amount <= 0:
            continue
        out.append(
            {
                "kind": "DEPOSIT" if raw > 0 else "WITHDRAW",
                "amount": amount,
                "occurred_at": iso_utc(d.time),
                "note": (getattr(d, "comment", "") or "").strip() or None,
            }
        )
    return out


def js_num(value: Any) -> str:
    """Number -> string seperti template literal JS (0.30 -> '0.3', 1.08581 tetap)."""
    f = float(value)
    if f == int(f):
        return str(int(f))
    return repr(f)


def dedupe_key(account_id: str, row: dict) -> str:
    """Sama dengan kunci duplikat Import CSV (transfer.ts)."""
    return "|".join(
        [
            account_id,
            normalize_iso(row["opened_at"]),
            str(row["pair"]).upper(),
            str(row["direction"]).upper(),
            js_num(row["lot"]),
            js_num(row["entry_price"]),
        ]
    )


def cash_key(account_id: str, row: dict) -> str:
    amt = float(row["amount"]) * (-1 if str(row["kind"]).upper() == "WITHDRAW" else 1)
    return "|".join(
        [
            account_id,
            str(row["kind"]).upper(),
            f"{abs(amt):.2f}",
            normalize_iso(row["occurred_at"]),
        ]
    )


CSV_HEADERS = [
    "opened_at",
    "closed_at",
    "pair",
    "direction",
    "lot",
    "entry_price",
    "sl_price",
    "tp_price",
    "exit_price",
    "gross_profit",
    "swap",
    "commission",
    "notes",
    "account_name",
    "tags",
]


def _csv_cell(v: Any) -> str:
    s = "" if v is None else str(v)
    if any(c in s for c in ',"\n'):
        s = '"' + s.replace('"', '""') + '"'
    return s


def trades_to_csv(trades: list[dict], account_name: str) -> str:
    """CSV dengan header yang sama persis dengan Export CSV FXJournal."""
    lines = [",".join(CSV_HEADERS)]
    for t in trades:
        row = [
            t["opened_at"],
            t["closed_at"],
            t["pair"],
            t["direction"],
            t["lot"],
            t["entry_price"],
            t["sl_price"],
            t["tp_price"],
            t["exit_price"],
            t["gross_profit"],
            t["swap"],
            t["commission"],
            t["notes"],
            account_name,
            "",
        ]
        lines.append(",".join(_csv_cell(v) for v in row))
    return "\r\n".join(lines)


def suggest_initial_balance(balance: float, trades: list[dict], flows: list[dict], currency: str | None) -> float:
    """Saldo awal agar saldo jurnal = saldo MT5 walau histori lama tidak lengkap."""
    bal = scale_money(balance, currency)
    nets = sum(t["gross_profit"] + t["swap"] - abs(t["commission"]) for t in trades)
    deposits = sum(f["amount"] for f in flows if f["kind"] == "DEPOSIT")
    withdrawals = sum(f["amount"] for f in flows if f["kind"] == "WITHDRAW")
    initial = bal - nets - deposits + withdrawals
    return round2(max(initial, 0.0))
