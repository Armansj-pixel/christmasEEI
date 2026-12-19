"use client";

import { useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Signal = { type: "offer" | "answer" | "candidate"; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
type PairSession = { id: string; event_id: string; token_hash: string; expires_at: string; status: string };
async function hashToken(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, "0")).join("");
}

export default function PhoneCameraPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowserClient>>["channel"]> | null>(null);
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const [session, setSession] = useState<PairSession | null>(null);
  const [token, setToken] = useState("");
  const [eventName, setEventName] = useState("Event Camera");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState("Memeriksa link pairing...");
  const [error, setError] = useState("");
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function validate() {
      const params = new URLSearchParams(window.location.search);
      const id = params.get("session") || "";
      const secret = params.get("token") || "";
      setToken(secret);
      if (!id || !secret) { setError("Link pairing tidak lengkap."); setStatus("Link tidak valid"); return; }
      const supabase = getSupabaseBrowserClient();
      if (!supabase) { setError("Supabase belum dikonfigurasi pada aplikasi."); setStatus("Tidak dapat terhubung"); return; }
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { setError("Silakan login ke akun yang menjadi anggota event ini, lalu buka ulang QR pairing."); setStatus("Login diperlukan"); return; }
      const { data, error: queryError } = await supabase.from("eei_camera_sessions").select("id,event_id,token_hash,expires_at,status").eq("id", id).maybeSingle();
      if (cancelled) return;
      if (queryError || !data) { setError("Sesi tidak ditemukan atau akun ini bukan anggota event."); setStatus("Pairing tidak tersedia"); return; }
      const pair = data as PairSession;
      if (pair.status !== "pending" || new Date(pair.expires_at).getTime() < Date.now() || pair.token_hash !== await hashToken(secret)) {
        setError("QR sudah kedaluwarsa, telah digunakan, atau token tidak cocok. Minta QR baru dari Control Room.");
        setStatus("Pairing kedaluwarsa");
        return;
      }
      const { data: event } = await supabase.from("eei_events").select("name").eq("id", pair.event_id).maybeSingle();
      if (cancelled) return;
      setSession(pair);
      setEventName(event?.name || "Event Camera");
      setStatus("Siap mengaktifkan kamera");
    }
    void validate();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { if (videoRef.current) videoRef.current.srcObject = stream; }, [stream]);
  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    peerRef.current?.close();
  }, []);

  async function connectCamera() {
    if (!session || !token) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true); setError("");
    let cameraStream: MediaStream | null = null;
    try {
      const response = await fetch(`/api/turn-credentials?event=${encodeURIComponent(session.event_id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Gagal mengambil konfigurasi jaringan.");
      const { iceServers } = await response.json() as { iceServers: RTCIceServer[] };
      const camera = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 }, facingMode: { ideal: "environment" } },
        audio: audioEnabled,
      });
      cameraStream = camera;
      streamRef.current = camera;
      setStream(camera);
      const peer = new RTCPeerConnection({ iceServers });
      peerRef.current = peer;
      pendingCandidates.current = [];
      camera.getTracks().forEach((track) => peer.addTrack(track, camera));
      peer.onconnectionstatechange = () => setStatus(`WebRTC: ${peer.connectionState}`);
      peer.oniceconnectionstatechange = () => setStatus(`ICE: ${peer.iceConnectionState}`);
      const channel = supabase.channel(`eei-camera-${session.id}-${token}`, { config: { broadcast: { self: false } } });
      channelRef.current = channel;
      channel.on("broadcast", { event: "signal" }, async ({ payload }: { payload: unknown }) => {
        const signal = payload as Signal;
        try {
          if (signal.type === "answer" && signal.sdp) {
            await peer.setRemoteDescription(signal.sdp);
            for (const candidate of pendingCandidates.current) await peer.addIceCandidate(candidate);
            pendingCandidates.current = [];
            setStatus("Kamera terhubung ke Control Room");
          } else if (signal.type === "candidate" && signal.candidate) {
            if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate);
            else pendingCandidates.current.push(signal.candidate);
          }
        } catch (reason) { setError(reason instanceof Error ? reason.message : "Signaling gagal."); }
      });
      peer.onicecandidate = (event) => {
        if (event.candidate) void channel.send({ type: "broadcast", event: "signal", payload: { type: "candidate", candidate: event.candidate.toJSON() } satisfies Signal });
      };
      await new Promise<void>((resolve, reject) => channel.subscribe((state: string) => {
        if (state === "SUBSCRIBED") resolve();
        if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") reject(new Error("Kanal pairing tidak tersedia."));
      }));
      if (peerRef.current !== peer || peer.signalingState === "closed") {
        throw new Error("Koneksi kamera sudah dihentikan sebelum offer dibuat. Silakan aktifkan kamera kembali.");
      }
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await channel.send({ type: "broadcast", event: "signal", payload: { type: "offer", sdp: offer } satisfies Signal });
      setStatus("Menghubungkan kamera ke Control Room...");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Tidak dapat memulai kamera.");
      setStatus("Koneksi gagal");
      cameraStream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setStream(null);
    } finally { setBusy(false); }
  }

  async function disconnect() {
    const supabase = getSupabaseBrowserClient();
    if (channelRef.current && supabase) await supabase.removeChannel(channelRef.current);
    peerRef.current?.close();
    peerRef.current = null;
    channelRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    setStatus("Kamera dihentikan");
  }

  return <main className="flex min-h-screen items-center justify-center p-5"><section className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/[.035] p-6">
    <p className="text-xs font-semibold tracking-[.22em] text-cyan-400">ELSEWEDY ELECTRIC INDONESIA</p>
    <h1 className="mt-4 text-2xl font-semibold">Wireless Camera</h1><p className="mt-2 text-sm text-slate-400">{eventName}</p>
    <div className="mt-5 aspect-video overflow-hidden rounded-xl bg-black">{stream ? <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-sm text-slate-600">Camera preview</div>}</div>
    <p className="mt-4 text-xs text-slate-400">{status}</p>
    {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    <label className="mt-4 flex items-center gap-2 text-xs text-slate-400"><input type="checkbox" checked={audioEnabled} onChange={(e) => setAudioEnabled(e.target.checked)} /> Sertakan mikrofon HP</label>
    {!stream ? <button disabled={!session || busy} onClick={() => void connectCamera()} className="mt-5 w-full rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-40">{busy ? "Menghubungkan..." : "Aktifkan Kamera"}</button> : <button onClick={() => void disconnect()} disabled={busy} className="mt-5 w-full rounded-xl border border-rose-400/25 px-4 py-3 text-sm text-rose-300">Hentikan Kamera</button>}
    <p className="mt-5 text-xs leading-5 text-slate-500">Gunakan HP yang sudah login ke akun anggota event. Jaga browser tetap terbuka selama siaran. Koneksi membutuhkan HTTPS dan izin kamera/mikrofon.</p>
  </section></main>;
}
