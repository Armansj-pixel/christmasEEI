"use client";

import { FormEvent, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Member = { id: string; user_id: string; email: string | null; role: string; created_at: string };
type EventInfo = { id: string; name: string };

export default function EventMembersPage() {
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("operator");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [canManage, setCanManage] = useState(false);

  async function refresh(eventId: string) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
    const [{ data: eventData, error: eventError }, { data: memberData, error: memberError }, { data: { user } }] = await Promise.all([
      supabase.from("eei_events").select("id,name").eq("id", eventId).single(),
      supabase.from("eei_event_members").select("id,user_id,email,role,created_at").eq("event_id", eventId).order("created_at", { ascending: true }),
      supabase.auth.getUser(),
    ]);
    if (eventError) throw eventError;
    if (memberError) throw memberError;
    setEvent(eventData as EventInfo);
    setMembers((memberData || []) as Member[]);
    const current = (memberData || []).find((member: Member) => member.user_id === user?.id);
    setCanManage(Boolean(current && ["owner", "admin"].includes(current.role)));
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const eventId = new URLSearchParams(window.location.search).get("event") || localStorage.getItem("eei_event_center_active_event_v1") || "";
        if (!eventId) { setMessage("Pilih event dari Event Manager terlebih dahulu."); return; }
        await refresh(eventId);
        if (cancelled) return;
      } catch (error) { if (!cancelled) setMessage(error instanceof Error ? error.message : "Gagal memuat anggota event."); }
      finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  async function invite(eventForm: FormEvent<HTMLFormElement>) {
    eventForm.preventDefault();
    if (!event) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true); setMessage("");
    const { data, error } = await supabase.functions.invoke("invite-event-member", {
      body: { eventId: event.id, email: email.trim(), role, redirectTo: `${window.location.origin}/auth/callback?next=/` },
    });
    if (error || data?.error) setMessage(error?.message || data.error);
    else {
      setMessage(data.invitationSent ? `Undangan dikirim ke ${email.trim()}.` : `Akun ${email.trim()} sudah ditambahkan ke event.`);
      setEmail("");
      await refresh(event.id);
    }
    setBusy(false);
  }

  async function remove(member: Member) {
    if (!event || member.role === "owner" || !window.confirm(`Keluarkan ${member.email || member.user_id} dari event ini?`)) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error } = await supabase.from("eei_event_members").delete().eq("event_id", event.id).eq("user_id", member.user_id);
    if (error) setMessage(error.message);
    else { setMessage("Anggota berhasil dikeluarkan dari event."); await refresh(event.id); }
  }

  return <main className="min-h-screen p-5 md:p-10"><div className="mx-auto max-w-5xl">
    <a href="/events" className="text-sm text-cyan-400">← Event Manager</a>
    <header className="mt-8 border-b border-white/10 pb-6"><p className="text-xs font-semibold tracking-[.2em] text-cyan-400">ACCESS CONTROL</p><h1 className="mt-3 text-3xl font-semibold">Event Members</h1><p className="mt-2 text-sm text-slate-400">Kelola siapa yang dapat mengakses workspace event dan perannya.</p></header>
    {loading ? <p className="mt-8 text-sm text-slate-500">Memuat anggota...</p> : !event ? <p className="mt-8 text-sm text-amber-300">{message || "Event tidak ditemukan."}</p> : <>
      <section className="mt-6 rounded-2xl border border-cyan-400/20 bg-cyan-400/[.04] p-5"><p className="text-xs uppercase tracking-[.18em] text-cyan-300">Event aktif</p><h2 className="mt-2 text-xl font-semibold">{event.name}</h2><p className="mt-1 text-sm text-slate-400">{members.length} anggota terdaftar</p></section>
      {message && <p role="status" className="mt-4 rounded-xl border border-white/10 bg-white/[.035] p-3 text-sm text-slate-300">{message}</p>}
      {canManage ? <form onSubmit={invite} className="mt-6 grid gap-3 rounded-2xl border border-white/10 bg-white/[.025] p-5 md:grid-cols-[1fr_180px_auto]"><label className="text-xs text-slate-400">Email anggota<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@perusahaan.com" className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400" /></label><label className="text-xs text-slate-400">Peran<select value={role} onChange={(e) => setRole(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-3 text-sm text-white outline-none"><option value="admin">Admin</option><option value="producer">Producer</option><option value="operator">Operator</option><option value="viewer">Viewer</option></select></label><button disabled={busy} className="self-end rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950 disabled:opacity-50">{busy ? "Mengirim..." : "Undang anggota"}</button></form> : <p className="mt-6 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm text-amber-200">Akun Anda hanya memiliki akses anggota. Hanya Owner/Admin yang dapat mengelola anggota.</p>}
      <section className="mt-6 overflow-hidden rounded-2xl border border-white/10"><div className="border-b border-white/10 p-5"><h2 className="font-semibold">Daftar anggota</h2></div>{members.length ? <div className="divide-y divide-white/10">{members.map((member) => <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-sm font-medium text-white">{member.email || (member.role === "owner" ? "Event Owner" : member.user_id)}</p><p className="mt-1 text-xs text-slate-500">ID: {member.user_id}</p></div><div className="flex items-center gap-3"><span className="rounded-full border border-white/10 px-3 py-1 text-xs capitalize text-slate-300">{member.role}</span>{canManage && member.role !== "owner" && <button onClick={() => void remove(member)} className="text-xs text-rose-300 hover:text-rose-200">Keluarkan</button>}</div></div>)}</div> : <p className="p-6 text-sm text-slate-500">Belum ada anggota.</p>}</section>
    </>}
  </div></main>;
}
