-- FXJournal · Skema database, RLS, dan aturan bisnis di level database
-- Jalankan di Supabase SQL Editor, atau `supabase db push` dengan folder ini.
-- Semua waktu disimpan sebagai timestamptz (UTC). Tampilan WIB diurus frontend.

create extension if not exists pgcrypto;

-- ============ ENUM ============
do $$ begin
  create type public.account_kind as enum ('DEMO', 'REAL');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.account_status as enum ('ACTIVE', 'BLOWN_MC');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.trade_direction as enum ('BUY', 'SELL');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.tx_kind as enum ('DEPOSIT', 'WITHDRAW');
exception when duplicate_object then null; end $$;

-- ============ PROFILES ============
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  timezone text not null default 'Asia/Jakarta',
  theme text not null default 'light' check (theme in ('light', 'dark', 'system')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ AKUN TRADING ============
create table if not exists public.trading_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  kind public.account_kind not null default 'DEMO',
  status public.account_status not null default 'ACTIVE',
  currency text not null default 'USD',
  initial_balance numeric(14, 2) not null default 0 check (initial_balance >= 0),
  risk_limit_pct numeric(5, 2) not null default 1 check (risk_limit_pct > 0 and risk_limit_pct <= 100),
  contract_size numeric(14, 2) not null default 100000 check (contract_size > 0),
  pip_size numeric(10, 5) not null default 0.0001 check (pip_size > 0),
  broker text,
  revenge_window_min int not null default 60 check (revenge_window_min > 0),
  revenge_lot_multiplier numeric(4, 2) not null default 1.5 check (revenge_lot_multiplier >= 1),
  blown_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

-- ============ TRADES ============
-- Data mentah disimpan apa adanya. net_profit = gross + swap - |komisi| (generated).
-- Snapshot pengaturan akun saat trade dibuat ada di contract_size, pip_size, risk_limit_pct.
create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  pair text not null check (pair ~ '^[A-Za-z0-9._-]{3,12}$'),
  direction public.trade_direction not null,
  lot numeric(10, 2) not null check (lot > 0),
  opened_at timestamptz not null,
  closed_at timestamptz,
  entry_price numeric(18, 5) not null,
  sl_price numeric(18, 5),
  tp_price numeric(18, 5),
  exit_price numeric(18, 5),
  gross_profit numeric(14, 2) not null default 0,
  swap numeric(14, 2) not null default 0,
  commission numeric(14, 2) not null default 0,
  net_profit numeric(14, 2) generated always as (gross_profit + swap - abs(commission)) stored,
  notes text,
  contract_size numeric(14, 2) not null,
  pip_size numeric(10, 5) not null,
  risk_limit_pct numeric(5, 2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closed_at is null or closed_at >= opened_at)
);

-- ============ TRANSAKSI (DEPOSIT / WITHDRAW) ============
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  kind public.tx_kind not null,
  amount numeric(14, 2) not null check (amount > 0),
  occurred_at timestamptz not null default now(),
  note text,
  created_at timestamptz not null default now()
);

-- ============ TAG PELANGGARAN ============
create table if not exists public.violation_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  severity smallint not null default 1 check (severity between 1 and 3),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists public.trade_tags (
  trade_id uuid not null references public.trades (id) on delete cascade,
  tag_id uuid not null references public.violation_tags (id) on delete cascade,
  primary key (trade_id, tag_id)
);

-- ============ CHECKLIST SEBELUM ENTRY ============
create table if not exists public.checklist_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid references public.trading_accounts (id) on delete cascade,
  label text not null,
  position int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.trade_checklist (
  trade_id uuid not null references public.trades (id) on delete cascade,
  rule_id uuid not null references public.checklist_rules (id) on delete cascade,
  checked boolean not null default true,
  primary key (trade_id, rule_id)
);

