-- EEI Event Control Center — initial schema
-- Apply only after reviewing the target Supabase project and confirming its backup.

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.eei_events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  event_type text not null default 'general',
  description text,
  status text not null default 'draft'
    check (status in ('draft','active','completed','archived')),
  event_date date,
  timezone text not null default 'Asia/Jakarta',
  theme jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.eei_event_members (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.eei_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'operator'
    check (role in ('owner','admin','producer','operator','viewer')),
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create table if not exists public.eei_event_rundown (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.eei_events(id) on delete cascade,
  position integer not null default 0,
  title text not null,
  description text,
  starts_at timestamptz,
  duration_minutes integer check (duration_minutes is null or duration_minutes >= 0),
  status text not null default 'pending'
    check (status in ('pending','live','completed','skipped')),
  cue_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.eei_event_display_state (
  event_id uuid primary key references public.eei_events(id) on delete cascade,
  scene text not null default 'welcome',
  payload jsonb not null default '{}'::jsonb,
  revision bigint not null default 1,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.eei_event_media_items (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.eei_events(id) on delete cascade,
  title text not null,
  media_type text not null check (media_type in ('video','audio','image','presentation','embed')),
  source_type text not null check (source_type in ('local_indexeddb','https_url','youtube','vimeo')),
  source_url text,
  sort_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists eei_events_status_date_idx on public.eei_events(status, event_date desc);
create index if not exists eei_event_members_user_idx on public.eei_event_members(user_id, event_id);
create index if not exists eei_event_rundown_event_position_idx on public.eei_event_rundown(event_id, position);
create index if not exists eei_event_media_event_sort_idx on public.eei_event_media_items(event_id, sort_order);

create or replace function private.eei_is_event_member(target_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.eei_event_members m
    where m.event_id = target_event_id and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.eei_has_event_role(target_event_id uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.eei_event_members m
    where m.event_id = target_event_id
      and m.user_id = (select auth.uid())
      and m.role = any(allowed_roles)
  );
$$;

create or replace function public.eei_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists eei_events_set_updated_at on public.eei_events;
create trigger eei_events_set_updated_at before update on public.eei_events
for each row execute function public.eei_set_updated_at();

drop trigger if exists eei_event_rundown_set_updated_at on public.eei_event_rundown;
create trigger eei_event_rundown_set_updated_at before update on public.eei_event_rundown
for each row execute function public.eei_set_updated_at();

drop trigger if exists eei_event_display_state_set_updated_at on public.eei_event_display_state;
create trigger eei_event_display_state_set_updated_at before update on public.eei_event_display_state
for each row execute function public.eei_set_updated_at();

create or replace function private.eei_add_event_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
begin
  if new.created_by is null then
    raise exception 'Event creator is required';
  end if;
  -- Authenticated clients may only create events for themselves. Trusted
  -- service-role workflows may create an event on behalf of a known user.
  if actor_id is not null and new.created_by <> actor_id then
    raise exception 'Event creator must match the authenticated user';
  end if;
  insert into public.eei_event_members(event_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict (event_id, user_id) do nothing;
  insert into public.eei_event_display_state(event_id)
  values (new.id)
  on conflict (event_id) do nothing;
  return new;
end;
$$;

drop trigger if exists eei_events_add_owner on public.eei_events;
create trigger eei_events_add_owner after insert on public.eei_events
for each row execute function private.eei_add_event_owner();

alter table public.eei_events enable row level security;
alter table public.eei_event_members enable row level security;
alter table public.eei_event_rundown enable row level security;
alter table public.eei_event_display_state enable row level security;
alter table public.eei_event_media_items enable row level security;

drop policy if exists "eei_events_select_member" on public.eei_events;
create policy "eei_events_select_member" on public.eei_events
for select to authenticated using (private.eei_is_event_member(id));

drop policy if exists "eei_events_insert_creator" on public.eei_events;
create policy "eei_events_insert_creator" on public.eei_events
for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "eei_events_update_admin" on public.eei_events;
create policy "eei_events_update_admin" on public.eei_events
for update to authenticated
using (private.eei_has_event_role(id, array['owner','admin']))
with check (private.eei_has_event_role(id, array['owner','admin']));

drop policy if exists "eei_members_select_event" on public.eei_event_members;
create policy "eei_members_select_event" on public.eei_event_members
for select to authenticated
using (user_id = auth.uid() or private.eei_has_event_role(event_id, array['owner','admin']));

drop policy if exists "eei_members_manage_admin" on public.eei_event_members;
drop policy if exists "eei_members_manage_owner" on public.eei_event_members;
drop policy if exists "eei_members_insert_admin" on public.eei_event_members;
drop policy if exists "eei_members_delete_admin" on public.eei_event_members;

-- Owners retain full membership control. Admins may add/remove non-owners,
-- but cannot promote themselves or others to owner or demote an owner.
create policy "eei_members_manage_owner" on public.eei_event_members
for all to authenticated
using (private.eei_has_event_role(event_id, array['owner']))
with check (private.eei_has_event_role(event_id, array['owner']));

create policy "eei_members_insert_admin" on public.eei_event_members
for insert to authenticated
with check (
  role <> 'owner'
  and private.eei_has_event_role(event_id, array['owner','admin'])
);

create policy "eei_members_delete_admin" on public.eei_event_members
for delete to authenticated
using (
  role <> 'owner'
  and private.eei_has_event_role(event_id, array['owner','admin'])
);

drop policy if exists "eei_rundown_member_read" on public.eei_event_rundown;
create policy "eei_rundown_member_read" on public.eei_event_rundown
for select to authenticated using (private.eei_is_event_member(event_id));

drop policy if exists "eei_rundown_operator_write" on public.eei_event_rundown;
create policy "eei_rundown_operator_write" on public.eei_event_rundown
for all to authenticated
using (private.eei_has_event_role(event_id, array['owner','admin','producer','operator']))
with check (private.eei_has_event_role(event_id, array['owner','admin','producer','operator']));

drop policy if exists "eei_display_member_read" on public.eei_event_display_state;
create policy "eei_display_member_read" on public.eei_event_display_state
for select to authenticated using (private.eei_is_event_member(event_id));

drop policy if exists "eei_display_operator_write" on public.eei_event_display_state;
create policy "eei_display_operator_write" on public.eei_event_display_state
for all to authenticated
using (private.eei_has_event_role(event_id, array['owner','admin','producer','operator']))
with check (private.eei_has_event_role(event_id, array['owner','admin','producer','operator']));

drop policy if exists "eei_media_member_read" on public.eei_event_media_items;
create policy "eei_media_member_read" on public.eei_event_media_items
for select to authenticated using (private.eei_is_event_member(event_id));

drop policy if exists "eei_media_operator_write" on public.eei_event_media_items;
create policy "eei_media_operator_write" on public.eei_event_media_items
for all to authenticated
using (private.eei_has_event_role(event_id, array['owner','admin','producer','operator']))
with check (private.eei_has_event_role(event_id, array['owner','admin','producer','operator']));

create or replace function private.eei_prevent_last_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'owner' and not exists (
      select 1 from public.eei_event_members m
      where m.event_id = old.event_id and m.role = 'owner' and m.user_id <> old.user_id
    ) then
      raise exception 'An event must retain at least one owner';
    end if;
    return old;
  end if;

  if old.role = 'owner' and new.role <> 'owner' and not exists (
    select 1 from public.eei_event_members m
    where m.event_id = old.event_id and m.role = 'owner' and m.user_id <> old.user_id
  ) then
    raise exception 'An event must retain at least one owner';
  end if;
  return new;
end;
$$;

drop trigger if exists eei_event_members_protect_owner on public.eei_event_members;
create trigger eei_event_members_protect_owner
before update of role or delete on public.eei_event_members
for each row execute function private.eei_prevent_last_owner_removal();

revoke all on function private.eei_is_event_member(uuid) from public, anon;
revoke all on function private.eei_has_event_role(uuid, text[]) from public, anon;
revoke all on function private.eei_add_event_owner() from public, anon, authenticated;
revoke all on function private.eei_prevent_last_owner_removal() from public, anon, authenticated;
revoke all on function public.eei_set_updated_at() from public, anon, authenticated;
grant execute on function private.eei_is_event_member(uuid) to authenticated;
grant execute on function private.eei_has_event_role(uuid, text[]) to authenticated;

-- Explicit Data API grants: new public tables are not automatically exposed on all projects.
revoke all on table public.eei_events, public.eei_event_members,
  public.eei_event_rundown, public.eei_event_display_state,
  public.eei_event_media_items from anon, authenticated;
grant select, insert, update on public.eei_events to authenticated;
grant select, insert, update, delete on public.eei_event_members to authenticated;
grant select, insert, update, delete on public.eei_event_rundown to authenticated;
grant select, update on public.eei_event_display_state to authenticated;
grant select, insert, update, delete on public.eei_event_media_items to authenticated;

grant all on table public.eei_events, public.eei_event_members, public.eei_event_rundown, public.eei_event_display_state, public.eei_event_media_items to service_role;

-- Enable Postgres Changes for the shared display state and operator rundown.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'eei_event_display_state'
  ) then
    alter publication supabase_realtime add table public.eei_event_display_state;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'eei_event_rundown'
  ) then
    alter publication supabase_realtime add table public.eei_event_rundown;
  end if;
end;
$$;
