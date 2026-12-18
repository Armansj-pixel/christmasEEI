alter table public.eei_event_members
  add column if not exists email text;
