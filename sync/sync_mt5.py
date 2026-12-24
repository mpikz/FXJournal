"""Sinkronisasi histori akun MT5 (HFM) ke jurnal FXJournal (Supabase).

Cara pakai (dari folder FXJournal):
  python sync/sync_mt5.py --dry-run            # lihat apa yang akan masuk, tanpa menulis
  python sync/sync_mt5.py                      # tarik dari MT5 lalu kirim ke Supabase
  python sync/sync_mt5.py --json sync/out.json # simpan hasil tarikan ke file

Kredensial jurnal dibaca dari environment atau sync/.env:
  FXJ_EMAIL=email-login-web
  FXJ_PASSWORD=password-login-web
URL + anon key Supabase diambil dari .env di root proyek (VITE_SUPABASE_*).
Login MT5 memakai terminal yang sedang berjalan (akun yang sudah login di MT5).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mt5_source as src  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_TERMINAL = r"C:\Program Files\MetaTrader 5\terminal64.exe"
DEMO_TRADE_MODES = {0, 1, 3}  # DEMO, CONTEST, DISABLED -> bukan REAL


# ---------- konfigurasi ----------

def read_env_file(path: str) -> dict[str, str]:
    out: dict[str, str] = {}
    if not os.path.exists(path):
        return out
    with open(path, encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def load_config() -> dict[str, str]:
    root_env = read_env_file(os.path.join(ROOT, ".env"))
    sync_env = read_env_file(os.path.join(ROOT, "sync", ".env"))
    cfg = {
        "url": os.environ.get("VITE_SUPABASE_URL") or root_env.get("VITE_SUPABASE_URL", ""),
        "anon": os.environ.get("VITE_SUPABASE_ANON_KEY") or root_env.get("VITE_SUPABASE_ANON_KEY", ""),
        "email": os.environ.get("FXJ_EMAIL") or sync_env.get("FXJ_EMAIL", ""),
        "password": os.environ.get("FXJ_PASSWORD") or sync_env.get("FXJ_PASSWORD", ""),
    }
    return cfg


# ---------- MT5 ----------

def fetch_mt5(terminal: str, days: int) -> tuple[dict, list[dict], list[dict]]:
    import MetaTrader5 as mt5

    if not mt5.initialize(path=terminal):
        raise SystemExit(f"Gagal konek ke terminal MT5 ({terminal}): {mt5.last_error()}")
    try:
        ai = mt5.account_info()
        if ai is None:
            raise SystemExit("Belum ada akun yang login di terminal MT5.")
        to = dt.datetime.now() + dt.timedelta(days=1)
        fr = dt.datetime.now() - dt.timedelta(days=days)
        deals = mt5.history_deals_get(fr, to) or []
        orders = mt5.history_orders_get(fr, to) or []

        contract_sizes: dict[str, float] = {}
        for d in deals:
            sym = getattr(d, "symbol", "") or ""
            if sym and sym not in contract_sizes:
                si = mt5.symbol_info(sym)
                if si is not None:
                    contract_sizes[sym] = float(si.trade_contract_size)

        info = {
            "login": ai.login,
            "server": ai.server,
            "company": ai.company,
            "name": ai.name,
            "currency": ai.currency,
            "balance": ai.balance,
            "equity": ai.equity,
            "leverage": ai.leverage,
            "trade_mode": ai.trade_mode,
            "real": int(ai.trade_mode) not in DEMO_TRADE_MODES,
        }
        trades = src.build_trades(deals, orders, ai.currency, contract_sizes=contract_sizes)
        flows = src.build_cash_flows(deals, ai.currency)
        return info, trades, flows
    finally:
        mt5.shutdown()


# ---------- Supabase REST ----------

class Supabase:
    def __init__(self, url: str, anon: str):
        self.url = url.rstrip("/")
        self.anon = anon
        self.token = ""

    def _req(self, method: str, path: str, body: Any = None, extra: dict[str, str] | None = None) -> Any:
        headers = {
            "apikey": self.anon,
            "Authorization": f"Bearer {self.token or self.anon}",
            "Content-Type": "application/json",
        }
        if extra:
            headers.update(extra)
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(self.url + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                raw = res.read().decode("utf-8")
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")
            raise RuntimeError(f"{method} {path} -> {e.code}: {msg}") from e

    def sign_in(self, email: str, password: str) -> str:
        res = self._req("POST", "/auth/v1/token?grant_type=password", {"email": email, "password": password})
        self.token = res["access_token"]
        return res["user"]["id"]

    def select(self, table: str, query: str = "select=*") -> list[dict]:
        return self._req("GET", f"/rest/v1/{table}?{query}") or []

    def insert(self, table: str, rows: list[dict]) -> list[dict]:
        if not rows:
            return []
        return self._req("POST", f"/rest/v1/{table}", rows, {"Prefer": "return=representation"}) or []

    def update(self, table: str, row_id: str, patch: dict) -> list[dict]:
        return self._req("PATCH", f"/rest/v1/{table}?id=eq.{urllib.parse.quote(row_id)}", patch, {"Prefer": "return=representation"}) or []


# ---------- sinkronisasi ----------

def pick_account(accounts: list[dict], info: dict, args: argparse.Namespace) -> tuple[dict | None, str]:
    if args.account_id:
        for a in accounts:
            if a["id"] == args.account_id:
                return a, args.account_id
        raise SystemExit(f"Akun id {args.account_id} tidak ditemukan di jurnal.")
    name = args.account_name or f"HFM {info['login']}"
    for a in accounts:
        if a["name"] == name:
            return a, name
    return None, name


def run(args: argparse.Namespace) -> int:
    info, trades, flows = fetch_mt5(args.terminal, args.days)
    print(
        f"MT5 {info['login']} @ {info['server']} · {info['currency']} · saldo {info['balance']:.2f} "
        f"· {'REAL' if info['real'] else 'DEMO'}"
    )
    print(f"Tertutup: {len(trades)} trade · arus dana: {len(flows)}")

    if args.json:
        os.makedirs(os.path.dirname(os.path.abspath(args.json)), exist_ok=True)
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump({"account": info, "trades": trades, "cash_flows": flows}, f, indent=2)
        print(f"Disimpan ke {args.json}")

    if args.csv:
        acc_name = args.account_name or f"HFM {info['login']}"
        os.makedirs(os.path.dirname(os.path.abspath(args.csv)), exist_ok=True)
        with open(args.csv, "w", encoding="utf-8", newline="") as f:
            f.write(src.trades_to_csv(trades, acc_name))
        print(f"CSV siap import ({len(trades)} trade, akun '{acc_name}') -> {args.csv}")
        print("Import lewat halaman Data di web (pilih file CSV ini). Saldo awal & deposit diatur manual di halaman Akun.")
        return 0

    if args.dry_run:
        initial = src.suggest_initial_balance(info["balance"], trades, flows, info["currency"])
        print(f"Saldo awal hasil rekonsiliasi: {initial:.2f} USD")
        for t in trades[:5]:
            print("  ", t["opened_at"][:16], t["pair"], t["direction"], t["lot"], t["gross_profit"], t["notes"])
        if len(trades) > 5:
            print(f"   ... +{len(trades) - 5} lagi")
        for fl in flows:
            print("  ", fl["kind"], fl["amount"], fl["occurred_at"][:16], fl["note"])
        return 0

    cfg = load_config()
    if not cfg["url"] or not cfg["anon"]:
        raise SystemExit("VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY tidak ditemukan di .env")
    creds = args.email or cfg["email"]
    password = args.password or cfg["password"]
    if not creds or not password:
        raise SystemExit("Isi FXJ_EMAIL dan FXJ_PASSWORD di sync/.env (atau --email/--password).")

    sb = Supabase(cfg["url"], cfg["anon"])
    user_id = sb.sign_in(creds, password)
    print(f"Login jurnal OK (user {user_id[:8]}…)")

    accounts = sb.select("trading_accounts", "select=*&order=created_at.asc")
    acc, acc_name = pick_account(accounts, info, args)
    if acc is None:
        initial = src.suggest_initial_balance(info["balance"], trades, flows, info["currency"])
        created = sb.insert(
            "trading_accounts",
            [
                {
                    "name": acc_name,
                    "kind": "REAL" if info["real"] else "DEMO",
                    "status": "ACTIVE",
                    "currency": info["currency"],
                    "broker": info["company"],
                    "initial_balance": initial,
                    "risk_limit_pct": 1,
                    "contract_size": 100000 if info["currency"] != "USC" else 1000,
                    "pip_size": 0.0001,
                }
            ],
        )
        acc = created[0]
        print(f"Akun jurnal dibuat: {acc_name} · saldo awal {initial:.2f} USD")
    else:
        print(f"Akun jurnal: {acc_name} ({acc['id'][:8]}…)")
        if acc.get("currency") != info["currency"]:
            print(f"  ! Mata uang akun jurnal {acc.get('currency')} beda dengan MT5 {info['currency']}")

    # Trade: dedupe dengan kunci yang sama seperti Import CSV.
    existing_trades = sb.select(
        "trades", f"select=id,opened_at,pair,direction,lot,entry_price&account_id=eq.{acc['id']}"
    )
    have = {
        src.dedupe_key(acc["id"], t): t
        for t in existing_trades
    }
    new_trades = []
    for t in trades:
        k = src.dedupe_key(acc["id"], t)
        if k in have:
            continue
        new_trades.append(
            {
                "account_id": acc["id"],
                "pair": t["pair"],
                "direction": t["direction"],
                "lot": t["lot"],
                "opened_at": t["opened_at"],
                "closed_at": t["closed_at"],
                "entry_price": t["entry_price"],
                "sl_price": t["sl_price"],
                "tp_price": t["tp_price"],
                "exit_price": t["exit_price"],
                "gross_profit": t["gross_profit"],
                "swap": t["swap"],
                "commission": t["commission"],
                "notes": t["notes"],
                "contract_size": t["contract_size"],
                "pip_size": t["pip_size"],
                "risk_limit_pct": acc.get("risk_limit_pct") or 1,
            }
        )

    # Transaksi deposit/withdraw.
    existing_tx = sb.select(
        "transactions", f"select=id,kind,amount,occurred_at&account_id=eq.{acc['id']}"
    )
    have_tx = {src.cash_key(acc["id"], t): t for t in existing_tx}
    new_tx = []
    for fl in flows:
        k = src.cash_key(acc["id"], fl)
        if k in have_tx:
            continue
        new_tx.append(
            {
                "account_id": acc["id"],
                "kind": fl["kind"],
                "amount": fl["amount"],
                "occurred_at": fl["occurred_at"],
                "note": fl["note"],
            }
        )

    # Akun yang masih kosong: set saldo awal agar saldo jurnal = saldo MT5.
    if not existing_trades and not existing_tx and not args.no_initial:
        initial = src.suggest_initial_balance(info["balance"], trades, flows, info["currency"])
        if abs(float(acc.get("initial_balance") or 0) - initial) > 0.005:
            sb.update("trading_accounts", acc["id"], {"initial_balance": initial})
            print(f"Saldo awal disetel: {initial:.2f} USD")

    if new_tx:
        sb.insert("transactions", new_tx)
    if new_trades:
        # insert per batch kecil biar aman
        for i in range(0, len(new_trades), 50):
            sb.insert("trades", new_trades[i : i + 50])

    print(f"Selesai: +{len(new_trades)} trade, +{len(new_tx)} transaksi (duplikat dilewati).")
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description="Sinkron histori MT5 HFM ke FXJournal")
    p.add_argument("--dry-run", action="store_true", help="baca MT5 dan tampilkan ringkasan tanpa menulis ke Supabase")
    p.add_argument("--days", type=int, default=180, help="rentang histori yang ditarik (hari)")
    p.add_argument("--terminal", default=DEFAULT_TERMINAL, help="path terminal64.exe")
    p.add_argument("--account-id", help="id akun jurnal tujuan")
    p.add_argument("--account-name", help="nama akun jurnal (default: 'HFM <login>')")
    p.add_argument("--email", help="email login jurnal")
    p.add_argument("--password", help="password login jurnal")
    p.add_argument("--json", help="simpan hasil tarikan ke file JSON")
    p.add_argument("--csv", help="tulis CSV kompatibel Import FXJournal lalu berhenti (mode manual, tanpa Supabase)")
    p.add_argument("--no-initial", action="store_true", help="jangan setel saldo awal akun kosong")
    return run(p.parse_args())


if __name__ == "__main__":
    raise SystemExit(main())
