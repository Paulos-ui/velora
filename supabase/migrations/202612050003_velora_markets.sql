-- Velora's own markets. The market itself lives on-chain (PREDICT pm-AMM, authority = an admin wallet);
-- this table holds what the chain can't: category, description, picture and how it will be resolved.
create table if not exists public.velora_markets (
  market text primary key,                       -- PREDICT market PDA
  question text not null check (octet_length(question) between 1 and 64),
  category text not null check (category in ('crypto', 'politics', 'sports', 'economy', 'tech', 'culture', 'world')),
  description text not null default '' check (length(description) <= 1200),
  image_url text check (image_url is null or image_url ~ '^https://'),
  resolution_source text not null check (length(resolution_source) between 3 and 300),
  closes_at timestamptz not null,
  authority text not null,                        -- admin wallet that created it and resolves it
  status text not null default 'pending' check (status in ('pending', 'live', 'resolved', 'failed')),
  create_signature text,
  resolved_side text check (resolved_side in ('yes', 'no')),
  resolution_note text check (resolution_note is null or length(resolution_note) <= 600),
  resolve_signature text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists velora_markets_status on public.velora_markets (status, closes_at);

alter table public.velora_markets enable row level security;
-- Server-only (service role). The public reads markets through /api/board.
