"use client";

import { useEffect, useMemo, useState } from "react";

type EventRecord = {
  id: string;
  name: string;
  eventDate: string;
  venue: string;
  category: string;
  description: string;
  status: "planning" | "active" | "completed";
  createdAt: string;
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

const statusLabel: Record<EventRecord["status"], string> = {
  planning: "Perencanaan",
  active: "Berlangsung",
  completed: "Selesai",
};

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

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const selected = localStorage.getItem(ACTIVE_KEY) || "";
      if (saved) setEvents(JSON.parse(saved) as EventRecord[]);
      setActiveId(selected);
    } catch {
      setEvents([]);
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
    if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
    else localStorage.removeItem(ACTIVE_KEY);
  }, [events, activeId, hydrated]);

  const visibleEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((event) =>
      !q || [event.name, event.venue, event.category].some((value) => value.toLowerCase().includes(q))
    );
  }, [events, search]);

  const activeEvent = events.find((event) => event.id === activeId);

  function createEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim() || !eventDate) return;
    const event: EventRecord = {
      id: crypto.randomUUID(),
      name: name.trim(),
      eventDate,
      venue: venue.trim(),
      category,
      description: description.trim(),
      status: "planning",
      createdAt: new Date().toISOString(),
    };
    setEvents((current) => [event, ...current]);
    setActiveId(event.id);
    setName("");
    setEventDate("");
    setVenue("");
    setCategory("corporate");
    setDescription("");
    setShowForm(false);
  }

  function setStatus(id: string, status: EventRecord["status"]) {
    setEvents((current) => current.map((event) => event.id === id ? { ...event, status } : event));
  }

  return (
    <div className="mt-8">
      <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[.035] p-5 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[.2em] text-slate-500">Workspace</p>
          <h2 className="mt-2 text-xl font-semibold">Daftar kegiatan</h2>
          <p className="mt-1 text-sm text-slate-400">Buat dan pilih workspace untuk setiap kegiatan.</p>
        </div>
        <button onClick={() => setShowForm((value) => !value)} className="rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-300">
          {showForm ? "Tutup formulir" : "+ Buat event"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={createEvent} className="mt-4 grid gap-4 rounded-2xl border border-cyan-400/20 bg-cyan-400/[.04] p-5 md:grid-cols-2">
          <div className="md:col-span-2"><h3 className="text-lg font-semibold">Event baru</h3><p className="mt-1 text-sm text-slate-400">Data ini disimpan sebagai draft lokal di browser pada tahap awal.</p></div>
          <label className="text-sm text-slate-300">Nama kegiatan *
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Employee Gathering 2027" className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400" />
          </label>
          <label className="text-sm text-slate-300">Tanggal kegiatan *
            <input required type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400" />
          </label>
          <label className="text-sm text-slate-300">Lokasi
            <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Lokasi / venue" className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400" />
          </label>
          <label className="text-sm text-slate-300">Template kegiatan
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400">
              {templates.map((template) => <option key={template.value} value={template.value}>{template.label}</option>)}
            </select>
          </label>
          <label className="text-sm text-slate-300 md:col-span-2">Catatan
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Deskripsi singkat dan kebutuhan kegiatan" className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-white outline-none focus:border-cyan-400" />
          </label>
          <div className="flex flex-wrap gap-3 md:col-span-2"><button type="submit" className="rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950">Simpan event</button><button type="button" onClick={() => setShowForm(false)} className="rounded-xl border border-white/15 px-5 py-3 text-sm text-slate-300">Batal</button></div>
        </form>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama event, lokasi, atau kategori..." className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[.035] px-4 py-3 text-sm text-white outline-none focus:border-cyan-400" />
        <div className="rounded-xl border border-white/10 px-4 py-3 text-sm text-slate-400">{events.length} event tersimpan</div>
      </div>

      {activeEvent && (
        <section className="mt-5 rounded-2xl border border-emerald-400/25 bg-emerald-400/[.06] p-5">
          <p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-300">Workspace terpilih</p>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h3 className="text-xl font-semibold">{activeEvent.name}</h3><p className="mt-1 text-sm text-slate-400">{activeEvent.eventDate} · {activeEvent.venue || "Lokasi belum ditentukan"}</p></div>
            <a href="/control-room" className="rounded-xl border border-emerald-300/30 px-4 py-3 text-center text-sm font-medium text-emerald-200 hover:bg-emerald-300/10">Buka Control Room →</a>
          </div>
        </section>
      )}

      {!hydrated ? <div className="mt-8 text-sm text-slate-500">Memuat data lokal...</div> : visibleEvents.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-dashed border-white/15 p-10 text-center">
          <div className="text-3xl">▧</div><h3 className="mt-3 text-lg font-semibold">{events.length ? "Event tidak ditemukan" : "Belum ada event"}</h3>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">{events.length ? "Coba kata kunci pencarian lain." : "Mulai dengan membuat event pertama. Setiap event akan memiliki workspace operasionalnya sendiri."}</p>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {visibleEvents.map((event) => (
            <article key={event.id} className={`rounded-2xl border p-5 transition ${activeId === event.id ? "border-cyan-400/40 bg-cyan-400/[.05]" : "border-white/10 bg-white/[.025]"}`}>
              <div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-[.15em] text-cyan-400">{templates.find((t) => t.value === event.category)?.label || "Event"}</p><h3 className="mt-2 text-lg font-semibold">{event.name}</h3></div><span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300">{statusLabel[event.status]}</span></div>
              <p className="mt-3 text-sm text-slate-400">{event.eventDate} · {event.venue || "Lokasi belum ditentukan"}</p>
              {event.description && <p className="mt-3 line-clamp-2 text-sm leading-6 text-slate-500">{event.description}</p>}
              <div className="mt-5 flex flex-wrap gap-2">
                <button onClick={() => setActiveId(event.id)} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-medium hover:bg-white/15">{activeId === event.id ? "Workspace aktif" : "Pilih event"}</button>
                <select aria-label={`Status ${event.name}`} value={event.status} onChange={(e) => setStatus(event.id, e.target.value as EventRecord["status"])} className="rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-slate-300">
                  <option value="planning">Perencanaan</option><option value="active">Berlangsung</option><option value="completed">Selesai</option>
                </select>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="mt-6 text-xs leading-5 text-slate-500">Catatan tahap pengembangan: penyimpanan saat ini hanya di browser/perangkat ini. Sinkronisasi akun dan database Supabase akan diaktifkan setelah skema serta kebijakan akses ditinjau dan disetujui.</p>
    </div>
  );
}
