alter table public.brasil_ticket_clicks
  drop constraint brasil_ticket_clicks_source_check,
  add constraint brasil_ticket_clicks_source_check
    check (source in ('home', 'boxoffice', 'tour', 'sympla', 'sympla_workshops'));