-- ============ POST-MORTEM ============
create table if not exists public.postmortems (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  trade_id uuid references public.trades (id) on delete set null,
  title text,
  content text not null,
  lessons text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ INDEX ============
create index if not exists trades_user_closed_idx on public.trades (user_id, closed_at desc);
create index if not exists trades_account_idx on public.trades (account_id, opened_at desc);
create index if not exists tx_account_idx on public.transactions (account_id, occurred_at desc);
create index if not exists accounts_user_idx on public.trading_accounts (user_id);
create index if not exists postmortems_account_idx on public.postmortems (account_id, created_at desc);
create index if not exists checklist_rules_user_idx on public.checklist_rules (user_id);

-- ============ UPDATED_AT ============
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
drop trigger if exists accounts_touch on public.trading_accounts;
create trigger accounts_touch before update on public.trading_accounts
  for each row execute function public.touch_updated_at();
drop trigger if exists trades_touch on public.trades;
create trigger trades_touch before update on public.trades
  for each row execute function public.touch_updated_at();
drop trigger if exists postmortems_touch on public.postmortems;
create trigger postmortems_touch before update on public.postmortems
  for each row execute function public.touch_updated_at();

-- ============ ATURAN BISNIS DI DATABASE ============

-- 1. Akun BLOWN_MC menolak trade baru/ubah trade (insert & update). Post-mortem tetap boleh.
create or replace function public.block_trades_on_blown_account()
returns trigger language plpgsql as $$
declare st public.account_status;
begin
  select status into st from public.trading_accounts where id = new.account_id;
  if st = 'BLOWN_MC' then
    raise exception 'Akun BLOWN_MC: trade tidak bisa ditambah atau diubah. Isi post-mortem saja.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trades_block_blown on public.trades;
create trigger trades_block_blown before insert or update on public.trades
  for each row execute function public.block_trades_on_blown_account();

-- 2. Account_id pada trade/transaksi/postmortem harus milik user yang sama.
create or replace function public.assert_account_owner()
returns trigger language plpgsql as $$
begin
  if not exists (
    select 1 from public.trading_accounts a
    where a.id = new.account_id and a.user_id = new.user_id
  ) then
    raise exception 'Akun bukan milik user ini' using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trades_account_owner on public.trades;
create trigger trades_account_owner before insert or update on public.trades
  for each row execute function public.assert_account_owner();
drop trigger if exists tx_account_owner on public.transactions;
create trigger tx_account_owner before insert or update on public.transactions
  for each row execute function public.assert_account_owner();
drop trigger if exists pm_account_owner on public.postmortems;
create trigger pm_account_owner before insert or update on public.postmortems
  for each row execute function public.assert_account_owner();

-- 3. trade_tags / trade_checklist hanya boleh menempel ke trade milik user.
create or replace function public.assert_trade_owner()
returns trigger language plpgsql as $$
begin
  if not exists (
    select 1 from public.trades t where t.id = new.trade_id and t.user_id = auth.uid()
  ) then
    raise exception 'Trade bukan milik user ini' using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trade_tags_owner on public.trade_tags;
create trigger trade_tags_owner before insert or update on public.trade_tags
  for each row execute function public.assert_trade_owner();
drop trigger if exists trade_checklist_owner on public.trade_checklist;
create trigger trade_checklist_owner before insert or update on public.trade_checklist
  for each row execute function public.assert_trade_owner();

-- ============ RLS ============
alter table public.profiles enable row level security;
alter table public.trading_accounts enable row level security;
alter table public.trades enable row level security;
alter table public.transactions enable row level security;
alter table public.violation_tags enable row level security;
alter table public.trade_tags enable row level security;
alter table public.checklist_rules enable row level security;
alter table public.trade_checklist enable row level security;
alter table public.postmortems enable row level security;

-- profiles: id = auth.uid()
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select using (id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- Tabel dengan kolom user_id langsung.
drop policy if exists accounts_own on public.trading_accounts;
create policy accounts_own on public.trading_accounts for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists trades_own on public.trades;
create policy trades_own on public.trades for all
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.trading_accounts a where a.id = account_id and a.user_id = auth.uid())
  );

drop policy if exists tx_own on public.transactions;
create policy tx_own on public.transactions for all
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.trading_accounts a where a.id = account_id and a.user_id = auth.uid())
  );

drop policy if exists tags_own on public.violation_tags;
create policy tags_own on public.violation_tags for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists rules_own on public.checklist_rules;
create policy rules_own on public.checklist_rules for all
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (account_id is null or exists (
      select 1 from public.trading_accounts a where a.id = account_id and a.user_id = auth.uid()
    ))
  );

drop policy if exists pm_own on public.postmortems;
create policy pm_own on public.postmortems for all
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.trading_accounts a where a.id = account_id and a.user_id = auth.uid())
    and (trade_id is null or exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()))
  );

-- Tabel relasi: akses lewat kepemilikan trade.
drop policy if exists trade_tags_own on public.trade_tags;
create policy trade_tags_own on public.trade_tags for all
  using (exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()));

drop policy if exists trade_checklist_own on public.trade_checklist;
create policy trade_checklist_own on public.trade_checklist for all
  using (exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()));

-- ============ GRANTS (Supabase default sudah ada; eksplisitkan untuk aman) ============
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- ============ BOOTSTRAP USER BARU ============
-- Profil + tag pelanggaran default + checklist default dibuat otomatis setelah daftar.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;

  insert into public.violation_tags (user_id, name, is_default, severity) values
    (new.id, 'Tanpa SL', true, 3),
    (new.id, 'Risiko melebihi batas', true, 3),
    (new.id, 'Revenge trading', true, 3),
    (new.id, 'Overlot', true, 2),
    (new.id, 'Entry tanpa plan', true, 2),
    (new.id, 'Geser SL', true, 2)
  on conflict do nothing;

  insert into public.checklist_rules (user_id, label, position) values
    (new.id, 'Trend H1/H4 sudah dikonfirmasi', 0),
    (new.id, 'Entry di area support/resistance', 1),
    (new.id, 'Risk per posisi sesuai batas akun', 2),
    (new.id, 'Tidak sedang revenge trading', 3),
    (new.id, 'Berita high-impact sudah dicek', 4)
  on conflict do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
