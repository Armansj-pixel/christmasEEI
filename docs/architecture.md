# Architecture — EEI Event Control Center

## Product boundary
Internal platform for Elsewedy Electric Indonesia. Not a public multi-tenant SaaS product.

## Application surfaces
- Event Manager: create, configure, activate, close, and archive events.
- Control Room: operator dashboard for rundown cues, media, stage and broadcast.
- Event Display: independent fullscreen output for extended desktop/projector.
- Multimedia Center: local media, online embeds, playlists and live performance cues.
- Live Broadcast: smartphone cameras over WebRTC and professional cameras through HDMI capture devices (browser MediaDevices input), target 1080p Full HD.
- Reports & Archive: event summaries, activity records and attachments.

## Data isolation
Every operational record belongs to an `event_id`. The database must enforce event-level access through RLS and role membership. No event should read or mutate another event's operational data.

## Offline-first
Critical operator actions are written to IndexedDB before attempting network sync. Queue records have stable IDs, idempotency keys and explicit states: pending, syncing, synced, failed. A queue item is removed only after a server response confirms the persisted record. Conflict handling must preserve newer local changes.

## Media transport
Local PC media is stored in browser IndexedDB and consumed by the Event Display on the same browser profile/origin. Smartphone video is transported over WebRTC; Supabase is not used as a video transport. HDMI capture devices are selected as browser media inputs on the production PC. TURN is required as a connectivity fallback for networks where peer-to-peer paths fail.

## Security
- Never expose Supabase service-role credentials to browser code.
- Use authenticated sessions and RLS for data access.
- Camera/microphone access requires HTTPS and explicit browser permission.
- Pairing tokens must be short-lived, scoped to one event/session, and single-use where practical.

## Migration safety
The Christmas 2026 implementation is preserved on `archive/christmas-eei-2026-final`. The rebuild is isolated on `rebuild/event-control-center`; production `main` is not switched until build, data migration, browser tests, and event-display tests pass.

## Frozen legacy behavior
Doorprize and Tukar Kado mechanics from the Christmas 2026 app are not changed or reimplemented until separately audited and explicitly approved.
