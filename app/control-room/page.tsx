"use client";

import { useEffect, useMemo, useState } from "react";

type EventRecord = { id: string; name: string; eventDate: string; venue: string; category: string; status: string };
type Cue = { id: string; title: string; time: string; kind: string; notes: string; done: boolean };
const EVENTS_KEY = "eei_event_center_events_v1";
const ACTIVE_KEY = "eei_event_center_active_event_v1";
const DISPLAY_KEY = "eei_event_center_display_state_v1";

export default function ControlRoomPage() {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [activeId, setActiveId] = useState("");
  const [cues, setCues] = useState<Cue[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [kind, setKind] = useState("stage");
  const [notes, setNotes] = useState("");
  const [displayOpen, setDisplayOpen] = useState(false);

  const event = events.find((item) => item.id === activeId);
  const cueKey = useMemo(() => activeId ? `eei_event_center_rundown_v1_${activeId}` : "", [activeId]);
  const liveCue = cues.find((cue) => cue.id === readLiveCueId());

  function readLiveCueId() {
    if (typeof window === "undefined") return "";
    try { return JSON.parse(localStorage.getItem(DISPLAY_KEY) || "{}").cueId || ""; } catch { return ""; }
  }

  useEffect(() => {
    try {
      setEvents(JSON.parse(localStorage.getItem(EVENTS_KEY) || "[]") as EventRecord[]);
      setActiveId(localStorage.getItem(ACTIVE_KEY) || "");
    } catch { setEvents([]); }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || !cueKey) { setCues([]); return; }
    try { setCues(JSON.parse(localStorage.getItem(cueKey) || "[]") as Cue[]); } catch { setCues([]); }
  }, [cueKey, hydrated]);

  useEffect(() => {
    if (!hydrated || !cueKey) return;
    localStorage.setItem(cueKey, JSON.stringify(cues));
  }, [cues, cueKey, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const sync = () => {
      try {
        setEvents(JSON.parse(localStorage.getItem(EVENTS_KEY) || "[]") as EventRecord[]);
        setActiveId(localStorage.getItem(ACTIVE_KEY) || "");
      } catch { /* ignore malformed local draft */ }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [hydrated]);

  function publish(cue: Cue | null) {
    const payload = { eventId: activeId, eventName: event?.name || "", cueId: cue?.id || "", cueTitle: cue?.title || "", cueKind: cue?.kind || "", notes: cue?.notes || "", updatedAt: new Date().toISOString() };
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(payload));
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel("eei-event-display");
      channel.postMessage(payload);
      channel.close();
    }
    setDisplayOpen(true);
  }

  function addCue(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim()) return;
    setCues((current) => [...current, { id: crypto.randomUUID(), title: title.trim(), time, kind, notes: notes.trim(), done: false }]);
    setTitle(""); setTime(""); setNotes("");
  }

  function toggleDone(id: string) {
    setCues((current) => current.map((cue) => cue.id === id ? { ...cue, done: !cue.done } : cue));
  }

  if (!hydrated) return <main className="min-h-screen p-8 text-slate-400">Memuat Control Room...</main>;

  return (
    <main className="min-h-screen p-5 md:p-10">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3"><a href="/" className="text-sm text-cyan-400">← Event Control Center</a><a href="/events" className="text-sm text-slate-400 hover:text-white">Event Manager ↗</a></div>
        <header className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div><p className="text-xs font-semibold tracking-[.2em] text-cyan-400">OPERATIONS</p><h1 className="mt-2 text-3xl font-semibold">Control Room</h1><p className="mt-2 text-sm text-slate-400">Kendalikan rundown dan cue yang tampil di layar event.</p></div>
          <span className={`rounded-full border px-3 py-2 text-xs ${event ? "border-emerald-400/20 bg-emerald-400/5 text-emerald-300" : "border-amber-400/20 bg-amber-400/5 text-amber-300"}`}>{event ? "Event terpilih" : "Belum ada event"}</span>
        </header>

        {!event ? <section className="mt-8 rounded-2xl border border-dashed border-white/15 p-10 text-center"><h2 className="text-xl font-semibold">Pilih event terlebih dahulu</h2><p className="mt-2 text-sm text-slate-400">Buat event atau pilih workspace di Event Manager untuk mulai mengatur panggung.</p><a href="/events" className="mt-5 inline-flex rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950">Buka Event Manager</a></section> : <>
          <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-cyan-400/20 bg-cyan-400/[.04] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="text-xs uppercase tracking-[.18em] text-cyan-300">Event aktif</p><h2 className="mt-2 text-xl font-semibold">{event.name}</h2><p className="mt-1 text-sm text-slate-400">{event.eventDate} · {event.venue || "Lokasi belum ditentukan"}</p></div>
            <div className="flex flex-wrap gap-2"><button onClick={() => { window.open("/event-display", "eei-event-display", "popup,width=1280,height=720"); setDisplayOpen(true); }} className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-200">Buka layar event ↗</button><button onClick={() => publish(null)} className="rounded-xl border border-rose-400/25 px-4 py-3 text-sm text-rose-300">Kosongkan layar</button></div>
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
            <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5">
              <div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold">Rundown & stage cues</h2><p className="mt-1 text-xs text-slate-500">{cues.length} agenda · {cues.filter((cue) => cue.done).length} selesai</p></div><span className="text-xs text-cyan-300">LOCAL WORKSPACE</span></div>
              <form onSubmit={addCue} className="mt-5 grid gap-3 rounded-xl border border-white/10 bg-slate-950/70 p-4 sm:grid-cols-2">
                <label className="text-xs text-slate-400 sm:col-span-2">Nama agenda / cue *
                  <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contoh: Opening video" className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400" />
                </label>
                <label className="text-xs text-slate-400">Waktu
                  <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400" />
                </label>
                <label className="text-xs text-slate-400">Jenis cue
                  <select value={kind} onChange={(e) => setKind(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400"><option value="stage">Agenda panggung</option><option value="video">Video</option><option value="audio">Audio / musik</option><option value="announcement">Pengumuman</option><option value="break">Break</option></select>
                </label>
                <label className="text-xs text-slate-400 sm:col-span-2">Catatan operator
                  <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan singkat untuk operator (opsional)" className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400" />
                </label>
                <button type="submit" className="rounded-lg bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 sm:col-span-2">+ Tambah ke rundown</button>
              </form>

              {cues.length === 0 ? <div className="mt-5 rounded-xl border border-dashed border-white/10 p-7 text-center text-sm text-slate-500">Rundown masih kosong. Tambahkan agenda pertama melalui formulir di atas.</div> : <ol className="mt-5 space-y-3">{cues.map((cue, index) => <li key={cue.id} className="rounded-xl border border-white/10 bg-white/[.025] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-xs text-slate-400">{index + 1}</span><div className="min-w-0"><p className={`font-medium ${cue.done ? "text-slate-500 line-through" : "text-white"}`}>{cue.title}</p><p className="mt-1 text-xs text-slate-500">{cue.time || "Tanpa jadwal"} · {cue.kind}</p>{cue.notes && <p className="mt-2 text-xs text-slate-400">{cue.notes}</p>}</div></div><div className="flex flex-wrap gap-2"><button onClick={() => publish(cue)} className="rounded-lg bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-400/20">Tampilkan</button><button onClick={() => toggleDone(cue.id)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-400">{cue.done ? "Batalkan" : "Selesai"}</button></div></div>
              </li>)}</ol>}
            </section>

            <aside className="space-y-4">
              <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="text-lg font-semibold">Output layar event</h2><p className="mt-1 text-sm text-slate-400">Cue yang dipilih operator akan dikirim ke layar event pada browser/perangkat dengan origin yang sama.</p><div className="mt-5 rounded-xl bg-slate-950 p-5"><p className="text-[10px] uppercase tracking-[.2em] text-cyan-400">Currently on display</p><p className="mt-3 text-lg font-semibold">{liveCue?.title || "Standby"}</p><p className="mt-1 text-xs text-slate-500">{liveCue ? liveCue.kind : "Belum ada cue ditampilkan"}</p></div><button onClick={() => { window.open("/event-display", "eei-event-display", "popup,width=1280,height=720"); setDisplayOpen(true); }} className="mt-4 w-full rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-200">Buka Event Display</button></section>
              <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Modul berikutnya</h2><div className="mt-3 space-y-3 text-sm"><a href="/multimedia" className="flex items-center justify-between text-slate-300 hover:text-cyan-300"><span>Multimedia Center</span><span>↗</span></a><a href="/live" className="flex items-center justify-between text-slate-300 hover:text-cyan-300"><span>Live Broadcast</span><span>↗</span></a></div></section>
            </aside>
          </div>
          <p className="mt-6 text-xs leading-5 text-slate-500">Rundown dan kontrol layar saat ini disimpan lokal di browser. Sinkronisasi multi-operator melalui Supabase/Realtime belum diaktifkan. Jangan gunakan beberapa perangkat operator untuk event produksi sebelum sinkronisasi server tersedia.</p>
        </>}
      </div>
    </main>
  );
}
