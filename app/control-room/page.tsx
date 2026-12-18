export default function ControlRoomPage() {
  return <main className="min-h-screen p-6 md:p-10"><div className="mx-auto max-w-6xl">
    <a href="/" className="text-sm text-cyan-400">← Event Control Center</a>
    <div className="mt-8 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs tracking-[.2em] text-cyan-400">OPERATIONS</p><h1 className="mt-2 text-3xl font-semibold">Control Room</h1><p className="mt-2 text-slate-400">Pusat kendali operator acara.</p></div><span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs text-amber-300">Menunggu event aktif</span></div>
    <div className="mt-8 grid gap-4 md:grid-cols-3">{[["Rundown","Urutan agenda dan cue panggung"],["Multimedia","Kontrol video, musik, dan presentasi"],["Live Broadcast","Preview kamera dan kontrol siaran"]].map(([a,b])=><section key={a} className="rounded-2xl border border-white/10 bg-white/[.035] p-5"><h2 className="font-semibold">{a}</h2><p className="mt-2 text-sm text-slate-400">{b}</p><p className="mt-5 text-xs text-slate-500">Modul disiapkan pada tahap berikutnya.</p></section>)}</div>
  </div></main>;
}
