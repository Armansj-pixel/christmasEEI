import EventManager from "./event-manager";

export default function EventsPage() {
  return (
    <main className="min-h-screen p-6 md:p-10">
      <div className="mx-auto max-w-5xl">
        <a href="/" className="text-sm text-cyan-400">← Dashboard</a>
        <header className="mt-8 border-b border-white/10 pb-6">
          <p className="text-xs font-semibold tracking-[.2em] text-cyan-400">EVENT OPERATIONS</p>
          <h1 className="mt-3 text-3xl font-semibold">Event Manager</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Kelola setiap kegiatan dalam workspace terpisah. Pilih event untuk menyiapkan rundown, multimedia, dan tampilan panggung.</p>
        </header>
        <EventManager />
      </div>
    </main>
  );
}
