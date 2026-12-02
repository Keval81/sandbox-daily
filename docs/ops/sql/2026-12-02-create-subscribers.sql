-- Newsletter launch list. Applied to Supabase project sandbox-daily (cjwgiigdoxsgwfrunivw).
create table public.subscribers (
  email text primary key
    check (email = lower(email) and char_length(email) between 6 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source text not null default 'home' check (source in ('home','news','tech','sport','features')),
  created_at timestamptz not null default now()
);

alter table public.subscribers enable row level security;

-- Insert only, like the signal tables: no select policy, so the publishable
-- key can add an address but can never read the list back.
create policy "anon can subscribe" on public.subscribers
  for insert to anon with check (true);

grant insert on public.subscribers to anon;
