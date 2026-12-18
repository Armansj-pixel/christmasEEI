const modules = [
  { title: "Event Manager", detail: "Buat acara, atur konfigurasi, dan buka arsip.", href: "/events", tag: "CORE" },
  { title: "Control Room", detail: "Kendalikan rundown, panggung, dan multimedia.", href: "/control-room", tag: "OPERATIONS" },
  { title: "Event Display", detail: "Tampilan fullscreen untuk monitor atau proyektor.", href: "/event-display", tag: "OUTPUT" },
  { title: "Multimedia Center", detail: "Video, musik, presentasi, dan live performance.", href: "/multimedia", tag: "MEDIA" },
  { title: "Live Broadcast", detail: "Kamera HP dan HDMI capture card hingga 1080p.", href: "/live", tag: "LIVE" },
  { title: "Event Archive", detail: "Riwayat kegiatan dan laporan pelaksanaan.", href: "/archive", tag: "RECORDS" },
];

export default function HomePage() {
  return <main className="min-h-screen px-5 py-8 md:px-10 md:py-12">
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-col gap-5 border-b border-white/10 pb-8 md:flex-row md:items-end md:justify-between">
        <div><p className="text-xs font-semibold tracking-[.28em] text-cyan-400">ELSEWEDY ELECTRIC INDONESIA</p><h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-5xl">Event Control Center</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">Satu pusat kendali untuk perencanaan, operasional, multimedia, dan dokumentasi acara perusahaan.</p></div>
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-300">Platform internal · Operations workspace</div>
      </header>
      <section className="mt-9 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {modules.map((item) => <a key={item.href} href={item.href} className="group rounded-2xl border border-white/10 bg-white/[.035] p-5 transition hover:border-cyan-400/40 hover:bg-white/[.06]">
          <div className="flex items-center justify-between"><span className="text-[10px] font-bold tracking-[.2em] text-cyan-400">{item.tag}</span><span className="text-slate-500 transition group-hover:translate-x-1 group-hover:text-cyan-300">↗</span></div>
          <h2 className="mt-5 text-xl font-semibold">{item.title}</h2><p className="mt-2 text-sm leading-6 text-slate-400">{item.detail}</p>
        </a>)}
      </section>
      <footer className="mt-12 flex flex-col gap-2 border-t border-white/10 pt-5 text-xs text-slate-500 md:flex-row md:justify-between"><span>© Elsewedy Electric Indonesia</span><span>Developed by Carlo Tech</span></footer>
    </div>
  </main>;
}
