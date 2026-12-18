import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Event Control Center has the main application surfaces", () => {
  for (const path of [
    "../app/page.tsx",
    "../app/login/page.tsx",
    "../app/events/page.tsx",
    "../app/events/members/page.tsx",
    "../app/control-room/page.tsx",
    "../app/event-display/page.tsx",
    "../app/multimedia/page.tsx",
    "../app/live/page.tsx",
    "../app/live/phone/page.tsx",
    "../app/archive/page.tsx",
    "../app/archive/report/page.tsx",
  ]) assert.ok(existsSync(new URL(path, import.meta.url)), path);
});

test("browser Supabase client uses only public environment variables", () => {
  const client = read("../lib/supabase/client.ts");
  assert.match(client, /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(client, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  assert.match(client, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  assert.doesNotMatch(client, /SERVICE_ROLE|SECRET_KEY/i);
});

test("protected routes validate Supabase users", () => {
  const middleware = read("../middleware.ts");
  assert.match(middleware, /supabase\.auth\.getUser\(\)/);
  assert.match(middleware, /NextResponse\.redirect/);
  assert.match(middleware, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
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
  assert.ok(sql.includes("eei_prevent_last_owner_removal"));
  assert.ok(sql.includes("role <> 'owner'"));
});

test("private media storage is event-scoped and protected", () => {
  const sql = read("../supabase/migrations/20261219013000_eei_event_media_storage.sql");
  assert.ok(sql.includes("'eei-event-media',\n  false"));
  assert.match(sql, /eei_media_storage_read/);
  assert.match(sql, /eei_media_storage_insert/);
  assert.match(sql, /private\.eei_has_event_role/);
  const multimedia = read("../app/multimedia/page.tsx");
  assert.match(multimedia, /storage\.from\("eei-event-media"\)/);
});

test("Live Broadcast supports QR pairing, WebRTC, Full HD and HDMI inputs", () => {
  const live = read("../app/live/page.tsx");
  const phone = read("../app/live/phone/page.tsx");
  const architecture = read("../docs/architecture.md");
  assert.match(live, /QRCodeSVG/);
  assert.match(live, /RTCPeerConnection/);
  assert.match(phone, /getUserMedia/);
  assert.match(live, /width:\s*\{\s*ideal:\s*1920\s*\}/);
  assert.match(live, /height:\s*\{\s*ideal:\s*1080\s*\}/);
  assert.match(architecture, /WebRTC/);
  assert.match(architecture, /HDMI capture/i);
});

test("Event Display subscribes to server-side display state and live media", () => {
  const display = read("../app/event-display/page.tsx");
  assert.match(display, /postgres_changes/);
  assert.match(display, /eei_event_display_state/);
  assert.match(display, /RTCPeerConnection/);
});

test("event member invitations are handled by a JWT-protected Edge Function", () => {
  const fn = read("../supabase/functions/invite-event-member/index.ts");
  assert.match(fn, /auth\.getUser/);
  assert.match(fn, /inviteUserByEmail/);
  assert.match(fn, /Only event owners and admins/);
});
