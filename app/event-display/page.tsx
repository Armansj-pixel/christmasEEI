"use client";

import { useEffect, useState } from "react";

type DisplayState = { eventId?: string; eventName?: string; cueId?: string; cueTitle?: string; cueKind?: string; notes?: string; updatedAt?: string };
const DISPLAY_KEY = "eei_event_center_display_state_v1";

export default function EventDisplayPage() {
  const [display, setDisplay] = useState<DisplayState>({});
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const read = () => {
      try { setDisplay(JSON.parse(localStorage.getItem(DISPLAY_KEY) || "{}") as DisplayState); } catch { setDisplay({}); }
    };
    read();
    const onStorage = (event: StorageEvent) => { if (event.key === DISPLAY_KEY) read(); };
    window.addEventListener("storage", onStorage);
    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel("eei-event-display");
      channel.onmessage = (event: MessageEvent<DisplayState>) => setDisplay(event.data || {});
    }
    setConnected(true);
    return () => { window.removeEventListener("storage", onStorage); channel?.close(); };
  }, []);

  const hasCue = Boolean(display.cueTitle);
  const isVideo = display.cueKind === "video";
  const isAudio = display.cueKind === "audio";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#05090d] px-6 py-10 text-center">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(8,145,178,0.13),_transparent_55%)]" />
      <div className="relative z-10 w-full max-w-6xl">
        <div className="flex items-center justify-center gap-3"><span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,.8)]" /><p className="text-[10px] font-semibold tracking-[.35em] text-cyan-400 md:text-xs">ELSEWEDY ELECTRIC INDONESIA</p></div>
        {display.eventName && <p className="mt-8 text-sm font-medium tracking-wide text-slate-400 md:text-lg">{display.eventName}</p>}
        {hasCue ? <>
          <p className="mt-12 text-xs font-semibold uppercase tracking-[.3em] text-cyan-400">{display.cueKind === "announcement" ? "ANNOUNCEMENT" : display.cueKind === "break" ? "BREAK" : isVideo ? "VIDEO PRESENTATION" : isAudio ? "AUDIO" : "ON STAGE"}</p>
          <h1 className="mx-auto mt-6 max-w-5xl break-words text-4xl font-semibold leading-tight tracking-tight text-white md:text-6xl lg:text-7xl">{display.cueTitle}</h1>
          {display.notes && <p className="mx-auto mt-8 max-w-3xl text-lg leading-8 text-slate-400 md:text-2xl">{display.notes}</p>}
        </> : <>
          <h1 className="mt-14 text-4xl font-semibold tracking-tight text-white md:text-7xl">EVENT DISPLAY</h1>
          <p className="mt-5 text-base text-slate-400 md:text-xl">Menunggu cue dari Control Room</p>
        </>}
        <div className="mt-16 flex flex-wrap items-center justify-center gap-3 text-[10px] uppercase tracking-[.18em] text-slate-600"><span>{connected ? "Display connected" : "Connecting"}</span><span>·</span><span>Event Control Center</span></div>
      </div>
      <button onClick={() => document.documentElement.requestFullscreen?.()} className="absolute bottom-5 right-5 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-500 hover:bg-white/5 hover:text-white">Fullscreen ⛶</button>
    </main>
  );
}
