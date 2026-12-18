-- Add workspace metadata required by the Event Manager UI.
alter table public.eei_events
  add column if not exists venue text;

create index if not exists eei_events_slug_idx on public.eei_events(slug);

comment on column public.eei_events.venue is 'Physical or virtual event venue.';
