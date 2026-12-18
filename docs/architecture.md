# Architecture — EEI Event Control Center

## Product boundary
Internal platform for Elsewedy Electric Indonesia. Not a public multi-tenant SaaS product. Access is through Supabase Auth; public self-registration is intentionally disabled.

## Application surfaces
- Event Manager: create/select events, status, and membership administration.
- Control Room: rundown, cue publishing, offline queue, and operator actions.
- Event Display: fullscreen display with Supabase Realtime state and WebRTC live video.
- Multimedia Center: IndexedDB-first media library with private Supabase Storage sync for supported file sizes.
- Live Broadcast: smartphone camera pairing via QR and WebRTC; professional camera via browser MediaDevices/UVC/HDMI capture card; target 1080p 30 FPS.
- Archive: completed event list and printable reports based on recorded event, rundown, member and media metadata.

## Data isolation
Every operational record belongs to an `event_id`. RLS enforces event-level access through membership and role predicates. Owner/Admin manage membership; Producer/Operator can operate rundown, display and media; Viewer is read-only. No event should read or mutate another event's operational data.

## Auth
- Next.js 16 `proxy.ts` validates the user with `auth.getUser()`.
- SSR uses `@supabase/ssr` cookies.
- Browser clients use the Supabase publishable key (legacy anon key fallback only).
- Invites are sent by a JWT-protected Edge Function. Service-role key remains server-side.
- Password reset uses the PKCE callback and a dedicated password update page.

## Offline-first
- Event workspace metadata and rundown cues are cached locally and marked pending/synced.
- New local records use stable UUIDs; sync checks for existing rows before insert/update to avoid duplicate records.
- Media files are stored in IndexedDB before network upload. Upload retries when connection returns.
- Server rows are acknowledged only after the server confirms the record exists.
- Offline-only media remains local and is visibly marked; it is not silently represented as available on another device.

## Realtime and display
- Supabase Realtime publication includes `eei_event_display_state` and `eei_event_rundown`.
- Control Room writes display payloads to the event display-state row.
- Event Display subscribes to the event-specific row and also uses BroadcastChannel for same-browser low-latency updates.
- Display cue payloads carry media object paths, not raw video bytes.

## Media transport
- Private bucket: `eei-event-media`, scoped by event UUID path prefix and RLS membership/role.
- Current upload limit configured in the bucket: 50 MiB per file.
- Larger/offline files remain local; use a future resumable upload workflow if larger media is required.
- Local IndexedDB playback is restricted to the same browser profile/device/origin.
- Video is not transported through Supabase Realtime.

## Live Broadcast
- Phone pairing uses a short-lived random token, stores only its SHA-256 hash in `eei_camera_sessions`, and expires after 10 minutes.
- Signaling uses short-lived Supabase Realtime broadcast topics with unguessable session tokens.
- WebRTC carries the actual media stream between phone/capture device and display.
- STUN is configured by default. TURN is optional and must be provisioned by the organization through server-only `TURN_URLS`, `TURN_USERNAME`, and `TURN_CREDENTIAL` values. Without TURN, restrictive networks may fail.
- Camera and microphone access require HTTPS and explicit browser permission.
- HDMI capture devices must be recognized by the OS/browser as camera inputs.

## Security
- Never expose Supabase service-role credentials to browser code.
- RLS is enabled on every new public EEI table; helper functions are in a non-exposed `private` schema with restricted execute grants.
- Owner-protection trigger prevents removing the last event owner.
- Storage bucket is private and event-scoped.
- Camera pairing tokens are time-limited and single-session.
- The legacy `public.rls_auto_enable()` event-trigger function now has client EXECUTE privileges revoked while the database trigger remains enabled. The remaining Supabase Auth warning is leaked-password protection being disabled; enable it in Auth password/security settings before production rollout.

## Migration safety
- Christmas 2026 implementation is preserved on `archive/christmas-eei-2026-final`.
- Rebuild is isolated on `rebuild/event-control-center`.
- Production `main` is not switched until build, database, authentication, multi-device, media, WebRTC and browser acceptance tests pass.

## Frozen legacy behavior
Doorprize and Tukar Kado mechanics from Christmas 2026 are not changed or reimplemented until separately audited and explicitly approved.
