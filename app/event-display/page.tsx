"use client";

import { useEffect, useRef, useState } from "react";
import { getEventMedia } from "@/lib/media-store";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type DisplayState = { eventId?: string; eventName?: string; cueId?: string; cueTitle?: string; cueKind?: string; notes?: string; mediaId?: string; mediaPath?: string; liveSessionId?: string; liveToken?: string; updatedAt?: string };
const DISPLAY_KEY = "eei_event_center_display_state_v1";

export default function EventDisplayPage() {
  const [display, setDisplay] = useState<DisplayState>({});
  const [connected, setConnected] = useState(false);
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState("");
  const [connectionLabel, setConnectionLabel] = useState("Connecting");
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);
  const [liveStatus, setLiveStatus] = useState("Menunggu video...");
  const liveVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("event") || "";
    const read = () => {
      try {
        const value = JSON.parse(localStorage.getItem(DISPLAY_KEY) || "{}") as DisplayState;
        if (!id || value.eventId === id) setDisplay(value);
      } catch { setDisplay({}); }
    };
    read();
    const onStorage = (event: StorageEvent) => { if (event.key === DISPLAY_KEY) read(); };
    window.addEventListener("storage", onStorage);
    let broadcast: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      broadcast = new BroadcastChannel("eei-event-display");
      broadcast.onmessage = (event: MessageEvent<DisplayState>) => {
        if (!id || event.data?.eventId === id) setDisplay(event.data || {});
      };
    }

    const supabase = getSupabaseBrowserClient();
    let realtime: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let cancelled = false;
    if (supabase && id) {
      void supabase.from("eei_event_display_state").select("payload").eq("event_id", id).maybeSingle().then((result: { data: { payload: unknown } | null; error: { message: string } | null }) => {
        if (cancelled) return;
        if (result.data?.payload) setDisplay(result.data.payload as DisplayState);
        setConnected(!result.error);
        setConnectionLabel(result.error ? "Local display" : "Supabase Realtime");
      });
      realtime = supabase.channel(`eei-display-${id}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "eei_event_display_state", filter: `event_id=eq.${id}` }, (change: any) => {
          const payload = (change.new as { payload?: DisplayState }).payload || {};
          setDisplay(payload);
          setConnected(true);
          setConnectionLabel("Supabase Realtime");
        }).subscribe((status: string) => {
          if (status === "SUBSCRIBED") { setConnected(true); setConnectionLabel("Supabase Realtime"); }
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { setConnected(false); setConnectionLabel("Reconnecting"); }
        });
    } else {
      setConnected(true);
      setConnectionLabel("Local browser");
    }

    return () => {
      cancelled = true;
      window.removeEventListener("storage", onStorage);
      broadcast?.close();
      if (realtime && supabase) void supabase.removeChannel(realtime);
    };
  }, []);

  useEffect(() => {
    if (liveVideoRef.current) liveVideoRef.current.srcObject = liveStream;
  }, [liveStream]);

  useEffect(() => {
    if (!display.liveSessionId || !display.liveToken) { setLiveStream(null); return; }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    let cancelled = false;
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let peer: RTCPeerConnection | null = null;
    const pending: RTCIceCandidateInit[] = [];
    async function connect() {
      try {
        const response = await fetch(`/api/turn-credentials?event=${encodeURIComponent(display.eventId || "")}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Konfigurasi jaringan tidak tersedia.");
        const { iceServers } = await response.json() as { iceServers: RTCIceServer[] };
        peer = new RTCPeerConnection({ iceServers });
        peer.ontrack = (event) => { if (!cancelled) { setLiveStream(event.streams[0] || new MediaStream([event.track])); setLiveStatus("Live"); } };
        peer.onconnectionstatechange = () => { if (!cancelled) setLiveStatus(`WebRTC: ${peer?.connectionState || "closed"}`); };
        const topic = `eei-display-${display.liveSessionId}-${display.liveToken}`;
        channel = supabase.channel(topic, { config: { broadcast: { self: false } } });
        channel.on("broadcast", { event: "display-signal" }, async ({ payload }: { payload: unknown }) => {
          const signal = payload as { type: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
          try {
            if (signal.type === "answer" && signal.sdp && peer) {
              await peer.setRemoteDescription(signal.sdp);
              for (const candidate of pending) await peer.addIceCandidate(candidate);
              pending.length = 0;
            } else if (signal.type === "candidate" && signal.candidate && peer) {
              if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate);
              else pending.push(signal.candidate);
            }
          } catch { if (!cancelled) setLiveStatus("Negosiasi video gagal"); }
        });
        peer.onicecandidate = (event) => {
          if (event.candidate && channel) void channel.send({ type: "broadcast", event: "display-signal", payload: { type: "candidate", candidate: event.candidate.toJSON() } });
        };
        await new Promise<void>((resolve, reject) => channel?.subscribe((status: string) => {
          if (status === "SUBSCRIBED") resolve();
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error("Kanal live belum tersedia."));
        }));
        if (cancelled || !peer || !channel || peer.signalingState === "closed" as RTCSignalingState || peer.connectionState === "closed" as RTCPeerConnectionState) return;
        const offer = await peer.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
        if (cancelled || peer.signalingState === "closed" || peer.connectionState === "closed") return;
        await peer.setLocalDescription(offer);
        if (cancelled || peer.signalingState === "closed" || peer.connectionState === "closed") return;
        await channel.send({ type: "broadcast", event: "display-signal", payload: { type: "offer", sdp: peer.localDescription || offer } });
        setLiveStatus("Menghubungkan live feed...");
      } catch (error) { if (!cancelled) setLiveStatus(error instanceof Error ? `Live connection: ${error.message}` : "Gagal menerima live feed"); }
    }
    void connect();
    return () => {
      cancelled = true;
      peer?.close();
      if (channel) void supabase.removeChannel(channel);
      setLiveStream(null);
    };
  }, [display.liveSessionId, display.liveToken]);

  useEffect(() => {
    let url = "";
    let cancelled = false;
    setMediaUrl("");
    setMediaType("");
    if (display.mediaPath) {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      supabase.storage.from("eei-event-media").createSignedUrl(display.mediaPath, 3600).then((result: { data: { signedUrl: string } | null; error: { message: string } | null }) => {
        if (!result.error && result.data && !cancelled) {
          url = result.data.signedUrl;
          setMediaUrl(url);
          const extension = display.mediaPath?.split(".").pop()?.toLowerCase();
          setMediaType(extension === "mp4" || extension === "webm" || extension === "mov" ? "video/mp4" : "audio/mpeg");
        }
      }).catch(() => setMediaUrl(""));
    } else if (display.mediaId) {
      getEventMedia(display.mediaId).then((record) => {
        if (!record || cancelled) return;
        url = URL.createObjectURL(record.blob);
        setMediaUrl(url);
        setMediaType(record.type);
      }).catch(() => setMediaUrl(""));
    }
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [display.mediaId, display.mediaPath]);

  const hasCue = Boolean(display.cueTitle);
  const isVideo = display.cueKind === "video";
  const isAudio = display.cueKind === "audio";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#05090d] px-6 py-10 text-center">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(8,145,178,0.13),_transparent_55%)]" />
      <div className="relative z-10 w-full max-w-6xl">
        <div className="flex items-center justify-center gap-3"><span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-400" : "bg-amber-400"}`} /><p className="text-[10px] font-semibold tracking-[.35em] text-cyan-400 md:text-xs">ELSEWEDY ELECTRIC INDONESIA</p></div>
        {display.eventName && <p className="mt-8 text-sm font-medium tracking-wide text-slate-400 md:text-lg">{display.eventName}</p>}
        {hasCue ? <>
          {display.cueKind === "live" ? <section className="mx-auto mt-8 w-full max-w-6xl"><p className="mb-4 text-xs font-semibold uppercase tracking-[.25em] text-rose-400">LIVE BROADCAST · {liveStatus}</p><video ref={liveVideoRef} autoPlay playsInline controls className="max-h-[78vh] w-full rounded-xl bg-black shadow-2xl" /></section> : display.mediaId || display.mediaPath ? <section className="mx-auto mt-8 w-full max-w-5xl"><p className="mb-4 text-sm text-slate-300">{display.cueTitle}</p>{mediaUrl && mediaType.startsWith("video/") ? <video key={display.mediaId || display.mediaPath} src={mediaUrl} controls autoPlay playsInline className="max-h-[75vh] w-full rounded-xl bg-black shadow-2xl" /> : mediaUrl && mediaType.startsWith("audio/") ? <div className="rounded-2xl border border-white/10 bg-white/[.04] p-8"><div className="mb-6 text-6xl text-cyan-300">♫</div><audio key={display.mediaId} src={mediaUrl} controls autoPlay className="mx-auto w-full max-w-2xl" /></div> : <div className="rounded-xl border border-white/10 bg-white/[.04] p-10 text-sm text-slate-400">Media ini tersimpan di perangkat Control Room. Upload lintas perangkat belum tersedia.</div>}</section> : <>
            <p className="mt-12 text-xs font-semibold uppercase tracking-[.3em] text-cyan-400">{display.cueKind === "announcement" ? "ANNOUNCEMENT" : display.cueKind === "break" ? "BREAK" : isVideo ? "VIDEO PRESENTATION" : isAudio ? "AUDIO" : "ON STAGE"}</p>
            <h1 className="mx-auto mt-6 max-w-5xl break-words text-4xl font-semibold leading-tight tracking-tight text-white md:text-6xl lg:text-7xl">{display.cueTitle}</h1>
            {display.notes && <p className="mx-auto mt-8 max-w-3xl text-lg leading-8 text-slate-400 md:text-2xl">{display.notes}</p>}
          </>}
        </> : <><h1 className="mt-14 text-4xl font-semibold tracking-tight text-white md:text-7xl">EVENT DISPLAY</h1><p className="mt-5 text-base text-slate-400 md:text-xl">Menunggu cue dari Control Room</p></>}
        <div className="mt-12 flex flex-wrap items-center justify-center gap-3 text-[10px] uppercase tracking-[.18em] text-slate-600"><span>{connectionLabel}</span><span>·</span><span>Event Control Center</span></div>
      </div>
      <button onClick={() => document.documentElement.requestFullscreen?.()} className="absolute bottom-5 right-5 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-500 hover:bg-white/5 hover:text-white">Fullscreen ⛶</button>
    </main>
  );
}
