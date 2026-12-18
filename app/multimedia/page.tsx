"use client";

import { useEffect, useState } from "react";
import { deleteEventMedia, listEventMedia, saveEventMedia, type EventMediaRecord } from "@/lib/media-store";

type MediaItem = Omit<EventMediaRecord, "blob">;
type EventInfo = { id: string; name: string };

const ACTIVE_KEY = "eei_event_center_active_event_v1";
const EVENTS_KEY = "eei_event_center_events_v1";
const DISPLAY_KEY = "eei_event_center_display_state_v1";

export default function MultimediaPage() {
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [preview, setPreview] = useState<MediaItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function refresh(eventId: string) {
    const media = await listEventMedia(eventId);
    setItems(media);
  }

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const activeId = localStorage.getItem(ACTIVE_KEY) || "";
        const events = JSON.parse(localStorage.getItem(EVENTS_KEY) || "[]") as EventInfo[];
        const active = events.find((item) => item.id === activeId) || null;
        if (!mounted) return;
        setEvent(active);
        if (active) await refresh(active.id);
      } catch (error) {
        if (mounted) setMessage(error instanceof Error ? error.message : "Gagal memuat media.");
      } finally { if (mounted) setLoading(false); }
    }
    void load();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!preview) { setPreviewUrl(""); return; }
    let url = "";
    import("@/lib/media-store").then(({ getEventMedia }) => getEventMedia(preview.id)).then((record) => {
      if (record) { url = URL.createObjectURL(record.blob); setPreviewUrl(url); }
    }).catch((error) => setMessage(error instanceof Error ? error.message : "Gagal memuat preview."));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [preview]);

  async function addFiles(fileList: FileList | null) {
    if (!event || !fileList?.length) return;
    setBusy(true); setMessage("");
    try {
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith("video/") && !file.type.startsWith("audio/")) {
          setMessage(`File ${file.name} dilewati. Saat ini hanya audio dan video yang didukung.`);
          continue;
        }
        await saveEventMedia({ id: crypto.randomUUID(), eventId: event.id, name: file.name, type: file.type, size: file.size, createdAt: new Date().toISOString(), blob: file });
      }
      await refresh(event.id);
      setMessage("Media tersimpan di perangkat ini. File tidak diunggah ke server.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Penyimpanan gagal. Periksa kapasitas penyimpanan browser.");
    } finally { setBusy(false); }
  }

  async function remove(item: MediaItem) {
    if (!event) return;
    if (!window.confirm(`Hapus ${item.name} dari perangkat ini?`)) return;
    try {
      await deleteEventMedia(item.id);
      if (preview?.id === item.id) setPreview(null);
      await refresh(event.id);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Gagal menghapus media."); }
  }

  function sendToDisplay(item: MediaItem) {
    if (!event) return;
    const payload = { eventId: event.id, eventName: event.name, cueId: item.id, cueTitle: item.name, cueKind: item.type.startsWith("video/") ? "video" : "audio", mediaId: item.id, updatedAt: new Date().toISOString() };
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(payload));
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel("eei-event-display");
      channel.postMessage(payload);
      channel.close();
    }
    window.open("/event-display", "eei-event-display", "popup,width=1280,height=720");
    setMessage("Cue media dikirim ke Event Display.");
  }

  function formatSize(bytes: number) {
    return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return (
    <main className="min-h-screen p-5 md:p-10"><div className="mx-auto max-w-6xl">
      <a href="/" className="text-sm text-cyan-400">← Dashboard</a>
      <header className="mt-8 border-b border-white/10 pb-6"><p className="text-xs font-semibold tracking-[.2em] text-cyan-400">MEDIA OPERATIONS</p><h1 className="mt-3 text-3xl font-semibold">Multimedia Center</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Kelola video pengiring, musik, dan media panggung. File disimpan offline di browser agar tetap tersedia tanpa upload ke server.</p></header>

      {loading ? <p className="mt-8 text-sm text-slate-500">Memuat media...</p> : !event ? <section className="mt-8 rounded-2xl border border-dashed border-white/15 p-10 text-center"><h2 className="text-xl font-semibold">Pilih event terlebih dahulu</h2><p className="mt-2 text-sm text-slate-400">Media akan dikelompokkan berdasarkan workspace event yang sedang dipilih.</p><a href="/events" className="mt-5 inline-flex rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950">Buka Event Manager</a></section> : <>
        <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-cyan-400/20 bg-cyan-400/[.04] p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs uppercase tracking-[.18em] text-cyan-300">Event aktif</p><h2 className="mt-2 text-xl font-semibold">{event.name}</h2><p className="mt-1 text-sm text-slate-400">{items.length} file media tersedia di perangkat ini</p></div><label className={`cursor-pointer rounded-xl bg-cyan-400 px-5 py-3 text-center text-sm font-semibold text-slate-950 hover:bg-cyan-300 ${busy ? "pointer-events-none opacity-50" : ""}`}>{busy ? "Menyimpan..." : "+ Tambah media"}<input type="file" accept="audio/*,video/*" multiple disabled={busy} className="hidden" onChange={(e) => { void addFiles(e.target.files); e.currentTarget.value = ""; }} /></label></section>
        {message && <p role="status" className="mt-4 rounded-xl border border-white/10 bg-white/[.035] px-4 py-3 text-sm text-slate-300">{message}</p>}

        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_1.1fr]">
          <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Library media</h2><p className="mt-1 text-xs text-slate-500">Audio dan video yang tersimpan secara lokal.</p>
            {items.length === 0 ? <div className="mt-5 rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-500">Belum ada media. Tambahkan file audio atau video untuk memulai.</div> : <div className="mt-4 space-y-2">{items.map((item) => <article key={item.id} className={`rounded-xl border p-3 ${preview?.id === item.id ? "border-cyan-400/40 bg-cyan-400/[.05]" : "border-white/10 bg-slate-950/50"}`}><div className="flex items-start gap-3"><span className="mt-1 text-xl">{item.type.startsWith("video/") ? "▣" : "♫"}</span><div className="min-w-0 flex-1"><p className="break-all text-sm font-medium text-slate-200">{item.name}</p><p className="mt-1 text-xs text-slate-500">{item.type.startsWith("video/") ? "Video" : "Audio"} · {formatSize(item.size)}</p><div className="mt-3 flex flex-wrap gap-2"><button onClick={() => setPreview(item)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5">Preview</button><button onClick={() => sendToDisplay(item)} className="rounded-lg bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-400/20">Tampilkan</button><button onClick={() => void remove(item)} className="rounded-lg px-3 py-2 text-xs text-rose-300 hover:bg-rose-400/10">Hapus</button></div></div></div></article>)}</div>}
          </section>
          <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Preview media</h2><p className="mt-1 text-xs text-slate-500">Periksa file sebelum dikirim ke layar event.</p>
            {!preview ? <div className="mt-5 flex min-h-64 items-center justify-center rounded-xl border border-dashed border-white/10 text-sm text-slate-500">Pilih media dari library untuk preview.</div> : <div className="mt-5"><p className="mb-3 break-all text-sm text-slate-300">{preview.name}</p>{previewUrl ? preview.type.startsWith("video/") ? <video key={preview.id} src={previewUrl} controls playsInline className="max-h-[460px] w-full rounded-xl bg-black" /> : <audio key={preview.id} src={previewUrl} controls className="w-full" /> : <div className="rounded-xl bg-slate-950 p-8 text-sm text-slate-500">Memuat file...</div>}<button onClick={() => sendToDisplay(preview)} className="mt-4 w-full rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950">Kirim ke Event Display</button></div>}
          </section>
        </div>
      </>}
      <p className="mt-6 text-xs leading-5 text-slate-500">Penyimpanan IndexedDB hanya berlaku pada browser, profil, perangkat, dan origin yang sama. Buka Control Room dan Event Display pada perangkat yang sama. Presentasi PowerPoint/PDF dan streaming kamera akan dibangun pada tahap berikutnya.</p>
    </div></main>
  );
}
