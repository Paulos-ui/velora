-- Newsletter sign-ups from the landing footer. Written only by the server (service role).
create table if not exists public.subscribers (
  email text primary key check (email = lower(email) and length(email) <= 254),
  source text not null default 'footer',
  created_at timestamptz not null default now()
);

alter table public.subscribers enable row level security;
-- No policies: anonymous and signed-in clients can neither read nor write this table.
