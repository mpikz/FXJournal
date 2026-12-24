-- UJI WAJIB #5: User A tidak bisa melihat atau mengubah data milik user B.
-- Jalankan SETELAH 0001_init.sql, di Supabase SQL Editor.
--
-- Seluruh uji berjalan dalam SATU transaksi dan di-rollback di akhir, jadi tidak
-- meninggalkan data apa pun (termasuk user uji).
--
-- Lulus  : muncul "OK: semua uji RLS lulus" (tab Notices) dan satu baris hasil
--          di tab Results.
-- Gagal  : exception dengan pesan "GAGAL: ..." -> ada kebocoran akses.
--
-- Catatan: di Supabase schema auth dimiliki supabase_auth_admin, jadi file ini
-- TIDAK membuat ulang auth.users/auth.uid(). Kalau role yang dipakai tidak boleh
-- menulis ke auth.users, uji tetap jalan: FK ke auth.users dilepas sementara di
-- dalam transaksi dan dikembalikan oleh ROLLBACK.

begin;

-- Jangan menggantung lama kalau project sedang dipakai.
set local lock_timeout = '10s';

-- ===== 1. Siapkan dua user uji =====
do $$
declare
  uid_a constant uuid := '11111111-1111-1111-1111-111111111111';
  uid_b constant uuid := '22222222-2222-2222-2222-222222222222';
  rec record;
begin
  -- Supabase sudah punya semuanya. Blok ini hanya untuk Postgres biasa.
  if to_regclass('auth.users') is null then
    execute 'create schema if not exists auth';
    execute 'create table auth.users (
               id uuid primary key,
               instance_id uuid,
               aud text,
               role text,
               email text,
               encrypted_password text,
               email_confirmed_at timestamptz,
               raw_app_meta_data jsonb default ''{}''::jsonb,
               raw_user_meta_data jsonb default ''{}''::jsonb,
               created_at timestamptz default now(),
               updated_at timestamptz default now()
             )';
  end if;

  if to_regprocedure('auth.uid()') is null then
    execute 'create schema if not exists auth';
    execute 'grant usage on schema auth to public';
    execute 'create function auth.uid() returns uuid language sql stable as '
         || quote_literal('select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid');
  end if;

  -- Insert dua user uji. Trigger handle_new_user dari migrasi ikut membuat
  -- profil, tag pelanggaran default, dan checklist default.
  begin
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at
    ) values
      (uid_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'rls-a@test.local', '', now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
      (uid_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'rls-b@test.local', '', now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
    on conflict (id) do nothing;
  exception when others then
    -- Tidak boleh menulis ke schema auth (mis. kebijakan Supabase). Uji RLS tidak
    -- butuh baris asli di auth.users: cukup lepas FK-nya sementara.
    raise notice 'Info: auth.users tidak bisa ditulis (%). FK ke auth.users dilepas sementara untuk uji.', sqlerrm;
    for rec in
      select c.conname, c.conrelid::regclass as tbl
      from pg_constraint c
      where c.contype = 'f'
        and c.confrelid = 'auth.users'::regclass
    loop
      execute format('alter table %s drop constraint %I', rec.tbl, rec.conname);
    end loop;
  end;
end $$;

-- ===== 2. Uji isolasi antar user =====
do $$
declare
  uid_a constant uuid := '11111111-1111-1111-1111-111111111111';
  uid_b constant uuid := '22222222-2222-2222-2222-222222222222';
  n int;
  acc_a uuid;
  acc_b uuid;
  blocked boolean;
begin
  -- ----- jadi user A -----
  perform set_config('request.jwt.claim.sub', uid_a::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid_a, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);   -- sama dengan SET LOCAL ROLE

  insert into public.trading_accounts (name, initial_balance)
    values ('Akun A', 1000) returning id into acc_a;

  insert into public.trades
    (account_id, pair, direction, lot, opened_at, entry_price,
     gross_profit, contract_size, pip_size, risk_limit_pct)
    values (acc_a, 'EURUSD', 'BUY', 0.1, now(), 1.1, 10, 100000, 0.0001, 1);

  -- ----- pindah ke user B -----
  perform set_config('request.jwt.claim.sub', uid_b::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid_b, 'role', 'authenticated')::text, true);

  select count(*) into n from public.trading_accounts;
  if n <> 0 then raise exception 'GAGAL: user B melihat % akun milik user A', n; end if;

  select count(*) into n from public.trades;
  if n <> 0 then raise exception 'GAGAL: user B melihat % trade milik user A', n; end if;

  -- user B tidak bisa mengubah trade A
  update public.trades set gross_profit = 999 where account_id = acc_a;
  select count(*) into n from public.trades where account_id = acc_a and gross_profit = 999;
  if n <> 0 then raise exception 'GAGAL: user B mengubah trade milik user A'; end if;

  -- user B tidak bisa menghapus akun A
  delete from public.trading_accounts where id = acc_a;
  perform set_config('request.jwt.claim.sub', uid_a::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid_a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.trading_accounts where id = acc_a;
  if n <> 1 then raise exception 'GAGAL: akun A terhapus oleh user B'; end if;

  -- user B bikin akun sendiri lalu coba menyisipkan trade ke akun A
  perform set_config('request.jwt.claim.sub', uid_b::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid_b, 'role', 'authenticated')::text, true);

  insert into public.trading_accounts (name, initial_balance)
    values ('Akun B', 500) returning id into acc_b;

  blocked := false;
  begin
    insert into public.trades
      (account_id, pair, direction, lot, opened_at, entry_price,
       gross_profit, contract_size, pip_size, risk_limit_pct)
      values (acc_a, 'EURUSD', 'BUY', 0.1, now(), 1.1, 10, 100000, 0.0001, 1);
  exception when others then
    blocked := true;
  end;
  if not blocked then raise exception 'GAGAL: user B bisa menyisipkan trade ke akun A'; end if;

  -- akun BLOWN_MC menolak trade baru
  update public.trading_accounts set status = 'BLOWN_MC' where id = acc_b;

  blocked := false;
  begin
    insert into public.trades
      (account_id, pair, direction, lot, opened_at, entry_price,
       gross_profit, contract_size, pip_size, risk_limit_pct)
      values (acc_b, 'XAUUSD', 'BUY', 0.1, now(), 2000, 10, 100, 0.1, 1);
  exception when others then
    blocked := true;
  end;
  if not blocked then raise exception 'GAGAL: trade masuk ke akun BLOWN_MC'; end if;

  -- post-mortem tetap boleh di akun MC
  insert into public.postmortems (account_id, content)
    values (acc_b, 'MC karena overlot');

  raise notice 'OK: semua uji RLS lulus';
end $$;

-- ===== 3. Kembalikan role & bersihkan =====
reset role;
select 'OK: semua uji RLS lulus' as hasil;
rollback;
