"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type EventRecord = { id: string; name: string; eventDate: string; venue: string; category: string; status: string };
type Cue = { id: string; title: string; time: string; kind: string; notes: string; done: boolean; syncStatus: "synced" | "pending" };
type RemoteCue = { id: string; title: string; starts_at: string | null; description: string | null; status: string; cue_data: Record<string, unknown> | null };
const EVENTS_KEY = "eei_event_center_events_v1";
const ACTIVE_KEY = "eei_event_center_active_event_v1";
const DISPLAY_KEY = "eei_event_center_display_state_v1";

function mapCue(row: RemoteCue): Cue {
  const data = row.cue_data || {};
  return { id: row.id, title: row.title, time: typeof data.time === "string" ? data.time : row.starts_at ? new Date(row.starts_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) : "", kind: typeof data.kind === "string" ? data.kind : "stage", notes: typeof data.notes === "string" ? data.notes : row.description || "", done: row.status === "completed", syncStatus: "synced" };
}

export default function ControlRoomPage() {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [activeId, setActiveId] = useState("");
  const [event, setEvent] = useState<EventRecord | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [kind, setKind] = useState("stage");
  const [notes, setNotes] = useState("");
  const [liveCueId, setLiveCueId] = useState("");
  const [syncMessage, setSyncMessage] = useState("Memuat workspace...");
  const [syncBusy, setSyncBusy] = useState(false);

  const cueKey = useMemo(() => activeId ? `eei_event_center_rundown_v1_${activeId}` : "", [activeId]);
  const liveCue = cues.find((cue) => cue.id === liveCueId);

  useEffect(() => {
    try {
      const localEvents = JSON.parse(localStorage.getItem(EVENTS_KEY) || "[]") as EventRecord[];
      const selected = localStorage.getItem(ACTIVE_KEY) || "";
      setEvents(localEvents);
      setActiveId(selected);
      setEvent(localEvents.find((item) => item.id === selected) || null);
      const display = JSON.parse(localStorage.getItem(DISPLAY_KEY) || "{}");
      setLiveCueId(display.cueId || "");
    } catch { setEvents([]); }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || !activeId) { setCues([]); return; }
    let cancelled = false;
    const local = (() => { try { return JSON.parse(localStorage.getItem(cueKey) || "[]") as Cue[]; } catch { return []; } })();
    setCues(local);
    const supabase = getSupabaseBrowserClient();
    async function load() {
      if (!supabase || !navigator.onLine) { setSyncMessage("Offline · rundown lokal aktif"); return; }
      setSyncBusy(true);
      const { data, error } = await supabase.from("eei_event_rundown").select("id,title,starts_at,description,status,cue_data").eq("event_id", activeId).order("position", { ascending: true });
      if (cancelled) return;
      if (error) { setSyncMessage("Rundown lokal aktif · database belum tersambung"); setSyncBusy(false); return; }
      const remoteRows = (data || []) as RemoteCue[];
      const remote: Cue[] = remoteRows.map((row: RemoteCue) => mapCue(row));
      const ids = new Set<string>(remote.map((cue: Cue) => cue.id));
      const pending: Cue[] = local.filter((cue: Cue) => cue.syncStatus === "pending" && !ids.has(cue.id));
      const merged = [...remote, ...pending];
      setCues(merged);
      localStorage.setItem(cueKey, JSON.stringify(merged));
      setSyncMessage("Rundown tersinkron ke Supabase");
      setSyncBusy(false);
    }
    void load();
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    if (supabase) {
      channel = supabase.channel(`eei-rundown-${activeId}`).on("postgres_changes", { event: "*", schema: "public", table: "eei_event_rundown", filter: `event_id=eq.${activeId}` }, () => { void load(); }).subscribe();
    }
    return () => { cancelled = true; if (channel && supabase) void supabase.removeChannel(channel); };
  }, [activeId, cueKey, hydrated]);

  useEffect(() => {
    if (!hydrated || !cueKey) return;
    localStorage.setItem(cueKey, JSON.stringify(cues));
  }, [cues, cueKey, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const sync = () => {
      try {
        const localEvents = JSON.parse(localStorage.getItem(EVENTS_KEY) || "[]") as EventRecord[];
        setEvents(localEvents);
        const selected = localStorage.getItem(ACTIVE_KEY) || "";
        setActiveId(selected);
        setEvent(localEvents.find((item) => item.id === selected) || null);
      } catch { /* ignore malformed local draft */ }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [hydrated]);

  async function syncCue(cue: Cue, position: number) {
    if (!activeId || !navigator.onLine) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data: existing } = await supabase.from("eei_event_rundown").select("id").eq("id", cue.id).maybeSingle();
    const startsAt = cue.time && event?.eventDate ? new Date(`${event.eventDate}T${cue.time}:00+07:00`).toISOString() : null;
    const values = { title: cue.title, description: cue.notes || null, starts_at: startsAt, status: cue.done ? "completed" : "pending", cue_data: { kind: cue.kind, notes: cue.notes, time: cue.time }, position };
    const result = existing
      ? await supabase.from("eei_event_rundown").update(values).eq("id", cue.id)
      : await supabase.from("eei_event_rundown").insert({ ...values, id: cue.id, event_id: activeId });
    if (!result.error) {
      setCues((current) => current.map((item) => item.id === cue.id ? { ...item, syncStatus: "synced" } : item));
      setSyncMessage("Rundown tersinkron ke Supabase");
    } else setSyncMessage(`Cue tersimpan lokal · sinkronisasi tertunda: ${result.error.message}`);
  }

  async function retryPending() {
    if (!activeId || !navigator.onLine) return;
    const pending = cues.filter((item) => item.syncStatus === "pending");
    for (const cue of pending) await syncCue(cue, cues.findIndex((item) => item.id === cue.id));
  }

  useEffect(() => {
    if (hydrated && activeId && cues.some((cue) => cue.syncStatus === "pending")) void retryPending();
  }, [hydrated, activeId, cues]);

  useEffect(() => {
    const handleOnline = () => { void retryPending(); };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [activeId, cues, event]);

  async function publish(cue: Cue | null) {
    if (!event) return;
    const payload = { eventId: activeId, eventName: event.name, cueId: cue?.id || "", cueTitle: cue?.title || "", cueKind: cue?.kind || "", notes: cue?.notes || "", updatedAt: new Date().toISOString() };
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(payload));
    setLiveCueId(payload.cueId);
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel("eei-event-display");
      channel.postMessage(payload);
      channel.close();
    }
    const supabase = getSupabaseBrowserClient();
    if (supabase && navigator.onLine) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { error } = await supabase.from("eei_event_display_state").update({ scene: cue?.kind || "welcome", payload, revision: Date.now(), updated_by: user.id }).eq("event_id", activeId);
        setSyncMessage(error ? `Cue lokal terkirim · sync tertunda: ${error.message}` : "Cue tersinkron dan dikirim ke Event Display");
      }
    } else setSyncMessage("Cue dikirim lokal · menunggu koneksi");
    window.open(`/event-display?event=${encodeURIComponent(activeId)}`, "eei-event-display", "popup,width=1280,height=720");
  }

  function addCue(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim()) return;
    const cue: Cue = { id: crypto.randomUUID(), title: title.trim(), time, kind, notes: notes.trim(), done: false, syncStatus: "pending" };
    setCues((current) => [...current, cue]);
    setTitle(""); setTime(""); setNotes("");
    setSyncMessage("Cue tersimpan lokal · sinkronisasi berjalan");
    void syncCue(cue, cues.length);
  }

  async function toggleDone(id: string) {
    const cue = cues.find((item) => item.id === id);
    if (!cue) return;
    const done = !cue.done;
    setCues((current) => current.map((item) => item.id === id ? { ...item, done, syncStatus: "pending" } : item));
    const supabase = getSupabaseBrowserClient();
    if (supabase && navigator.onLine) {
      const { error } = await supabase.from("eei_event_rundown").update({ status: done ? "completed" : "pending" }).eq("id", id);
      if (!error) setCues((current) => current.map((item) => item.id === id ? { ...item, syncStatus: "synced" } : item));
      else setSyncMessage("Perubahan status tersimpan lokal · sinkronisasi tertunda");
    }
  }

  if (!hydrated) return <main className="min-h-screen p-8 text-slate-400">Memuat Control Room...</main>;

  return (
    <main className="min-h-screen p-5 md:p-10"><div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3"><a href="/" className="text-sm text-cyan-400">← Event Control Center</a><a href="/events" className="text-sm text-slate-400 hover:text-white">Event Manager ↗</a></div>
      <header className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6"><div><p className="text-xs font-semibold tracking-[.2em] text-cyan-400">OPERATIONS</p><h1 className="mt-2 text-3xl font-semibold">Control Room</h1><p className="mt-2 text-sm text-slate-400">Rundown dan cue panggung realtime lintas perangkat.</p></div><span className={`rounded-full border px-3 py-2 text-xs ${event ? "border-emerald-400/20 bg-emerald-400/5 text-emerald-300" : "border-amber-400/20 bg-amber-400/5 text-amber-300"}`}>{event ? "Event terpilih" : "Belum ada event"}</span></header>
      {!event ? <section className="mt-8 rounded-2xl border border-dashed border-white/15 p-10 text-center"><h2 className="text-xl font-semibold">Pilih event terlebih dahulu</h2><p className="mt-2 text-sm text-slate-400">Buat event atau pilih workspace di Event Manager.</p><a href="/events" className="mt-5 inline-flex rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950">Buka Event Manager</a></section> : <>
        <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-cyan-400/20 bg-cyan-400/[.04] p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs uppercase tracking-[.18em] text-cyan-300">Event aktif</p><h2 className="mt-2 text-xl font-semibold">{event.name}</h2><p className="mt-1 text-sm text-slate-400">{event.eventDate} · {event.venue || "Lokasi belum ditentukan"}</p></div><div className="flex flex-wrap gap-2"><button onClick={() => void publish(null)} className="rounded-xl border border-rose-400/25 px-4 py-3 text-sm text-rose-300">Kosongkan layar</button><button onClick={() => window.open(`/event-display?event=${encodeURIComponent(activeId)}`, "eei-event-display", "popup,width=1280,height=720")} className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-200">Buka layar event ↗</button></div></section>
        <div className="mt-4 flex items-center justify-between text-xs text-slate-500"><span>{syncMessage}</span><button onClick={() => void retryPending()} disabled={syncBusy} className="rounded-lg border border-white/10 px-3 py-2 text-slate-300">↻ Sync rundown</button></div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
          <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold">Rundown & stage cues</h2><p className="mt-1 text-xs text-slate-500">{cues.length} agenda · {cues.filter((cue) => cue.done).length} selesai</p></div><span className="text-xs text-cyan-300">OFFLINE + REALTIME</span></div>
            <form onSubmit={addCue} className="mt-5 grid gap-3 rounded-xl border border-white/10 bg-slate-950/70 p-4 sm:grid-cols-2"><label className="text-xs text-slate-400 sm:col-span-2">Nama agenda / cue *<input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contoh: Opening video" className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400" /></label><label className="text-xs text-slate-400">Waktu<input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400" /></label><label className="text-xs text-slate-400">Jenis cue<select value={kind} onChange={(e) => setKind(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400"><option value="stage">Agenda panggung</option><option value="video">Video</option><option value="audio">Audio / musik</option><option value="announcement">Pengumuman</option><option value="break">Break</option></select></label><label className="text-xs text-slate-400 sm:col-span-2">Catatan operator<input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan singkat untuk operator" className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400" /></label><button type="submit" className="rounded-lg bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 sm:col-span-2">+ Tambah ke rundown</button></form>
            {cues.length === 0 ? <div className="mt-5 rounded-xl border border-dashed border-white/10 p-7 text-center text-sm text-slate-500">Rundown masih kosong. Tambahkan agenda pertama.</div> : <ol className="mt-5 space-y-3">{cues.map((cue, index) => <li key={cue.id} className="rounded-xl border border-white/10 bg-white/[.025] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-xs text-slate-400">{index + 1}</span><div className="min-w-0"><p className={`font-medium ${cue.done ? "text-slate-500 line-through" : "text-white"}`}>{cue.title}</p><p className="mt-1 text-xs text-slate-500">{cue.time || "Tanpa jadwal"} · {cue.kind}</p>{cue.notes && <p className="mt-2 text-xs text-slate-400">{cue.notes}</p>}<p className={`mt-2 text-[10px] uppercase tracking-wider ${cue.syncStatus === "synced" ? "text-emerald-400" : "text-amber-300"}`}>{cue.syncStatus === "synced" ? "Synced" : "Pending sync"}</p></div></div><div className="flex flex-wrap gap-2"><button onClick={() => void publish(cue)} className="rounded-lg bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-400/20">Tampilkan</button><button onClick={() => void toggleDone(cue.id)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-400">{cue.done ? "Batalkan" : "Selesai"}</button></div></div></li>)}</ol>}
          </section>
          <aside className="space-y-4"><section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="text-lg font-semibold">Output layar event</h2><p className="mt-1 text-sm text-slate-400">Perubahan tersimpan di Supabase dan disiarkan ke Event Display melalui Realtime.</p><div className="mt-5 rounded-xl bg-slate-950 p-5"><p className="text-[10px] uppercase tracking-[.2em] text-cyan-400">Currently on display</p><p className="mt-3 text-lg font-semibold">{liveCue?.title || "Standby"}</p><p className="mt-1 text-xs text-slate-500">{liveCue ? liveCue.kind : "Belum ada cue ditampilkan"}</p></div><button onClick={() => window.open(`/event-display?event=${encodeURIComponent(activeId)}`, "eei-event-display", "popup,width=1280,height=720")} className="mt-4 w-full rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-200">Buka Event Display</button></section><section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Operasional lainnya</h2><div className="mt-3 space-y-3 text-sm"><a href="/multimedia" className="flex items-center justify-between text-slate-300 hover:text-cyan-300"><span>Multimedia Center</span><span>↗</span></a><a href="/live" className="flex items-center justify-between text-slate-300 hover:text-cyan-300"><span>Live Broadcast</span><span>↗</span></a></div></section></aside>
        </div>
      </>}
    </div></main>
  );
}
