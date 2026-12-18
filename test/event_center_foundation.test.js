import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Event Control Center has the main application surfaces", () => {
  for (const path of [
    "../app/page.tsx",
    "../app/events/page.tsx",
    "../app/control-room/page.tsx",
    "../app/event-display/page.tsx",
    "../app/multimedia/page.tsx",
    "../app/live/page.tsx",
    "../app/archive/page.tsx",
  ]) assert.ok(existsSync(new URL(path, import.meta.url)), path);
});

test("browser Supabase client uses only public environment variables", () => {
  const client = read("../lib/supabase/client.ts");
  assert.match(client, /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(client, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  assert.doesNotMatch(client, /SERVICE_ROLE|SECRET_KEY/i);
});

test("event schema enables RLS and isolates records by event membership", () => {
  const sql = read("../supabase/migrations/20261218232100_event_center_core.sql");
  for (const table of [
    "eei_events",
    "eei_event_members",
    "eei_event_rundown",
    "eei_event_display_state",
    "eei_event_media_items",
  ]) assert.match(sql, new RegExp("alter table public\\." + table + " enable row level security", "i"));
  assert.ok(sql.includes("private.eei_is_event_member"));
  assert.ok(sql.includes("private.eei_has_event_role"));
  assert.ok(/grant select, insert, update on public\.eei_events to authenticated/i.test(sql));
  assert.match(sql, /eei_prevent_last_owner_removal/);
  assert.match(sql, /role <> 'owner'/);
});

test("Live Broadcast requests Full HD capture constraints", () => {
  const live = read("../app/live/page.tsx");
  const architecture = read("../docs/architecture.md");
  assert.match(live, /width:\s*\{\s*ideal:\s*1920\s*\}/);
  assert.match(live, /height:\s*\{\s*ideal:\s*1080\s*\}/);
  assert.match(architecture, /WebRTC/);
  assert.match(architecture, /HDMI capture/i);
});
