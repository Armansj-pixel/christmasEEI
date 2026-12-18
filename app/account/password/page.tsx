"use client";

import { FormEvent, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function UpdatePasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 10) { setMessage("Password minimal 10 karakter."); return; }
    if (password !== confirm) { setMessage("Konfirmasi password tidak sama."); return; }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setMessage("Supabase belum dikonfigurasi."); return; }
    setBusy(true); setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setMessage("Password berhasil diperbarui. Mengalihkan ke dashboard...");
    window.setTimeout(() => window.location.assign("/"), 1200);
  }

  return <main className="flex min-h-screen items-center justify-center p-5"><section className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[.035] p-7"><p className="text-xs font-semibold tracking-[.22em] text-cyan-400">ACCOUNT SECURITY</p><h1 className="mt-4 text-2xl font-semibold">Buat password baru</h1><p className="mt-2 text-sm text-slate-400">Gunakan password yang kuat, minimal 10 karakter.</p>{message && <p role="status" className="mt-4 rounded-xl border border-white/10 bg-slate-950 p-3 text-sm text-slate-300">{message}</p>}<form onSubmit={update} className="mt-6 space-y-4"><label className="block text-sm text-slate-300">Password baru<input required minLength={10} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-cyan-400" /></label><label className="block text-sm text-slate-300">Ulangi password<input required minLength={10} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-cyan-400" /></label><button disabled={busy} className="w-full rounded-xl bg-cyan-400 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">{busy ? "Menyimpan..." : "Simpan password"}</button></form></section></main>;
}
