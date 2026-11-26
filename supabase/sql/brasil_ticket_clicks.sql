create table public.brasil_ticket_clicks (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('home', 'boxoffice', 'tour', 'sympla')),
  clicked_at timestamptz not null default now()
);

alter table public.brasil_ticket_clicks enable row level security;

revoke all on public.brasil_ticket_clicks from public, anon, authenticated;
grant insert (source) on public.brasil_ticket_clicks to anon, authenticated;

create policy "Record Rio ticket clicks during the campaign"
  on public.brasil_ticket_clicks
  for insert
  to anon, authenticated
  with check (now() < timestamptz '2026-12-05 00:00:00-03');
