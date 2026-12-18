import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase belum dikonfigurasi." }, { status: 503 });
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const urls = (process.env.TURN_URLS || "").split(",").map((value) => value.trim()).filter(Boolean);
  const username = process.env.TURN_USERNAME;
  const credential = process.env.TURN_CREDENTIAL;
  const iceServers: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302"] }];
  if (urls.length && username && credential) iceServers.push({ urls, username, credential });
  return NextResponse.json({ iceServers, turnConfigured: iceServers.length > 1 }, { headers: { "Cache-Control": "private, no-store" } });
}
