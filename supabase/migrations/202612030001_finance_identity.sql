begin;
create table public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    created_at timestamptz not null default now()
);
create table public.wallets (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    cluster text not null check (cluster in ('mainnet-beta','devnet')),
    address text not null check (address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
    created_at timestamptz not null default now(),
    unique (user_id,cluster,address),
    unique (cluster,address)
);
create table public.commitments (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    title text not null check (char_length(title) between 1 and 120),
    category text not null check (category in ('housing','education','household','business','subscription','savings','emergency','other')),
    amount_minor bigint not null check (amount_minor > 0 and amount_minor <= 100000000000000),
    currency text not null check (currency ~ '^[A-Z]{3}$'),
    first_due date not null,
    repeat text not null default 'once' check (repeat in ('once','monthly')),
    active boolean not null default true,
    created_at timestamptz not null default now(),
    unique(user_id,id)
);
create table public.commitment_payments (
    user_id uuid not null,
    commitment_id uuid not null,
    due_date date not null,
    recorded_at timestamptz not null default now(),
    primary key (commitment_id,due_date),
    foreign key(user_id,commitment_id) references public.commitments(user_id,id) on delete cascade
);
create table public.user_preferences (
    user_id uuid primary key references auth.users(id) on delete cascade,
    currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
    theme text not null default 'system' check (theme in ('system','light','dark')),
    reserve_minor bigint not null default 0 check (reserve_minor >= 0 and reserve_minor <= 100000000000000),
    created_at timestamptz not null default now()
);
create index wallets_user_cluster on public.wallets (user_id,cluster);
create index commitments_user_due on public.commitments (user_id,first_due);
alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.commitments enable row level security;
alter table public.commitment_payments enable row level security;
alter table public.user_preferences enable row level security;

revoke all on public.profiles, public.wallets, public.commitments, public.commitment_payments, public.user_preferences from anon, authenticated;
grant select on public.profiles, public.wallets to authenticated;
grant select, insert, update, delete on public.commitments, public.commitment_payments, public.user_preferences to authenticated;
grant select, insert, update on public.wallets to service_role;

create policy profiles_owner on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy wallets_owner on public.wallets for select to authenticated using ((select auth.uid()) = user_id);
create policy commitments_owner on public.commitments for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy commitment_payments_owner on public.commitment_payments for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy preferences_owner on public.user_preferences for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
commit;
