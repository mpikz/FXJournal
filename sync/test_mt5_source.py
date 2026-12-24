"""Unit test normalisasi MT5 -> jurnal (tanpa terminal MT5)."""
import os
import sys
import unittest
from types import SimpleNamespace as NS

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mt5_source as src  # noqa: E402


def deal(**kw):
    base = dict(
        ticket=1,
        order=1,
        time=1796805299,
        type=0,
        entry=0,
        magic=0,
        position_id=100,
        reason=0,
        volume=0.05,
        price=1.08581,
        commission=0.0,
        swap=0.0,
        profit=0.0,
        fee=0.0,
        symbol="EURUSDc",
        comment="",
    )
    base.update(kw)
    return NS(**base)


def order(**kw):
    base = dict(ticket=1, position_id=100, sl=0.0, tp=0.0)
    base.update(kw)
    return NS(**base)


class NormalizeTest(unittest.TestCase):
    def test_pair_strip_suffix(self):
        self.assertEqual(src.normalize_pair("XAUUSDc"), "XAUUSD")
        self.assertEqual(src.normalize_pair("EURUSDc"), "EURUSD")
        self.assertEqual(src.normalize_pair("XAUUSD247c"), "XAUUSD247")
        self.assertEqual(src.normalize_pair("EURUSD"), "EURUSD")

    def test_pip_contract_defaults(self):
        self.assertEqual(src.pair_pip_size("XAUUSD"), 0.1)
        self.assertEqual(src.pair_pip_size("USDJPY"), 0.01)
        self.assertEqual(src.pair_pip_size("EURUSD"), 0.0001)
        self.assertEqual(src.pair_contract_size("XAUUSD"), 100.0)
        self.assertEqual(src.pair_contract_size("EURUSD"), 100000.0)

    def test_cent_scaling(self):
        self.assertAlmostEqual(src.scale_money(891.59, "USC"), 8.9159)
        self.assertAlmostEqual(src.scale_money(891.59, "USD"), 891.59)

    def test_build_trades_buy_with_sl_from_comment(self):
        deals = [
            deal(position_id=10, entry=0, type=0, time=1796805299, price=1.08581, volume=0.05, comment="AGY_AUTO"),
            deal(position_id=10, entry=1, type=1, time=1796818530, price=1.08719, volume=0.05, profit=-6.9, comment="[sl 1.08720]"),
        ]
        rows = src.build_trades(deals, [], "USC")
        self.assertEqual(len(rows), 1)
        r = rows[0]
        self.assertEqual(r["pair"], "EURUSD")
        self.assertEqual(r["direction"], "BUY")
        self.assertEqual(r["lot"], 0.05)
        self.assertAlmostEqual(r["gross_profit"], -0.07)
        self.assertAlmostEqual(r["entry_price"], 1.08581)
        self.assertAlmostEqual(r["exit_price"], 1.08719)
        self.assertAlmostEqual(r["sl_price"], 1.08720)
        self.assertIsNone(r["tp_price"])
        self.assertEqual(r["notes"], "AGY_AUTO")
        self.assertEqual(r["opened_at"], "2026-12-09T08:34:59.000Z")
        self.assertEqual(r["closed_at"], "2026-12-09T12:15:30.000Z")

    def test_build_trades_sell_tp_from_orders_preferred(self):
        deals = [
            deal(position_id=20, entry=0, type=1, time=1797832436, price=3655.47, volume=0.1, symbol="XAUUSDc"),
            deal(position_id=20, entry=1, type=0, time=1797838016, price=3661.73, volume=0.1, profit=62.6, symbol="XAUUSDc", comment="[tp 3670.37]"),
        ]
        orders = [order(position_id=20, sl=0.0, tp=3670.37)]
        r = src.build_trades(deals, orders, "USC")[0]
        self.assertEqual(r["pair"], "XAUUSD")
        self.assertEqual(r["direction"], "SELL")
        self.assertAlmostEqual(r["gross_profit"], 0.63)
        self.assertAlmostEqual(r["tp_price"], 3670.37)
        # Akun cent: kontrak MT5 XAUUSDc = 1.0 (1/100 standar), jadi uang dalam USD tetap cocok.
        self.assertEqual(r["contract_size"], 1.0)
        self.assertEqual(r["pip_size"], 0.1)

    def test_contract_size_override_from_symbol_info(self):
        deals = [
            deal(position_id=21, entry=0, type=0, price=1.10, volume=0.05),
            deal(position_id=21, entry=1, type=1, time=1796818530, price=1.11, volume=0.05, profit=5.0),
        ]
        rows = src.build_trades(deals, [], "USC", contract_sizes={"EURUSDc": 1000.0})
        self.assertEqual(rows[0]["contract_size"], 1000.0)
        rows_usd = src.build_trades(deals, [], "USD", contract_sizes={"EURUSDc": 100000.0})
        self.assertEqual(rows_usd[0]["contract_size"], 100000.0)

    def test_partial_close_skipped_until_fully_closed(self):
        partial = [
            deal(position_id=30, entry=0, type=0, price=1.10, volume=0.10),
            deal(position_id=30, entry=1, type=1, time=1796805300, price=1.11, volume=0.04, profit=4.0),
        ]
        self.assertEqual(src.build_trades(partial, [], "USD"), [])
        closed = partial + [
            deal(position_id=30, entry=1, type=1, time=1796818530, price=1.12, volume=0.06, profit=12.0),
        ]
        rows = src.build_trades(closed, [], "USD")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["lot"], 0.1)
        self.assertAlmostEqual(rows[0]["entry_price"], 1.10)
        self.assertAlmostEqual(rows[0]["exit_price"], 1.116)
        self.assertAlmostEqual(rows[0]["gross_profit"], 16.0)
        self.assertEqual(rows[0]["closed_at"], "2026-12-09T12:15:30.000Z")

    def test_open_position_skipped(self):
        deals = [deal(position_id=40, entry=0, type=0, price=1.10, volume=0.10)]
        self.assertEqual(src.build_trades(deals, [], "USD"), [])

    def test_cash_flows_and_balance_deals(self):
        deals = [
            deal(type=2, entry=0, position_id=0, symbol="", profit=48.0, comment="Int. Trans. (Add Funds)"),
            deal(type=2, entry=0, position_id=0, symbol="", profit=-20.0, comment="withdraw"),
            deal(type=2, entry=0, position_id=0, symbol="", profit=0.0, comment=""),
            deal(position_id=50, entry=0, type=0, price=1.1, volume=0.1, profit=5.0),
        ]
        flows = src.build_cash_flows(deals, "USC")
        self.assertEqual(len(flows), 2)
        self.assertEqual(flows[0]["kind"], "DEPOSIT")
        self.assertAlmostEqual(flows[0]["amount"], 0.48)
        self.assertEqual(flows[1]["kind"], "WITHDRAW")
        self.assertAlmostEqual(flows[1]["amount"], 0.2)

    def test_dedupe_key_matches_js_iso_and_numeric_formats(self):
        row = {
            "opened_at": "2026-12-09T08:34:59+00:00",
            "pair": "eurusd",
            "direction": "BUY",
            "lot": 0.05,
            "entry_price": 1.08581,
        }
        k = src.dedupe_key("acc-1", row)
        self.assertEqual(k, "acc-1|2026-12-09T08:34:59.000Z|EURUSD|BUY|0.05|1.08581")

    def test_cash_key_directionless_amount_sign(self):
        a = src.cash_key("acc", {"kind": "DEPOSIT", "amount": 0.48, "occurred_at": "2026-11-30T19:41:56+00:00"})
        b = src.cash_key("acc", {"kind": "WITHDRAW", "amount": 0.48, "occurred_at": "2026-11-30T19:41:56.000Z"})
        self.assertNotEqual(a, b)

    def test_trades_to_csv_matches_journal_headers(self):
        row = {
            "opened_at": "2026-12-09T08:34:59.000Z",
            "closed_at": "2026-12-09T12:15:30.000Z",
            "pair": "EURUSD",
            "direction": "SELL",
            "lot": 0.05,
            "entry_price": 1.08581,
            "sl_price": 1.0872,
            "tp_price": None,
            "exit_price": 1.08719,
            "gross_profit": -0.07,
            "swap": 0.0,
            "commission": 0.0,
            "notes": "AGY_AUTO",
        }
        text = src.trades_to_csv([row], "HFM 223138909")
        lines = text.split("\r\n")
        self.assertEqual(lines[0], ",".join(src.CSV_HEADERS))
        self.assertEqual(
            lines[0],
            "opened_at,closed_at,pair,direction,lot,entry_price,sl_price,tp_price,exit_price,gross_profit,swap,commission,notes,account_name,tags",
        )
        self.assertEqual(
            lines[1],
            "2026-12-09T08:34:59.000Z,2026-12-09T12:15:30.000Z,EURUSD,SELL,0.05,1.08581,1.0872,,1.08719,-0.07,0.0,0.0,AGY_AUTO,HFM 223138909,",
        )

    def test_suggest_initial_balance_reconciles(self):
        trades = [{"gross_profit": 3.0, "swap": 0.0, "commission": 0.0}]
        flows = [{"kind": "DEPOSIT", "amount": 5.91}, {"kind": "WITHDRAW", "amount": 0.0}]
        # saldo MT5 (cent) 891.59 -> 8.9159 USD; 3.0 + 5.91 = 8.91 -> sisa pembulatan ~0
        self.assertAlmostEqual(src.suggest_initial_balance(891.59, trades, flows, "USC"), 0.01, places=2)


if __name__ == "__main__":
    unittest.main()
