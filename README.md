# EEI Event Control Center

Platform internal Elsewedy Electric Indonesia untuk merencanakan, menjalankan, menampilkan, dan mengarsipkan berbagai event melalui satu workspace.

## Modul

- **Event Manager** — membuat event, memilih workspace, mengatur status, dan mengelola anggota/role.
- **Control Room** — rundown, stage cue, status agenda, dan pengiriman cue.
- **Event Display** — layar fullscreen untuk proyektor/monitor; menerima perubahan dari Supabase Realtime.
- **Multimedia Center** — library audio/video, penyimpanan IndexedDB offline, upload ke Supabase Storage privat, preview dan playback.
- **Live Broadcast** — pairing kamera HP dengan QR + WebRTC; input kamera profesional/HDMI capture card melalui browser; target capture 1920×1080 30 FPS.
- **Event Archive** — arsip event selesai dan laporan siap cetak/Simpan PDF.

## Development

Persyaratan: Node.js 20.9+.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Buka http://localhost:3000.

## Environment

Wajib:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Kompatibilitas lama:
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (opsional fallback)

Untuk TURN relay (server-only; jangan gunakan prefix `NEXT_PUBLIC_`):
- `TURN_URLS` — satu atau lebih URL TURN, dipisahkan koma.
- `TURN_USERNAME`
- `TURN_CREDENTIAL`

TURN credentials sebaiknya berupa kredensial sementara dari provider TURN. Jika belum diisi, WebRTC memakai STUN saja; koneksi dapat gagal pada jaringan seluler/firewall tertentu.

Jangan pernah memasukkan Supabase service-role key ke browser atau repository. Edge Function menggunakan service-role key dari environment Supabase.

## Supabase yang sudah disiapkan

Project ref: `unidbezguipmnyqyefct`.

Migration yang diterapkan:
- `eei_event_control_center_core` — event, anggota, rundown, display state, media metadata, RLS.
- `eei_event_workspace_fields` — lokasi/venue event.
- `eei_event_media_storage` — private bucket `eei-event-media` dan event-scoped storage policies.
- `eei_event_camera_sessions` — pairing kamera sementara.
- `eei_event_member_email` — email anggota.
- `harden_legacy_rls_event_trigger` — mencabut EXECUTE untuk client pada event-trigger RLS lama tanpa mematikan trigger database.

Edge Function:
- `invite-event-member` — mengundang anggota dan memberikan role event; JWT wajib, hanya Owner/Admin.

Akun internal dibuat/diundang melalui Supabase Auth. UI pendaftaran publik tidak disediakan; nonaktifkan public sign-ups pada Supabase Auth untuk produksi. Tambahkan URL produksi dan preview Vercel pada Auth URL Configuration, serta gunakan SMTP perusahaan agar email undangan/reset password terkirim andal. Aktifkan leaked-password protection pada pengaturan keamanan password. Setelah menambahkan akun, pengguna masuk melalui halaman `/login`.

## Media & WebRTC

- File media disimpan ke IndexedDB terlebih dahulu. Saat online, aplikasi mencoba mengunggah file hingga 50 MB ke bucket privat.
- File yang lebih besar atau gagal upload tetap lokal dan hanya bisa diputar di browser/perangkat asal.
- Supabase Realtime menyebarkan rundown dan display state.
- Video live dikirim melalui WebRTC, bukan melalui Supabase. Supabase Realtime hanya menjadi jalur signaling.
- Kamera HP harus membuka `/live/phone` dengan akun anggota event yang sama.
- Kamera HDMI yang dikenali browser sebagai UVC input dapat dipilih pada Live Broadcast.
- Go Live dapat memakai stream HP atau stream lokal/capture card.

## Vercel deployment

- Framework Preset: Next.js.
- Build Command: default `next build`.
- Output Directory: kosongkan override khusus (jangan set `public` atau `out`).
- Tambahkan environment variables Supabase di Production, Preview, dan Development sesuai kebutuhan.
- Jangan cutover ke `main` sebelum preview diuji lintas perangkat.

## Testing

```bash
npm run lint
npm test
npm run build
```

GitHub Actions menjalankan type-check, unit tests, dependency audit, dan production build pada branch rebuild.

## Branch & deployment safety

- Production `main` tetap berisi aplikasi Christmas EEI lama.
- Aplikasi lama disimpan di `archive/christmas-eei-2026-final`.
- Platform baru berada di `rebuild/event-control-center`.
- Jangan merge/cutover ke `main` sampai preview Vercel, login, database, multi-device realtime, multimedia, kamera, dan browser acceptance test diverifikasi.

## Prinsip keselamatan

- Semua data operasional diisolasi per event dengan RLS.
- Operasi penting ditulis lokal terlebih dahulu dan disinkronkan saat online.
- Service-role key tidak pernah diekspos ke browser.
- Kamera/mikrofon hanya aktif setelah izin browser.
- QR pairing bersifat sementara dan terikat pada event.
- Mekanisme Doorprize/Tukar Kado lama tetap dibekukan dan tidak disentuh.
