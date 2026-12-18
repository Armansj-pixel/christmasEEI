"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type EventRecord = {
  id: string;
  name: string;
  eventDate: string;
  venue: string;
  category: string;
  description: string;
  status: "planning" | "active" | "completed";
  createdAt: string;
  syncStatus: "synced" | "pending";
};

type RemoteEvent = {
  id: string; name: string; event_date: string | null; venue: string | null;
  event_type: string; description: string | null; status: string; created_at: string;
};

const STORAGE_KEY = "eei_event_center_events_v1";
const ACTIVE_KEY = "eei_event_center_active_event_v1";
const templates = [
  { value: "corporate", label: "Corporate Event" },
  { value: "townhall", label: "Town Hall / Employee Gathering" },
  { value: "ceremony", label: "Ceremony & Celebration" },
  { value: "training", label: "Training / Workshop" },
  { value: "custom", label: "Custom Event" },
];
const statusLabel = { planning: "Perencanaan", active: "Berlangsung", completed: "Selesai" } as const;

function mapRemote(row: RemoteEvent): EventRecord {
  return {
    id: row.id, name: row.name, eventDate: row.event_date || "", venue: row.venue || "",
    category: row.event_type, description: row.description || "",
    status: row.status === "active" ? "active" : row.status === "completed" || row.status === "archived" ? "completed" : "planning",
    createdAt: row.created_at, syncStatus: "synced",
  };
}
function dbStatus(status: EventRecord["status"]) {
  return status === "active" ? "active" : status === "completed" ? "completed" : "draft";
}
function slugify(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "event";
}

