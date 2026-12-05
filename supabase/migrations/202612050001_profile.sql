-- Velora handles: lowercase, 3–20 chars, unique. Claimed once from the setup checklist.
alter table public.accounts add column if not exists username text;
alter table public.accounts add constraint accounts_username_format check (username is null or username ~ '^[a-z0-9_]{3,20}$');
create unique index if not exists accounts_username_unique on public.accounts (username) where username is not null;
