"use client";

import { useEffect, useRef, useState } from "react";

export default function LivePage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [status, setStatus] = useState("Preview belum dimulai");
  const [error, setError] = useState("");

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
  }, [stream]);

  useEffect(() => () => { stream?.getTracks().forEach((track) => track.stop()); }, [stream]);

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setError("Browser tidak mendukung akses kamera. Gunakan browser modern melalui HTTPS.");
      return;
    }
    const all = await navigator.mediaDevices.enumerateDevices();
    const cameras = all.filter((device) => device.kind === "videoinput");
    setDevices(cameras);
    if (!deviceId && cameras[0]) setDeviceId(cameras[0].deviceId);
  }

  async function startPreview() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Akses kamera membutuhkan HTTPS dan izin browser. Pastikan halaman dibuka melalui domain Vercel.");
      return;
    }
    try {
      stream?.getTracks().forEach((track) => track.stop());
      const next = await navigator.mediaDevices.getUserMedia({
        video: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } },
        audio: includeAudio,
      });
      setStream(next);
      const videoTrack = next.getVideoTracks()[0];
      const settings = videoTrack?.getSettings();
      setStatus(settings?.width && settings?.height ? `Preview aktif · ${settings.width} × ${settings.height}` : "Preview kamera aktif");
      await refreshDevices();
    } catch (reason) {
      setStatus("Preview gagal");
      setError(reason instanceof Error ? reason.message : "Tidak dapat mengakses kamera. Periksa izin browser dan perangkat.");
    }
  }

  function stopPreview() {
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
    setStatus("Preview dihentikan");
  }

  return (
    <main className="min-h-screen p-5 md:p-10"><div className="mx-auto max-w-6xl">
      <a href="/" className="text-sm text-cyan-400">← Dashboard</a>
      <header className="mt-8 border-b border-white/10 pb-6"><p className="text-xs font-semibold tracking-[.2em] text-cyan-400">VIDEO OPERATIONS</p><h1 className="mt-3 text-3xl font-semibold">Live Broadcast</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Persiapan sumber kamera untuk siaran panggung dan kegiatan outdoor.</p></header>
      <div className="mt-6 grid gap-5 lg:grid-cols-[1.3fr_.7fr]">
        <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Camera Preview</h2><p className="mt-1 text-xs text-slate-500">Input kamera lokal pada perangkat Control Room.</p></div><span className={`rounded-full border px-3 py-2 text-xs ${stream ? "border-emerald-400/20 text-emerald-300" : "border-white/10 text-slate-400"}`}>{stream ? "Preview aktif" : "Standby"}</span></div>
          <div className="mt-4 flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-black">{stream ? <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-contain" /> : <div className="text-center"><div className="text-5xl text-slate-700">◎</div><p className="mt-3 text-sm text-slate-500">Preview kamera akan muncul di sini</p></div>}</div>
          <p className="mt-3 text-xs text-slate-500">{status}</p>
          {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
          <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto]"><label className="text-xs text-slate-400">Sumber video
            <select value={deviceId} onChange={(e) => setDeviceId(e.target.value)} onFocus={() => void refreshDevices()} className="mt-2 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus:border-cyan-400"><option value="">Kamera default</option>{devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera input ${index + 1}`}</option>)}</select>
          </label><div className="flex items-end gap-2"><button onClick={() => void refreshDevices()} className="rounded-lg border border-white/15 px-3 py-3 text-xs text-slate-300">Refresh</button>{stream ? <button onClick={stopPreview} className="rounded-lg border border-rose-400/25 px-4 py-3 text-xs font-semibold text-rose-300">Stop</button> : <button onClick={() => void startPreview()} className="rounded-lg bg-cyan-400 px-4 py-3 text-xs font-semibold text-slate-950">Start Preview</button>}</div></div>
          <label className="mt-4 flex items-center gap-2 text-xs text-slate-400"><input type="checkbox" checked={includeAudio} onChange={(e) => setIncludeAudio(e.target.checked)} /> Sertakan input mikrofon</label>
        </section>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Smartphone Camera</h2><p className="mt-2 text-sm leading-6 text-slate-400">Rencana pairing kamera HP melalui QR Code dan browser. Smartphone akan menjadi sumber kamera wireless melalui WebRTC.</p><div className="mt-4 flex aspect-square max-h-40 items-center justify-center rounded-xl border border-dashed border-white/10 bg-slate-950 text-center"><div><div className="text-3xl text-slate-600">▦</div><p className="mt-2 text-xs text-slate-500">QR pairing belum aktif</p></div></div></section>
          <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><h2 className="font-semibold">Professional Camera</h2><p className="mt-2 text-sm leading-6 text-slate-400">Hubungkan kamera melalui HDMI capture card ke PC. Perangkat yang dikenali sistem akan muncul pada pilihan sumber video.</p><div className="mt-4 rounded-xl bg-slate-950 p-4 text-xs leading-5 text-slate-500">Rekomendasi: capture card UVC yang kompatibel dengan browser, HDMI input, dan dukungan 1080p.</div></section>
          <section className="rounded-2xl border border-amber-400/20 bg-amber-400/[.04] p-5"><p className="text-xs font-semibold uppercase tracking-[.16em] text-amber-300">Broadcast status</p><h3 className="mt-2 font-semibold">Signalling belum terhubung</h3><p className="mt-2 text-sm leading-6 text-slate-400">Preview kamera lokal sudah dapat diuji. Go Live, QR pairing, multi-camera, dan relay TURN menunggu implementasi server WebRTC.</p><div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4 text-xs"><span className="text-slate-500">Target video</span><span className="font-semibold text-white">1080p · 30 FPS</span></div><button disabled className="mt-4 w-full cursor-not-allowed rounded-xl bg-white/10 px-4 py-3 text-sm text-slate-500">Go Live · Belum tersedia</button></section>
        </aside>
      </div>
      <p className="mt-6 text-xs leading-5 text-slate-500">Kamera hanya diakses setelah operator menekan Start Preview dan memberikan izin browser. Halaman harus dibuka melalui HTTPS. HDMI capture card yang dikenali browser akan tampil sebagai input kamera.</p>
    </div></main>
  );
}
