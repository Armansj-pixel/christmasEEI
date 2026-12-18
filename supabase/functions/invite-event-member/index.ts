import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("Supabase server credentials are not configured.");
    const authHeader = request.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const body = await request.json() as { eventId?: string; email?: string; role?: string; redirectTo?: string };
    const eventId = body.eventId || "";
    const email = (body.email || "").trim().toLowerCase();
    const role = body.role || "operator";
    const allowedRoles = ["admin", "producer", "operator", "viewer"];
    if (!eventId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !allowedRoles.includes(role)) {
      return new Response(JSON.stringify({ error: "Invalid event, email, or role." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const { data: membership, error: membershipError } = await admin.from("eei_event_members")
      .select("role").eq("event_id", eventId).eq("user_id", user.id).maybeSingle();
    if (membershipError || !membership || !["owner", "admin"].includes(membership.role)) {
      return new Response(JSON.stringify({ error: "Only event owners and admins can invite members." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    let invitedUserId: string | null = null;
    let invitationSent = false;
    const redirectTo = body.redirectTo && body.redirectTo.startsWith("https://") ? body.redirectTo : undefined;
    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
    if (!inviteError && invited.user) {
      invitedUserId = invited.user.id;
      invitationSent = true;
    } else {
      const { data: users, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (listError) throw inviteError || listError;
      const existing = users.users.find((item) => item.email?.toLowerCase() === email);
      if (!existing) throw inviteError || new Error("Could not invite this email address.");
      invitedUserId = existing.id;
    }

    const { error: upsertError } = await admin.from("eei_event_members").upsert({
      event_id: eventId, user_id: invitedUserId, email, role,
    }, { onConflict: "event_id,user_id" });
    if (upsertError) throw upsertError;

    return new Response(JSON.stringify({ success: true, email, role, invitationSent }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unexpected error" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
