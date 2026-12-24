# FXJournal

Jurnal trading forex dan XAUUSD. Order tetap dieksekusi di MT5; web ini hanya untuk
mencatat dan mengevaluasi.

Stack: React + Vite + TypeScript, Tailwind CSS v4, Recharts, Supabase (PostgreSQL,
Auth, Row Level Security). UI berbahasa Indonesia.

## Fitur

- Auth email + password: daftar, masuk, lupa password, reset password.
- Multi akun trading Demo/Real per user dengan status ACTIVE atau BLOWN_MC.
- Input trade satu layar dengan kalkulasi real-time (pips, net, R-multiple, % dampak,
  peringatan Tanpa SL / over-risk / indikasi revenge trading). Lot bisa diketik manual
  atau dipilih dari tombol lot cepat.
- Dashboard (equity curve, win rate, profit factor, max drawdown, filter akun dan
  rentang Harian/Mingguan/Bulanan/Semua), Jurnal (kalender + grid mingguan per sesi
  Asia/London/New York WIB), Riwayat, Evaluasi (Valid vs Mistake Loss, ranking
  kesalahan, losing streak, checklist patuh, filter akun, post-mortem akun MC),
  Kalkulator Lot Aman, Export CSV/JSON & Import CSV di halaman Data.
- Light/Dark mode, sidebar ikon + tooltip, bottom nav di mobile dengan menu "Lainnya"
  untuk Kalkulator, Akun, Data, tema, dan keluar.
- Semua input tanggal/jam di UI memakai WIB dan disimpan UTC; saldo sebelum trade
  dihitung dari trade yang sudah tutup dan transaksi sebelum waktu trade tersebut.

## Setup Supabase

1. Buat project di https://supabase.com (gratis).
2. Buka SQL Editor dan jalankan isi `supabase/migrations/0001_init.sql`.
   Ini membuat semua tabel, RLS, grant, tag/checklist default, dan trigger profil.
   Lewat CLI (opsional): `supabase link --project-ref <ref>` lalu `supabase db push`.
3. Salin `.env.example` menjadi `.env`, isi:
   - `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` dari Project Settings → API.
   - JANGAN pernah memakai *service role key* di frontend. Frontend hanya butuh anon key;
     semua akses data dibatasi RLS.
4. Auth → URL Configuration: tambahkan URL web kamu (lokal `http://localhost:5173`)
   sebagai Site URL / Redirect URLs supaya email konfirmasi dan reset password bekerja.
5. (Opsional) Auth → Providers → Email: matikan "Confirm email" untuk dev cepat.

### Test RLS (UJI WAJIB: User A tidak bisa melihat/mengubah data User B)

Jalankan `supabase/tests/rls_test.sql` di Supabase SQL Editor (setelah migrasi).
Semua data uji di-rollback di akhir; pesan `OK: semua uji RLS lulus` artinya semua
assertion lulus, exception berarti ada kebocoran akses.

## Menjalankan

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + build produksi ke dist/
npm test         # unit test hitungan + smoke render
```

## Sinkronisasi otomatis akun MT5 (HFM)

Browser tidak bisa login langsung ke MT5 (HFM tidak membuka REST API ke web).
Jembatannya ada di folder `sync/`: skrip Python memakai terminal MT5 yang sudah
login di PC ini (`MetaTrader5` Python package), menarik histori deal, lalu menulis
ke Supabase atas nama user jurnal.

Sekali persiapan:

```bash
python -m pip install MetaTrader5
```

Mode manual (tanpa password di skrip):

```bash
python sync/sync_mt5.py --csv sync/hfm-export.csv
```

Hasilnya CSV dengan header sama seperti Export CSV. Buat akun di halaman Akun
dengan nama sama seperti `account_name` di CSV (default `HFM <login MT5>`), lalu
import lewat halaman Data.

Mode otomatis (langsung ke Supabase):

1. Salin `sync/.env.example` menjadi `sync/.env`, isi `FXJ_EMAIL` dan
   `FXJ_PASSWORD` (akun login web FXJournal ini; tidak dikirim ke mana pun selain
   endpoint auth Supabase proyekmu).
2. Jalankan:

   ```bash
   python sync/sync_mt5.py --dry-run   # cek dulu
   python sync/sync_mt5.py             # tarik MT5 lalu kirim ke Supabase
   ```

   Duplikat dilewati dengan kunci yang sama seperti Import CSV, deposit/withdraw
   ikut tercatat, dan saldo awal akun kosong disetel otomatis agar saldo jurnal
   sama dengan saldo MT5.

Catatan:

- Terminal MT5 harus terpasang dan akun HFM sudah pernah login di sana (bisa juga
  sedang berjalan; skrip memakai `C:\Program Files\MetaTrader 5\terminal64.exe`).
- Akun cent (`USC`): nilai uang MT5 dikonversi ke USD (100 cent = $1).
- Histori lebih panjang: tambah `--days 365`.
- Otomatis harian di Windows: Task Scheduler → `python sync/sync_mt5.py`,
  working directory `C:\FXJournal`.
- Unit test skrip: `npm run test:sync`.

## Deploy

Frontend statis (SPA), misalnya Vercel, Netlify, atau Cloudflare Pages:

- Build command: `npm run build`, output: `dist/`
- Environment: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- Karena memakai React Router, atur rewrite semua path ke `/index.html`:
  - Vercel: `vercel.json` berisi `{"rewrites":[{"source":"/(.*)","destination":"/index.html"}]}`
  - Netlify: `_redirects` berisi `/* /index.html 200`
  - Cloudflare Pages: otomatis untuk SPA, atau `_redirects` yang sama
- Tambahkan URL deploy ke Redirect URLs di Supabase.

## Aturan hitung (implementasi)

Semua ada di `src/lib/calc.ts` dengan unit test di `src/lib/calc.test.ts`:

- Pip size: forex 0.0001, JPY 0.01, XAUUSD 0.1 (bisa diubah per akun).
- Contract size: forex 100000, XAUUSD 100 (bisa diubah per akun).
- Pips = (Exit − Entry) / pip size, dibalik untuk SELL.
- Nilai pip/lot = pip size × contract size (quote), dikonversi ke USD:
  quote USD langsung; USDxxx dibagi harga; pair silang butuh kurs konversi.
- Net = gross + swap − |komisi|. WIN jika > 0, LOSS jika < 0, BE jika = 0.
- R-multiple = Net / risiko awal dari SL; tanpa SL tampil "—".
- Saldo = saldo awal + deposit − withdraw + total Net (deposit/withdraw bukan
  profit maupun drawdown).
- Profit factor = total profit / total rugi absolut; tanpa rugi tampil "—".
- Lot aman = (saldo × risiko%) / (SL pips × nilai pip per lot), dibulatkan ke bawah
  per 0.01, dengan peringatan jika di bawah 0.01.
- Mistake Loss = LOSS bertag pelanggaran; selain itu Valid Loss.
- Semua waktu disimpan UTC; tampilan WIB (Asia 07–15, London 15–22, New York 22–07).

## Struktur

```
src/
  auth/          AuthProvider, AuthLayout
  components/    AppShell, UI kit, ErrorBoundary
  lib/           calc (+test), api (Supabase), accounting (+test), datetime (+test),
                 transfer (CSV, +test), types
  pages/         auth/*, Dashboard, Jurnal, Trade Form, Riwayat, Evaluasi,
                 Kalkulator, Akun, Data
supabase/
  migrations/0001_init.sql   skema + RLS + aturan bisnis di database
  tests/rls_test.sql         uji isolasi antar user
```
