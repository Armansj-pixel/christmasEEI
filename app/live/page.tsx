"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type EventInfo = { id: string; name: string };
type Signal = { type: "offer" | "answer" | "candidate"; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
const ACTIVE_KEY = "eei_event_center_active_event_v1";
const EVENTS_KEY = "eei_event_center_events_v1";

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}
async function hashToken(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, "0")).join("");
}

export default function LivePage() {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const phonePeerRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const displayPeerRef = useRef<RTCPeerConnection | null>(null);
  const phoneChannelRef = useRef<ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowserClient>>["channel"]> | null>(null);
  const displayChannelRef = useRef<ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowserClient>>["channel"]> | null>(null);
  const pendingPhoneCandidates = useRef<RTCIceCandidateInit[]>([]);
  const pendingDisplayCandidates = useRef<RTCIceCandidateInit[]>([]);
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [pairUrl, setPairUrl] = useState("");
  const [session, setSession] = useState<{ id: string; token: string } | null>(null);
  const [status, setStatus] = useState("Belum terhubung");
  const [error, setError] = useState("");
  const [includeAudio, setIncludeAudio] = useState(true);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [turnConfigured, setTurnConfigured] = useState(false);
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    try {
      const id = localStorage.getItem(ACTIVE_KEY) || "";
      const events = JSON.parse(localStorage.getItem(EVENTS_KEY) || "[]") as EventInfo[];
      setEvent(events.find((item) => item.id === id) || null);
    } catch { setEvent(null); }
  }, []);

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
  }, [localStream]);
  useEffect(() => {
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
  }, [remoteStream]);
  useEffect(() => () => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    phonePeerRef.current?.close();
    displayPeerRef.current?.close();
  }, []);

  async function getIceServers() {
    const response = await fetch(`/api/turn-credentials?event=${encodeURIComponent(event?.id || "")}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Gagal mengambil konfigurasi koneksi WebRTC.");
    const data = await response.json() as { iceServers: RTCIceServer[]; turnConfigured: boolean };
    setTurnConfigured(data.turnConfigured);
    return data.iceServers;
  }

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) { setError("Browser tidak mendukung akses kamera."); return; }
    const all = await navigator.mediaDevices.enumerateDevices();
    const cameras = all.filter((item) => item.kind === "videoinput");
    setDevices(cameras);
    if (!deviceId && cameras[0]) setDeviceId(cameras[0].deviceId);
  }

  async function startLocalPreview() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) { setError("Akses kamera membutuhkan HTTPS dan izin browser."); return; }
    try {
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      const stream = await navigator.mediaDevices.getUserMedia({ video: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } }, audio: includeAudio });
      localStreamRef.current = stream;
      setLocalStream(stream);
      const settings = stream.getVideoTracks()[0]?.getSettings();
      setStatus(settings?.width ? `Kamera lokal ${settings.width}×${settings.height} aktif` : "Kamera lokal aktif");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Tidak dapat mengakses kamera."); }
  }

  async function createPairing() {
    setError("");
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !event) { setError("Supabase atau event aktif belum tersedia."); return; }
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error("Sesi login tidak valid. Silakan masuk kembali.");
      const id = crypto.randomUUID();
      const token = randomToken();
      const tokenHash = await hashToken(token);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const { error: insertError } = await supabase.from("eei_camera_sessions").insert({ id, event_id: event.id, created_by: user.id, token_hash: tokenHash, expires_at: expiresAt });
      if (insertError) throw insertError;
      const iceServers = await getIceServers();
      const peer = new RTCPeerConnection({ iceServers });
      phonePeerRef.current = peer;
      pendingPhoneCandidates.current = [];
      peer.ontrack = (trackEvent) => {
        const stream = trackEvent.streams[0] || new MediaStream([trackEvent.track]);
        setRemoteStream(stream);
        setStatus("Kamera HP terhubung");
        void supabase.from("eei_camera_sessions").update({ status: "connected", connected_at: new Date().toISOString() }).eq("id", id);
      };
      peer.onconnectionstatechange = () => setStatus(`WebRTC: ${peer.connectionState}`);
      const topic = `eei-camera-${id}-${token}`;
      const channel = supabase.channel(topic, { config: { broadcast: { self: false } } });
      phoneChannelRef.current = channel;
      channel.on("broadcast", { event: "signal" }, async ({ payload }: { payload: unknown }) => {
        const signal = payload as Signal;
        try {
          if (signal.type === "offer" && signal.sdp) {
            await peer.setRemoteDescription(signal.sdp);
            for (const candidate of pendingPhoneCandidates.current) await peer.addIceCandidate(candidate);
            pendingPhoneCandidates.current = [];
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            await channel.send({ type: "broadcast", event: "signal", payload: { type: "answer", sdp: answer } satisfies Signal });
          } else if (signal.type === "candidate" && signal.candidate) {
            if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate);
            else pendingPhoneCandidates.current.push(signal.candidate);
          }
        } catch (reason) { setError(reason instanceof Error ? reason.message : "Negosiasi WebRTC gagal."); }
      });
      peer.onicecandidate = (event) => {
        if (event.candidate) void channel.send({ type: "broadcast", event: "signal", payload: { type: "candidate", candidate: event.candidate.toJSON() } satisfies Signal });
      };
      await new Promise<void>((resolve, reject) => {
        channel.subscribe((state: string) => {
          if (state === "SUBSCRIBED") resolve();
          if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") reject(new Error("Gagal membuka kanal pairing realtime."));
        });
      });
      setSession({ id, token });
      setPairUrl(`${window.location.origin}/live/phone?session=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`);
      setStatus("QR siap · tunggu kamera HP");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Gagal membuat sesi pairing."); }
  }

  async function startBroadcast() {
    const displayWindow = window.open("about:blank", "eei-event-display", "popup,width=1280,height=720");
    const sourceStream = remoteStream || localStream;
    if (!session || !sourceStream || !event) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    try {
      const iceServers = await getIceServers();
      const peer = new RTCPeerConnection({ iceServers });
      displayPeerRef.current = peer;
      pendingDisplayCandidates.current = [];
      sourceStream.getTracks().forEach((track) => peer.addTrack(track, sourceStream));
      const channel = supabase.channel(`eei-display-${session.id}-${session.token}`, { config: { broadcast: { self: false } } });
      displayChannelRef.current = channel;
      channel.on("broadcast", { event: "display-signal" }, async ({ payload }: { payload: unknown }) => {
        const signal = payload as Signal;
        try {
          if (signal.type === "offer" && signal.sdp) {
            await peer.setRemoteDescription(signal.sdp);
            for (const candidate of pendingDisplayCandidates.current) await peer.addIceCandidate(candidate);
            pendingDisplayCandidates.current = [];
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            await channel.send({ type: "broadcast", event: "display-signal", payload: { type: "answer", sdp: answer } satisfies Signal });
          } else if (signal.type === "candidate" && signal.candidate) {
            if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate);
            else pendingDisplayCandidates.current.push(signal.candidate);
          }
        } catch (reason) { setError(reason instanceof Error ? reason.message : "Koneksi layar gagal."); }
      });
      peer.onicecandidate = (iceEvent) => {
        if (iceEvent.candidate) void channel.send({ type: "broadcast", event: "display-signal", payload: { type: "candidate", candidate: iceEvent.candidate.toJSON() } satisfies Signal });
      };
      await new Promise<void>((resolve, reject) => channel.subscribe((state: string) => {
        if (state === "SUBSCRIBED") resolve();
        if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") reject(new Error("Gagal membuka kanal layar event."));
      }));
      const { data: { user } } = await supabase.auth.getUser();
      const payload = { eventId: event.id, eventName: event.name, cueId: session.id, cueTitle: "Live Broadcast", cueKind: "live", liveSessionId: session.id, liveToken: session.token, updatedAt: new Date().toISOString() };
      localStorage.setItem("eei_event_center_display_state_v1", JSON.stringify(payload));
      const { error: updateError } = await supabase.from("eei_event_display_state").update({ scene: "live", payload, revision: Date.now(), updated_by: user?.id }).eq("event_id", event.id);
      if (updateError) throw updateError;
      setIsLive(true);
      setStatus("LIVE · stream diteruskan ke Event Display");
      if (displayWindow) displayWindow.location.href = `/event-display?event=${encodeURIComponent(event.id)}`;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Gagal memulai siaran."); }
  }

  async function stopBroadcast() {
    const supabase = getSupabaseBrowserClient();
    if (supabase && event) {
      const { data: { user } } = await supabase.auth.getUser();
      await supabase.from("eei_event_display_state").update({ scene: "welcome", payload: { eventId: event.id, eventName: event.name }, revision: Date.now(), updated_by: user?.id }).eq("event_id", event.id);
    }
    if (displayChannelRef.current && supabase) await supabase.removeChannel(displayChannelRef.current);
    displayPeerRef.current?.close();
    displayPeerRef.current = null;
    displayChannelRef.current = null;
    setIsLive(false);
    setStatus("Siaran dihentikan");
  }

  async function stopPairing() {
    await stopBroadcast();
    const supabase = getSupabaseBrowserClient();
    if (phoneChannelRef.current && supabase) await supabase.removeChannel(phoneChannelRef.current);
    phonePeerRef.current?.close();
    phonePeerRef.current = null;
    phoneChannelRef.current = null;
    if (session && supabase) await supabase.from("eei_camera_sessions").update({ status: "revoked" }).eq("id", session.id);
    setSession(null); setPairUrl(""); setRemoteStream(null); setStatus("Pairing dihentikan");
  }

  return (
    <main className="min-h-screen p-5 md:p-10"><div className="mx-auto max-w-6xl">
      <a href="/" className="text-sm text-cyan-400">← Dashboard</a>
      <header className="mt-8 border-b border-white/10 pb-6"><p className="text-xs font-semibold tracking-[.2em] text-cyan-400">VIDEO OPERATIONS</p><h1 className="mt-3 text-3xl font-semibold">Live Broadcast</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Kamera HP wireless melalui WebRTC dan kamera profesional melalui HDMI capture card, dengan target 1080p Full HD.</p></header>
      {!event ? <section className="mt-8 rounded-2xl border border-dashed border-white/15 p-10 text-center"><h2 className="text-xl font-semibold">Pilih event terlebih dahulu</h2><a href="/events" className="mt-5 inline-flex rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950">Buka Event Manager</a></section> : <>
        <section className="mt-6 rounded-2xl border border-cyan-400/20 bg-cyan-400/[.04] p-5"><p className="text-xs uppercase tracking-[.18em] text-cyan-300">Event aktif</p><h2 className="mt-2 text-xl font-semibold">{event.name}</h2><p className="mt-1 text-xs text-slate-400">Sesi pairing berlaku 10 menit dan hanya untuk anggota event.</p></section>
        <div className="mt-6 grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
          <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Camera Monitor</h2><p className="mt-1 text-xs text-slate-500">{status}</p></div><span className={`rounded-full border px-3 py-2 text-xs ${remoteStream ? "border-emerald-400/20 text-emerald-300" : "border-white/10 text-slate-400"}`}>{remoteStream ? "HP Connected" : "Standby"}</span></div>
            <div className="mt-4 grid gap-3 md:grid-cols-2"><div><p className="mb-2 text-xs text-slate-400">Kamera lokal / HDMI input</p><div className="flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-black">{localStream ? <video ref={localVideoRef} autoPlay muted playsInline className="h-full w-full object-contain" /> : <span className="text-xs text-slate-600">Preview lokal belum aktif</span>}</div><select value={deviceId} onFocus={() => void refreshDevices()} onChange={(e) => setDeviceId(e.target.value)} className="mt-3 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-slate-300"><option value="">Default camera</option>{devices.map((item, index) => <option key={item.deviceId} value={item.deviceId}>{item.label || `Camera input ${index + 1}`}</option>)}</select><button onClick={() => void startLocalPreview()} className="mt-2 w-full rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">Start local / HDMI preview</button></div><div><p className="mb-2 text-xs text-slate-400">Kamera HP wireless</p><div className="flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-black">{remoteStream ? <video ref={remoteVideoRef} autoPlay muted playsInline className="h-full w-full object-contain" /> : <span className="text-xs text-slate-600">Menunggu kamera HP</span>}</div><p className="mt-3 text-xs text-slate-500">Input HDMI capture card UVC akan tampil sebagai kamera lokal di browser.</p></div></div>
            <label className="mt-4 flex items-center gap-2 text-xs text-slate-400"><input type="checkbox" checked={includeAudio} onChange={(e) => setIncludeAudio(e.target.checked)} /> Sertakan mikrofon pada preview lokal</label>
            {error && <p role="alert" className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
            <div className="mt-5 flex flex-wrap gap-2"><button onClick={() => void createPairing()} disabled={!!session} className="rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-40">Buat QR Pairing HP</button><button onClick={() => void startBroadcast()} disabled={(!remoteStream && !localStream) || !session || isLive} className="rounded-xl bg-emerald-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-40">Go Live ke layar</button><button onClick={() => void stopPairing()} disabled={!session} className="rounded-xl border border-rose-400/25 px-4 py-3 text-sm text-rose-300 disabled:opacity-40">Stop</button></div>
          </section>
          <aside className="space-y-4"><section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Pair smartphone camera</h2>{pairUrl ? <div className="mt-4 flex flex-col items-center rounded-xl bg-white p-5"><QRCodeSVG value={pairUrl} size={208} level="M" /><p className="mt-3 text-center text-xs text-slate-600">Scan dengan HP yang sudah login ke akun event.</p></div> : <div className="mt-4 flex aspect-square max-h-56 items-center justify-center rounded-xl border border-dashed border-white/10 text-center text-xs text-slate-500">QR pairing akan muncul setelah tombol dibuat.</div>}{pairUrl && <button onClick={() => void navigator.clipboard.writeText(pairUrl)} className="mt-3 w-full rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">Salin link pairing</button>}</section>
            <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Kualitas & jaringan</h2><div className="mt-4 flex justify-between text-sm"><span className="text-slate-400">Target capture</span><strong>1920 × 1080 · 30 FPS</strong></div><div className="mt-3 flex justify-between text-sm"><span className="text-slate-400">STUN</span><span className="text-emerald-300">Aktif</span></div><div className="mt-3 flex justify-between text-sm"><span className="text-slate-400">TURN relay</span><span className={turnConfigured ? "text-emerald-300" : "text-amber-300"}>{turnConfigured ? "Terkonfigurasi" : "Belum dikonfigurasi"}</span></div><p className="mt-4 text-xs leading-5 text-slate-500">Tanpa TURN, koneksi HP dapat gagal pada jaringan seluler atau firewall tertentu. Tambahkan TURN_URLS, TURN_USERNAME, dan TURN_CREDENTIAL dari provider TURN ke environment server Vercel.</p></section></aside>
        </div>
      </>}
      <p className="mt-6 text-xs leading-5 text-slate-500">Kamera hanya aktif setelah operator menekan tombol dan menyetujui izin browser. Go Live mengirim stream HP ke Event Display melalui koneksi WebRTC peer-to-peer; Supabase hanya digunakan untuk signaling, bukan video.</p>
    </div></main>
  );
}
