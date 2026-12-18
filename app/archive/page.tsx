"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type ArchiveEvent = { id: string; name: string; event_date: string | null; venue: string | null; event_type: string; status: string; description: string | null };

export default function ArchivePage() {
  const [events, setEvents] = useState<ArchiveEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) { setMessage("Supabase belum dikonfigurasi."); setLoading(false); return; }
      const { data, error } = await supabase.from("eei_events")
        .select("id,name,event_date,venue,event_type,status,description")
        .in("status", ["completed", "archived"])
        .order("event_date", { ascending: false });
      if (cancelled) return;
      if (error) setMessage(error.message);
      else setEvents((data || []) as ArchiveEvent[]);
      setLoading(false);
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  return <main className="min-h-screen p-6 md:p-10"><div className="mx-auto max-w-6xl">
    <a href="/" className="text-sm text-cyan-400">← Dashboard</a>
    <header className="mt-8 border-b border-white/10 pb-6"><p className="text-xs font-semibold tracking-[.2em] text-cyan-400">RECORDS & REPORTS</p><h1 className="mt-3 text-3xl font-semibold">Event Archive</h1><p className="mt-2 text-sm text-slate-400">Riwayat event yang sudah selesai, rundown, media, dan laporan pelaksanaan.</p></header>
    <section className="mt-6 rounded-2xl border border-white/10 bg-white/[.025] p-5"><p className="text-xs uppercase tracking-[.18em] text-slate-500">Legacy archive</p><a className="mt-3 inline-flex rounded-xl border border-white/10 bg-white/[.035] p-4 text-sm text-slate-200 hover:bg-white/[.06]" href="https://github.com/Armansj-pixel/christmasEEI/blob/main/docs/reports/laporan-christmas-eei-2026.md">Christmas Celebration EEI 2026 — Laporan kegiatan ↗</a></section>
    <div className="mt-8 flex items-center justify-between"><h2 className="text-lg font-semibold">Event selesai</h2><span className="text-xs text-slate-500">{events.length} arsip</span></div>
    {message && <p role="status" className="mt-4 text-sm text-amber-300">{message}</p>}
    {loading ? <p className="mt-5 text-sm text-slate-500">Memuat arsip...</p> : events.length === 0 ? <div className="mt-5 rounded-2xl border border-dashed border-white/15 p-10 text-center text-sm text-slate-500">Belum ada event selesai yang dapat diarsipkan.</div> : <div className="mt-5 grid gap-4 md:grid-cols-2">{events.map((event) => <article key={event.id} className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-[.15em] text-cyan-400">{event.event_type}</p><h3 className="mt-2 text-lg font-semibold">{event.name}</h3></div><span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-400">{event.status}</span></div><p className="mt-3 text-sm text-slate-400">{event.event_date || "Tanggal belum ditentukan"} · {event.venue || "Lokasi belum ditentukan"}</p>{event.description && <p className="mt-3 line-clamp-2 text-sm leading-6 text-slate-500">{event.description}</p>}<a href={`/archive/report?event=${encodeURIComponent(event.id)}`} className="mt-5 inline-flex rounded-lg border border-cyan-400/25 px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-400/10">Buka laporan event →</a></article>)}</div>}
  </div></main>;
}
