import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase belum dikonfigurasi." }, { status: 503 });
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const eventId = new URL(request.url).searchParams.get("event") || "";
  if (!eventId) return NextResponse.json({ error: "Event context is required." }, { status: 400 });
  const { data: membership, error: membershipError } = await supabase.from("eei_event_members")
    .select("id").eq("event_id", eventId).eq("user_id", user.id).maybeSingle();
  if (membershipError || !membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const urls = (process.env.TURN_URLS || "").split(",").map((value) => value.trim()).filter(Boolean);
  const username = process.env.TURN_USERNAME;
  const credential = process.env.TURN_CREDENTIAL;
  const iceServers: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302"] }];
  if (urls.length && username && credential) iceServers.push({ urls, username, credential });
  return NextResponse.json({ iceServers, turnConfigured: iceServers.length > 1 }, { headers: { "Cache-Control": "private, no-store" } });
}
