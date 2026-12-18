create table if not exists public.eei_camera_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.eei_events(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  token_hash text not null,
  status text not null default 'pending' check (status in ('pending','connected','expired','revoked')),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  connected_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists eei_camera_sessions_event_expiry_idx
  on public.eei_camera_sessions(event_id, expires_at desc);

alter table public.eei_camera_sessions enable row level security;

drop policy if exists "eei_camera_sessions_read_member" on public.eei_camera_sessions;
create policy "eei_camera_sessions_read_member" on public.eei_camera_sessions
for select to authenticated
using (private.eei_is_event_member(event_id));

drop policy if exists "eei_camera_sessions_create_operator" on public.eei_camera_sessions;
create policy "eei_camera_sessions_create_operator" on public.eei_camera_sessions
for insert to authenticated
with check (
  created_by = auth.uid()
  and private.eei_has_event_role(event_id, array['owner','admin','producer','operator'])
);

drop policy if exists "eei_camera_sessions_update_operator" on public.eei_camera_sessions;
create policy "eei_camera_sessions_update_operator" on public.eei_camera_sessions
for update to authenticated
using (private.eei_has_event_role(event_id, array['owner','admin','producer','operator']))
with check (private.eei_has_event_role(event_id, array['owner','admin','producer','operator']));

grant select, insert, update on public.eei_camera_sessions to authenticated;
grant all on public.eei_camera_sessions to service_role;