export default function EventManager() {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [activeId, setActiveId] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [venue, setVenue] = useState("");
  const [category, setCategory] = useState("corporate");
  const [description, setDescription] = useState("");
  const [syncMessage, setSyncMessage] = useState("Memuat workspace...");
  const [syncBusy, setSyncBusy] = useState(false);

  function persist(next: EventRecord[]) {
    setEvents(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  async function syncPending(records: EventRecord[]) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !navigator.onLine) return records;
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return records;
    let result = [...records];
    for (const item of records.filter((record) => record.syncStatus === "pending")) {
      const row = {
        id: item.id, slug: `${slugify(item.name)}-${item.id.slice(0, 8)}`, name: item.name,
        event_type: item.category, description: item.description || null, status: dbStatus(item.status),
        event_date: item.eventDate || null, venue: item.venue || null, created_by: user.id,
      };
      const { data: existing, error: lookupError } = await supabase.from("eei_events").select("id").eq("id", item.id).maybeSingle();
      if (lookupError) continue;
      const write = existing
        ? await supabase.from("eei_events").update({ name: row.name, event_type: row.event_type, description: row.description, status: row.status, event_date: row.event_date, venue: row.venue }).eq("id", item.id)
        : await supabase.from("eei_events").insert(row);
      if (!write.error) result = result.map((record) => record.id === item.id ? { ...record, syncStatus: "synced" } : record);
    }
    return result;
  }

  async function loadWorkspace() {
    let local: EventRecord[] = [];
    try { local = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]") as EventRecord[]; } catch { local = []; }
    setEvents(local);
    setActiveId(localStorage.getItem(ACTIVE_KEY) || "");
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !navigator.onLine) {
      setSyncMessage("Offline · perubahan disimpan di perangkat ini");
      setHydrated(true);
      return;
    }
    setSyncBusy(true);
    try {
      const syncedLocal = await syncPending(local);
      const { data, error } = await supabase.from("eei_events")
        .select("id,name,event_date,venue,event_type,description,status,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const remoteRows = (data || []) as RemoteEvent[];
      const remote: EventRecord[] = remoteRows.map((row: RemoteEvent) => mapRemote(row));
      const remoteIds = new Set<string>(remote.map((item: EventRecord) => item.id));
      const pending = syncedLocal.filter((item) => item.syncStatus === "pending" && !remoteIds.has(item.id));
      const merged = [...pending, ...remote];
      persist(merged);
      setSyncMessage("Tersinkron ke Supabase");
    } catch (error) {
      setSyncMessage(error instanceof Error ? `Sinkronisasi tertunda: ${error.message}` : "Sinkronisasi tertunda");
    } finally {
      setSyncBusy(false);
      setHydrated(true);
    }
  }

  useEffect(() => {
    void loadWorkspace();
    const onOnline = () => void loadWorkspace();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
    else localStorage.removeItem(ACTIVE_KEY);
  }, [activeId, hydrated]);

  const visibleEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((event) => !q || [event.name, event.venue, event.category].some((value) => value.toLowerCase().includes(q)));
  }, [events, search]);
  const activeEvent = events.find((event) => event.id === activeId);

  async function createEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim() || !eventDate) return;
    const record: EventRecord = {
      id: crypto.randomUUID(), name: name.trim(), eventDate, venue: venue.trim(), category,
      description: description.trim(), status: "planning", createdAt: new Date().toISOString(), syncStatus: "pending",
    };
    const next = [record, ...events];
    persist(next);
    setActiveId(record.id);
    setName(""); setEventDate(""); setVenue(""); setCategory("corporate"); setDescription(""); setShowForm(false);
    setSyncMessage("Event tersimpan lokal · menunggu sinkronisasi");
    const synced = await syncPending(next);
    persist(synced);
    setSyncMessage(synced.find((item) => item.id === record.id)?.syncStatus === "synced" ? "Event berhasil disimpan ke Supabase" : "Event aman tersimpan lokal · sinkronisasi akan dicoba kembali");
  }

  async function setStatus(id: string, status: EventRecord["status"]) {
    const next = events.map((event) => event.id === id ? { ...event, status, syncStatus: "pending" as const } : event);
    persist(next);
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !navigator.onLine) { setSyncMessage("Status disimpan lokal · menunggu koneksi"); return; }
    const { error } = await supabase.from("eei_events").update({ status: dbStatus(status) }).eq("id", id);
    if (error) { setSyncMessage(`Status lokal tersimpan · sync gagal: ${error.message}`); return; }
    persist(next.map((item) => item.id === id ? { ...item, syncStatus: "synced" } : item));
    setSyncMessage("Status event tersinkron");
  }

  return (
    <div className="mt-8">
      <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[.035] p-5 md:flex-row md:items-center md:justify-between">
        <div><p className="text-xs uppercase tracking-[.2em] text-slate-500">Workspace</p><h2 className="mt-2 text-xl font-semibold">Daftar kegiatan</h2><p className="mt-1 text-sm text-slate-400">Setiap event memiliki ruang kerja dan akses terpisah.</p></div>
        <button onClick={() => setShowForm((value) => !value)} className="rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-300">{showForm ? "Tutup formulir" : "+ Buat event"}</button>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>{syncMessage}</span><button onClick={() => void loadWorkspace()} disabled={syncBusy} className="rounded-lg border border-white/10 px-3 py-2 text-slate-300 disabled:opacity-50">{syncBusy ? "Sinkronisasi..." : "↻ Sinkronkan"}</button></div>
      {showForm && <form onSubmit={createEvent} className="mt-4 grid gap-4 rounded-2xl border border-cyan-400/20 bg-cyan-400/[.04] p-5 md:grid-cols-2">
        <div className="md:col-span-2"><h3 className="text-lg font-semibold">Event baru</h3><p className="mt-1 text-sm text-slate-400">Disimpan lokal terlebih dahulu, lalu disinkronkan ke database.</p></div>
        <label className="text-sm text-slate-300">Nama kegiatan *<input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Employee Gathering 2027" className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400" /></label>
        <label className="text-sm text-slate-300">Tanggal kegiatan *<input required type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400" /></label>
        <label className="text-sm text-slate-300">Lokasi<input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Lokasi / venue" className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400" /></label>
        <label className="text-sm text-slate-300">Template kegiatan<select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400">{templates.map((template) => <option key={template.value} value={template.value}>{template.label}</option>)}</select></label>
        <label className="text-sm text-slate-300 md:col-span-2">Catatan<textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Deskripsi singkat dan kebutuhan kegiatan" className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400" /></label>
        <div className="flex flex-wrap gap-3 md:col-span-2"><button type="submit" className="rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950">Simpan event</button><button type="button" onClick={() => setShowForm(false)} className="rounded-xl border border-white/15 px-5 py-3 text-sm text-slate-300">Batal</button></div>
      </form>}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama event, lokasi, atau kategori..." className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[.035] px-4 py-3 text-sm text-white outline-none focus:border-cyan-400" /><div className="rounded-xl border border-white/10 px-4 py-3 text-sm text-slate-400">{events.length} event tersimpan</div></div>
      {activeEvent && <section className="mt-5 rounded-2xl border border-emerald-400/25 bg-emerald-400/[.06] p-5"><p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-300">Workspace terpilih</p><div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="text-xl font-semibold">{activeEvent.name}</h3><p className="mt-1 text-sm text-slate-400">{activeEvent.eventDate} · {activeEvent.venue || "Lokasi belum ditentukan"}</p></div><div className="flex flex-wrap gap-2"><a href={`/events/members?event=${activeEvent.id}`} className="rounded-xl border border-white/15 px-4 py-3 text-center text-sm text-slate-300 hover:bg-white/5">Kelola anggota</a><a href="/control-room" className="rounded-xl border border-emerald-300/30 px-4 py-3 text-center text-sm font-medium text-emerald-200 hover:bg-emerald-300/10">Buka Control Room →</a></div></div></section>}
      {!hydrated ? <div className="mt-8 text-sm text-slate-500">Memuat data...</div> : visibleEvents.length === 0 ? <div className="mt-5 rounded-2xl border border-dashed border-white/15 p-10 text-center"><div className="text-3xl">▧</div><h3 className="mt-3 text-lg font-semibold">{events.length ? "Event tidak ditemukan" : "Belum ada event"}</h3><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">{events.length ? "Coba kata kunci pencarian lain." : "Mulai dengan membuat event pertama."}</p></div> : <div className="mt-5 grid gap-4 md:grid-cols-2">
        {visibleEvents.map((event) => <article key={event.id} className={`rounded-2xl border p-5 transition ${activeId === event.id ? "border-cyan-400/40 bg-cyan-400/[.05]" : "border-white/10 bg-white/[.025]"}`}>
          <div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-[.15em] text-cyan-400">{templates.find((t) => t.value === event.category)?.label || "Event"}</p><h3 className="mt-2 text-lg font-semibold">{event.name}</h3></div><span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300">{statusLabel[event.status]}</span></div>
          <p className="mt-3 text-sm text-slate-400">{event.eventDate} · {event.venue || "Lokasi belum ditentukan"}</p>{event.description && <p className="mt-3 line-clamp-2 text-sm leading-6 text-slate-500">{event.description}</p>}
          <div className="mt-5 flex flex-wrap items-center gap-2"><button onClick={() => setActiveId(event.id)} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-medium hover:bg-white/15">{activeId === event.id ? "Workspace aktif" : "Pilih event"}</button><select aria-label={`Status ${event.name}`} value={event.status} onChange={(e) => void setStatus(event.id, e.target.value as EventRecord["status"])} className="rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-slate-300"><option value="planning">Perencanaan</option><option value="active">Berlangsung</option><option value="completed">Selesai</option></select><span className={`ml-auto text-[10px] uppercase tracking-wider ${event.syncStatus === "synced" ? "text-emerald-400" : "text-amber-300"}`}>{event.syncStatus === "synced" ? "Synced" : "Pending sync"}</span></div>
        </article>)}
      </div>}
    </div>
  );
}
