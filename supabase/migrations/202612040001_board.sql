-- Velora "Board" rebuild. Identity is Privy (DID strings), so these tables are keyed by text user ids
-- and are written only by the server with the service role. RLS is on with no anon/authenticated
-- policies, which denies all direct client access.
begin;

create table public.accounts (
  privy_id text primary key check (privy_id ~ '^did:privy:[A-Za-z0-9]+$'),
  wallet text check (wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  login_method text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- Same real-world event across venues, confirmed by a human before odds are shown side by side.
create table public.event_links (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 200),
  members jsonb not null check (jsonb_typeof(members) = 'array'),   -- [{venue, eventId, marketId}]
  confirmed_by text not null,
  created_at timestamptz not null default now()
);

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  privy_id text not null references public.accounts(privy_id) on delete cascade,
  desk text not null check (desk in ('predict','perps','floors')),
  venue text not null check (venue in ('dflow','predict','jupiter-perps')),
  market text not null,
  side text not null,
  amount_raw text not null check (amount_raw ~ '^\d{1,30}$'),
  signature text unique check (signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,90}$'),
  status text not null check (status in ('built','submitted','confirmed','failed','expired')),
  idempotency_key text not null unique,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trades_user_created on public.trades (privy_id, created_at desc);

create table public.floors (
  id uuid primary key default gen_random_uuid(),
  privy_id text not null references public.accounts(privy_id) on delete cascade,
  asset text not null,
  floor_usd numeric(20,6) not null check (floor_usd > 0),
  expires_at timestamptz not null,
  predict_market text not null,
  premium_raw text not null check (premium_raw ~ '^\d{1,30}$'),
  fair_price numeric(8,6) not null check (fair_price between 0 and 1),
  volatility numeric(10,6) not null,
  trade_id uuid references public.trades(id),
  created_at timestamptz not null default now()
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  predict_market text not null unique,
  asset text not null,
  window_start timestamptz not null,
  window_end timestamptz not null,
  settle_price_usd numeric(20,8) not null,
  evidence_sha256 text not null check (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  memo_signature text check (memo_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,90}$'),
  resolve_signature text check (resolve_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,90}$'),
  outcome text check (outcome in ('yes','no')),
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  privy_id text,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_user_created on public.audit_log (privy_id, created_at desc);

alter table public.accounts enable row level security;
alter table public.event_links enable row level security;
alter table public.trades enable row level security;
alter table public.floors enable row level security;
alter table public.receipts enable row level security;
alter table public.audit_log enable row level security;

-- Settlement receipts are public evidence: anyone may read them.
create policy receipts_public_read on public.receipts for select to anon, authenticated using (true);

commit;
