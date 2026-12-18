"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type EventRecord = { id: string; name: string; event_date: string | null; venue: string | null; event_type: string; status: string; description: string | null; created_at: string };
type RundownItem = { id: string; title: string; description: string | null; starts_at: string | null; duration_minutes: number | null; status: string };
type MediaItem = { id: string; title: string; media_type: string; created_at: string };
type Member = { id: string; email: string | null; role: string };

export default function EventReportPage() {
  const [event, setEvent] = useState<EventRecord | null>(null);
  const [rundown, setRundown] = useState<RundownItem[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const id = new URLSearchParams(window.location.search).get("event") || "";
      const supabase = getSupabaseBrowserClient();
      if (!id || !supabase) { setMessage("Event atau koneksi database tidak ditemukan."); setLoading(false); return; }
      const [eventResult, rundownResult, mediaResult, memberResult] = await Promise.all([
        supabase.from("eei_events").select("id,name,event_date,venue,event_type,status,description,created_at").eq("id", id).single(),
        supabase.from("eei_event_rundown").select("id,title,description,starts_at,duration_minutes,status").eq("event_id", id).order("position", { ascending: true }),
        supabase.from("eei_event_media_items").select("id,title,media_type,created_at").eq("event_id", id).order("created_at", { ascending: true }),
        supabase.from("eei_event_members").select("id,email,role").eq("event_id", id).order("created_at", { ascending: true }),
      ]);
      if (cancelled) return;
      if (eventResult.error) setMessage(eventResult.error.message);
      else setEvent(eventResult.data as EventRecord);
      if (!rundownResult.error) setRundown((rundownResult.data || []) as RundownItem[]);
      if (!mediaResult.error) setMedia((mediaResult.data || []) as MediaItem[]);
      if (!memberResult.error) setMembers((memberResult.data || []) as Member[]);
      setLoading(false);
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  function formatDate(value: string | null) {
    if (!value) return "Belum ditentukan";
    return new Date(`${value}T00:00:00`).toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" });
  }
  function formatTime(value: string | null) {
    return value ? new Date(value).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) : "—";
  }

  return <main className="min-h-screen p-5 md:p-10"><div className="mx-auto max-w-5xl">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden"><a href="/archive" className="text-sm text-cyan-400">← Event Archive</a><button onClick={() => window.print()} className="rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950">Cetak / Simpan PDF</button></div>
    {loading ? <p className="text-sm text-slate-500">Menyusun laporan...</p> : !event ? <p className="text-sm text-amber-300">{message || "Data event tidak ditemukan."}</p> : <article className="rounded-3xl border border-white/10 bg-white/[.025] p-6 md:p-10 print:rounded-none print:border-0 print:bg-white print:p-0 print:text-black">
      <header className="border-b border-white/15 pb-7 print:border-black/20"><p className="text-xs font-bold tracking-[.24em] text-cyan-400 print:text-slate-600">ELSEWEDY ELECTRIC INDONESIA</p><h1 className="mt-4 text-3xl font-semibold print:text-black">Laporan Pelaksanaan Kegiatan</h1><h2 className="mt-2 text-xl font-medium text-slate-300 print:text-slate-700">{event.name}</h2><p className="mt-4 text-sm text-slate-500 print:text-slate-600">Dibuat pada {new Date().toLocaleDateString("id-ID", { dateStyle: "long" })}</p></header>
      <section className="mt-8"><h3 className="text-lg font-semibold print:text-black">1. Informasi kegiatan</h3><div className="mt-4 grid gap-4 sm:grid-cols-2">{[["Nama kegiatan",event.name],["Tanggal",formatDate(event.event_date)],["Lokasi",event.venue || "Belum ditentukan"],["Kategori",event.event_type],["Status",event.status],["Dibuat",new Date(event.created_at).toLocaleDateString("id-ID")]].map(([label,value]) => <div key={label} className="border-b border-white/10 pb-3 print:border-black/15"><p className="text-xs text-slate-500 print:text-slate-600">{label}</p><p className="mt-1 text-sm font-medium print:text-black">{value}</p></div>)}</div>{event.description && <div className="mt-5"><p className="text-xs text-slate-500 print:text-slate-600">Deskripsi</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 print:text-black">{event.description}</p></div>}</section>
      <section className="mt-9"><h3 className="text-lg font-semibold print:text-black">2. Rundown kegiatan</h3>{rundown.length ? <table className="mt-4 w-full text-left text-sm"><thead><tr className="border-b border-white/15 text-xs text-slate-500 print:border-black/20 print:text-slate-600"><th className="py-3 pr-2">No.</th><th className="py-3 pr-2">Agenda</th><th className="py-3 pr-2">Waktu</th><th className="py-3">Status</th></tr></thead><tbody>{rundown.map((item,index) => <tr key={item.id} className="border-b border-white/10 print:border-black/10"><td className="py-3 pr-2">{index+1}</td><td className="py-3 pr-2"><p className="font-medium print:text-black">{item.title}</p>{item.description && <p className="mt-1 text-xs text-slate-500 print:text-slate-600">{item.description}</p>}</td><td className="py-3 pr-2">{formatTime(item.starts_at)}</td><td className="py-3 capitalize">{item.status}</td></tr>)}</tbody></table> : <p className="mt-3 text-sm text-slate-500">Belum ada rundown yang tersimpan.</p>}</section>
      <section className="mt-9"><h3 className="text-lg font-semibold print:text-black">3. Dokumentasi multimedia</h3>{media.length ? <ul className="mt-3 space-y-2 text-sm">{media.map((item) => <li key={item.id} className="flex justify-between gap-3 border-b border-white/10 py-2 print:border-black/10"><span>{item.title}</span><span className="text-xs capitalize text-slate-500">{item.media_type}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">Belum ada media yang tercatat.</p>}</section>
      <section className="mt-9"><h3 className="text-lg font-semibold print:text-black">4. Tim pelaksana / akses event</h3>{members.length ? <ul className="mt-3 grid gap-2 sm:grid-cols-2">{members.map((member) => <li key={member.id} className="flex justify-between gap-3 border-b border-white/10 py-2 text-sm print:border-black/10"><span>{member.email || "Anggota event"}</span><span className="text-xs capitalize text-slate-500">{member.role}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">Data tim pelaksana belum tersedia.</p>}</section>
      <section className="mt-9 rounded-xl border border-amber-400/20 bg-amber-400/[.04] p-4 print:border-black/20 print:bg-white"><h3 className="text-sm font-semibold print:text-black">5. Catatan kelengkapan laporan</h3><p className="mt-2 text-sm leading-6 text-slate-400 print:text-slate-700">Laporan ini disusun otomatis dari data event, rundown, media, dan anggota yang tercatat pada Event Control Center. Data kehadiran, dokumentasi foto, realisasi anggaran, evaluasi, serta persetujuan penanggung jawab belum termasuk kecuali dicatat pada sistem.</p></section>
      <footer className="mt-10 border-t border-white/15 pt-5 text-xs text-slate-500 print:border-black/20 print:text-slate-600">© Elsewedy Electric Indonesia · Developed by Carlo Tech</footer>
    </article>}
  </div></main>;
}
