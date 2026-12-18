"use client";

import { useEffect, useState } from "react";
import { deleteEventMedia, getEventMedia, listEventMedia, saveEventMedia, type EventMediaRecord } from "@/lib/media-store";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type MediaItem = Omit<EventMediaRecord, "blob"> & { remoteOnly?: boolean };
type EventInfo = { id: string; name: string };
type RemoteMedia = { id: string; title: string; storage_path: string | null; created_at: string; metadata: Record<string, unknown> | null };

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
    const local = await listEventMedia(eventId);
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !navigator.onLine) { setItems(local); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      for (const item of local.filter((record) => !record.storagePath && record.size <= 50 * 1024 * 1024)) {
        const record = await getEventMedia(item.id);
        if (!record) continue;
        const safeName = record.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100);
        const path = `${eventId}/${record.id}/${safeName}`;
        const { error: uploadError } = await supabase.storage.from("eei-event-media").upload(path, record.blob, { contentType: record.type, upsert: false });
        if (uploadError) continue;
        const { error: insertError } = await supabase.from("eei_event_media_items").insert({
          id: record.id, event_id: eventId, title: record.name,
          media_type: record.type.startsWith("video/") ? "video" : "audio",
          source_type: "supabase_storage", storage_path: path, created_by: user.id,
          metadata: { mime_type: record.type, size: record.size, original_name: record.name },
        });
        if (insertError) await supabase.storage.from("eei-event-media").remove([path]);
        else await saveEventMedia({ ...record, storagePath: path });
      }
    }
    const { data, error } = await supabase.from("eei_event_media_items")
      .select("id,title,storage_path,created_at,metadata")
      .eq("event_id", eventId)
      .order("created_at", { ascending: false });
    if (error) { setItems(local); setMessage(`Library lokal aktif · server: ${error.message}`); return; }
    const remote = ((data || []) as RemoteMedia[]).filter((row) => row.storage_path).map((row) => {
      const metadata = row.metadata || {};
      const localMatch = local.find((item) => item.id === row.id);
      return {
        id: row.id, eventId, name: row.title, type: typeof metadata.mime_type === "string" ? metadata.mime_type : "application/octet-stream",
        size: typeof metadata.size === "number" ? metadata.size : 0, createdAt: row.created_at,
        storagePath: row.storage_path || undefined, remoteOnly: !localMatch,
      } satisfies MediaItem;
    });
    const remoteIds = new Set(remote.map((item) => item.id));
    setItems([...remote, ...local.filter((item) => !remoteIds.has(item.id))]);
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
    if (!event) return;
    const onOnline = () => { void refresh(event.id); };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [event]);

  useEffect(() => {
    if (!preview) { setPreviewUrl(""); return; }
    let url = "";
    let cancelled = false;
    async function loadPreview() {
      try {
        const record = await getEventMedia(preview!.id);
        if (record) url = URL.createObjectURL(record.blob);
        else if (preview!.storagePath) {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) throw new Error("Koneksi Supabase belum tersedia.");
          const { data, error } = await supabase.storage.from("eei-event-media").createSignedUrl(preview!.storagePath, 3600);
          if (error) throw error;
          url = data.signedUrl;
        }
        if (!cancelled) setPreviewUrl(url);
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "Gagal memuat preview.");
      }
    }
    void loadPreview();
    return () => { cancelled = true; if (url.startsWith("blob:")) URL.revokeObjectURL(url); };
  }, [preview]);

  async function addFiles(fileList: FileList | null) {
    if (!event || !fileList?.length) return;
    setBusy(true); setMessage("");
    const supabase = getSupabaseBrowserClient();
    let localOnly = 0;
    try {
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith("video/") && !file.type.startsWith("audio/")) {
          setMessage(`File ${file.name} dilewati. Saat ini hanya audio dan video yang didukung.`);
          continue;
        }
        const id = crypto.randomUUID();
        const record: EventMediaRecord = { id, eventId: event.id, name: file.name, type: file.type, size: file.size, createdAt: new Date().toISOString(), blob: file };
        await saveEventMedia(record);
        if (!supabase || !navigator.onLine || file.size > 50 * 1024 * 1024) { localOnly++; continue; }
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100);
        const path = `${event.id}/${id}/${safeName}`;
        const { error: uploadError } = await supabase.storage.from("eei-event-media").upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) { localOnly++; continue; }
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { localOnly++; continue; }
        const { error: insertError } = await supabase.from("eei_event_media_items").insert({
          id, event_id: event.id, title: file.name, media_type: file.type.startsWith("video/") ? "video" : "audio",
          source_type: "supabase_storage", storage_path: path, created_by: user.id,
          metadata: { mime_type: file.type, size: file.size, original_name: file.name },
        });
        if (insertError) {
          await supabase.storage.from("eei-event-media").remove([path]);
          localOnly++;
        } else await saveEventMedia({ ...record, storagePath: path });
      }
      await refresh(event.id);
      setMessage(localOnly ? `Media tersimpan. ${localOnly} file hanya ada di perangkat ini (offline, lebih dari 50 MB, atau gagal upload).` : "Media tersimpan dan tersedia untuk Event Display lintas perangkat.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Penyimpanan gagal. Periksa kapasitas browser dan koneksi.");
    } finally { setBusy(false); }
  }

  async function remove(item: MediaItem) {
    if (!event || !window.confirm(`Hapus ${item.name} dari library event?`)) return;
    try {
      const supabase = getSupabaseBrowserClient();
      if (item.storagePath && supabase) {
        const { error } = await supabase.from("eei_event_media_items").delete().eq("id", item.id);
        if (error) throw error;
        const { error: storageError } = await supabase.storage.from("eei-event-media").remove([item.storagePath]);
        if (storageError) setMessage(`Metadata dihapus, tetapi file storage belum terhapus: ${storageError.message}`);
      }
      await deleteEventMedia(item.id);
      if (preview?.id === item.id) setPreview(null);
      await refresh(event.id);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Gagal menghapus media."); }
  }

  async function sendToDisplay(item: MediaItem) {
    if (!event) return;
    const payload = { eventId: event.id, eventName: event.name, cueId: item.id, cueTitle: item.name, cueKind: item.type.startsWith("video/") ? "video" : "audio", mediaId: item.remoteOnly ? undefined : item.id, mediaPath: item.storagePath || undefined, updatedAt: new Date().toISOString() };
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(payload));
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel("eei-event-display");
      channel.postMessage(payload);
      channel.close();
    }
    const supabase = getSupabaseBrowserClient();
    if (supabase && navigator.onLine) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { error } = await supabase.from("eei_event_display_state").update({ scene: payload.cueKind, payload, revision: Date.now(), updated_by: user.id }).eq("event_id", event.id);
        if (error) setMessage(`Cue dikirim lokal · sinkronisasi server gagal: ${error.message}`);
        else setMessage("Media dikirim ke layar event dan disinkronkan.");
      }
    }
    window.open(`/event-display?event=${encodeURIComponent(event.id)}`, "eei-event-display", "popup,width=1280,height=720");
  }

  function formatSize(bytes: number) {
    return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return (
    <main className="min-h-screen p-5 md:p-10"><div className="mx-auto max-w-6xl">
      <a href="/" className="text-sm text-cyan-400">← Dashboard</a>
      <header className="mt-8 border-b border-white/10 pb-6"><p className="text-xs font-semibold tracking-[.2em] text-cyan-400">MEDIA OPERATIONS</p><h1 className="mt-3 text-3xl font-semibold">Multimedia Center</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Kelola video pengiring dan musik panggung. File disimpan lokal terlebih dahulu, lalu diunggah ke storage privat agar bisa diputar di perangkat layar event.</p></header>
      {loading ? <p className="mt-8 text-sm text-slate-500">Memuat media...</p> : !event ? <section className="mt-8 rounded-2xl border border-dashed border-white/15 p-10 text-center"><h2 className="text-xl font-semibold">Pilih event terlebih dahulu</h2><p className="mt-2 text-sm text-slate-400">Media akan dikelompokkan berdasarkan workspace event.</p><a href="/events" className="mt-5 inline-flex rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950">Buka Event Manager</a></section> : <>
        <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-cyan-400/20 bg-cyan-400/[.04] p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs uppercase tracking-[.18em] text-cyan-300">Event aktif</p><h2 className="mt-2 text-xl font-semibold">{event.name}</h2><p className="mt-1 text-sm text-slate-400">{items.length} file media tersedia</p></div><label className={`cursor-pointer rounded-xl bg-cyan-400 px-5 py-3 text-center text-sm font-semibold text-slate-950 hover:bg-cyan-300 ${busy ? "pointer-events-none opacity-50" : ""}`}>{busy ? "Menyimpan..." : "+ Tambah media"}<input type="file" accept="audio/*,video/*" multiple disabled={busy} className="hidden" onChange={(e) => { void addFiles(e.target.files); e.currentTarget.value = ""; }} /></label></section>
        {message && <p role="status" className="mt-4 rounded-xl border border-white/10 bg-white/[.035] px-4 py-3 text-sm text-slate-300">{message}</p>}
        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_1.1fr]">
          <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Library media</h2><p className="mt-1 text-xs text-slate-500">File bertanda lokal hanya tersedia pada perangkat asal.</p>
            {items.length === 0 ? <div className="mt-5 rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-500">Belum ada media.</div> : <div className="mt-4 space-y-2">{items.map((item) => <article key={item.id} className={`rounded-xl border p-3 ${preview?.id === item.id ? "border-cyan-400/40 bg-cyan-400/[.05]" : "border-white/10 bg-slate-950/50"}`}><div className="flex items-start gap-3"><span className="mt-1 text-xl">{item.type.startsWith("video/") ? "▣" : "♫"}</span><div className="min-w-0 flex-1"><p className="break-all text-sm font-medium text-slate-200">{item.name}</p><p className="mt-1 text-xs text-slate-500">{item.type.startsWith("video/") ? "Video" : "Audio"} · {formatSize(item.size)} · {item.storagePath ? "Cloud" : "Lokal"}</p><div className="mt-3 flex flex-wrap gap-2"><button onClick={() => setPreview(item)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5">Preview</button><button onClick={() => void sendToDisplay(item)} className="rounded-lg bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-400/20">Tampilkan</button><button onClick={() => void remove(item)} className="rounded-lg px-3 py-2 text-xs text-rose-300 hover:bg-rose-400/10">Hapus</button></div></div></div></article>)}</div>}
          </section>
          <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Preview media</h2><p className="mt-1 text-xs text-slate-500">Periksa file sebelum dikirim ke layar event.</p>
            {!preview ? <div className="mt-5 flex min-h-64 items-center justify-center rounded-xl border border-dashed border-white/10 text-sm text-slate-500">Pilih media dari library untuk preview.</div> : <div className="mt-5"><p className="mb-3 break-all text-sm text-slate-300">{preview.name}</p>{previewUrl ? preview.type.startsWith("video/") ? <video key={preview.id} src={previewUrl} controls playsInline className="max-h-[460px] w-full rounded-xl bg-black" /> : <audio key={preview.id} src={previewUrl} controls className="w-full" /> : <div className="rounded-xl bg-slate-950 p-8 text-sm text-slate-500">Memuat file...</div>}<button onClick={() => void sendToDisplay(preview)} className="mt-4 w-full rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950">Kirim ke Event Display</button></div>}
          </section>
        </div>
      </>}
      <p className="mt-6 text-xs leading-5 text-slate-500">Upload cloud saat ini dibatasi 50 MB per file. File lebih besar tetap disimpan lokal dan tidak akan tersedia di perangkat lain. Presentasi PDF/PPT dan transcode video belum diaktifkan.</p>
    </div></main>
  );
}
