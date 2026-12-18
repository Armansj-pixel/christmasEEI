# Elsewedy Electric Indonesia Event Control Center

Platform internal untuk mengelola berbagai acara EEI dari satu aplikasi.

## Arah arsitektur
- **Event Manager**: membuat dan mengelola event, konfigurasi, template, dan arsip.
- **Control Room**: rundown, status panggung, multimedia, kamera, dan operator controls.
- **Event Display**: tampilan layar utama/proyektor pada monitor extended.
- **Multimedia Center**: video, audio, presentasi, dan live performance.
- **Live Broadcast**: smartphone camera via WebRTC dan kamera profesional via HDMI capture card, target 1080p Full HD.

## Development
Persyaratan: Node.js 20.9+.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Buka http://localhost:3000.

## Environment
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Jangan pernah memasukkan service-role key ke browser atau repository.

## Status migrasi
Christmas EEI 2026 disimpan pada branch `archive/christmas-eei-2026-final`. Implementasi platform baru dikerjakan pada branch `rebuild/event-control-center`. Branch production `main` belum diganti.

## Prinsip
- Multi-event dengan isolasi data.
- Offline-first untuk operasi penting dan antrean sinkronisasi.
- Media lokal tidak wajib diunggah ke Supabase.
- WebRTC untuk jalur video; Supabase hanya untuk metadata/signaling bila diperlukan.
- Mekanisme undian lama tidak dipindahkan atau diubah sebelum audit dan persetujuan khusus.
