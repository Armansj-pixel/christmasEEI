"use client";

import { FormEvent, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [nextPath, setNextPath] = useState("/");
  const [setupRequired, setSetupRequired] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNextPath(params.get("next") || "/");
    setSetupRequired(params.get("setup") === "supabase");
  }, []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setMessage("Konfigurasi Supabase belum tersedia. Tambahkan NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY pada Environment Variables Vercel.");
      setBusy(false);
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setMessage(error.message);
      setBusy(false);
      return;
    }
    window.location.assign(nextPath);
  }

  async function resetPassword() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setMessage("Konfigurasi Supabase belum tersedia."); return; }
    if (!email.trim()) { setMessage("Masukkan email terlebih dahulu untuk menerima tautan reset password."); return; }
    const redirectTo = `${window.location.origin}/auth/callback?next=/login`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    setMessage(error ? error.message : "Tautan reset password dikirim jika email terdaftar.");
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-10">
      <section className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[.035] p-7 shadow-2xl">
        <p className="text-xs font-semibold tracking-[.25em] text-cyan-400">ELSEWEDY ELECTRIC INDONESIA</p>
        <h1 className="mt-4 text-3xl font-semibold">Event Control Center</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">Masuk menggunakan akun internal yang telah diundang oleh administrator.</p>
        {setupRequired && <p className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs leading-5 text-amber-200">Konfigurasi Supabase belum terbaca pada deployment. Tambahkan URL project dan public anon/publishable key di Vercel, lalu redeploy.</p>}
        {message && <p role="status" className="mt-5 rounded-xl border border-white/10 bg-slate-950 p-3 text-sm text-slate-300">{message}</p>}
        <form onSubmit={signIn} className="mt-6 space-y-4">
          <label className="block text-sm text-slate-300">Email
            <input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-cyan-400" placeholder="nama@perusahaan.com" />
          </label>
          <label className="block text-sm text-slate-300">Password
            <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-cyan-400" placeholder="Password akun" />
          </label>
          <button disabled={busy} className="w-full rounded-xl bg-cyan-400 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">{busy ? "Memproses..." : "Masuk"}</button>
        </form>
        <button onClick={() => void resetPassword()} className="mt-4 w-full text-center text-xs text-slate-400 hover:text-cyan-300">Lupa password?</button>
        <p className="mt-8 border-t border-white/10 pt-5 text-xs leading-5 text-slate-500">Akses hanya untuk akun yang telah dibuat atau diundang melalui Supabase Auth. Pendaftaran publik tidak dibuka.</p>
      </section>
    </main>
  );
}
