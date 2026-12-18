import type { Metadata } from "next";
import "./globals.css";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import SignOutButton from "@/components/sign-out-button";

export const metadata: Metadata = {
  title: "EEI Event Control Center",
  description: "Platform pengelolaan acara internal Elsewedy Electric Indonesia.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const supabase = await getSupabaseServerClient();
  let user = null;
  if (supabase) {
    const result = await supabase.auth.getUser();
    user = result.data.user;
  }
  return <html lang="id"><body>
    {user && <div className="border-b border-white/10 bg-[#0b1219] px-5 py-3 md:px-10"><div className="mx-auto flex max-w-7xl items-center justify-between gap-3"><a href="/" className="text-xs font-semibold tracking-[.18em] text-cyan-400">EEI · EVENT CONTROL CENTER</a><div className="flex items-center gap-3"><span className="hidden max-w-[220px] truncate text-xs text-slate-500 sm:block">{user.email}</span><SignOutButton /></div></div></div>}
    {children}
  </body></html>;
}
