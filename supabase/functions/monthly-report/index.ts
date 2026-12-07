// monthly-report: each center's outcomes report as an email, on the 1st of every month.
//
//   Scheduled (pg_cron on the 1st at 13:17 UTC, header x-cron-secret = the job_secrets row 'cron'): for every active center, builds the report (all
//   alumni, every figure still withheld below 11 people), saves it to the center's archive in the partner portal,
//   and, if an email service key is set (RESEND_API_KEY, with REPORT_FROM such as "Year One <reports@yearoneapp.com>"),
//   emails it to the center's report recipients. Each center gets one per month.
//   POST { action: "preview", org_id } with a staff member's session: the same email, returned as HTML.
//
// Totals only. No names, ever, even for alumni who share their name with their program.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const pct = (v: unknown) => (v === null || v === undefined ? "—" : `${v}%`);
const num = (v: unknown) => (v === null || v === undefined ? "—" : String(v));
const MS: Record<number, string> = { 30: "30 days", 60: "60 days", 90: "90 days", 180: "6 months", 270: "9 months", 365: "1 year" };
const AT: Record<number, string> = { 0: "At the start", 90: "90 days", 180: "6 months", 365: "1 year" };

type Report = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function renderReport(org: { name: string; color_primary: string }, r: Report, monthLabel: string): string {
  const c = /^#[0-9a-f]{6}$/i.test(org.color_primary) ? org.color_primary : "#3438a8";
  const k = r.min_group ?? 11;
  const row = (cells: string[], head = false) => `<tr>${cells.map((x) => `<${head ? "th" : "td"} style="padding:8px 10px;border-bottom:1px solid #e4e3f0;text-align:left;font-size:14px;${head ? "color:#6b6a85;font-size:12px" : ""}">${x}</${head ? "th" : "td"}>`).join("")}</tr>`;
  const table = (rows: string) => `<table cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin:8px 0 18px">${rows}</table>`;
  const h2 = (t: string) => `<h2 style="font-size:18px;margin:22px 0 4px;color:#1b1a3a">${t}</h2>`;
  const p = (t: string) => `<p style="font-size:14px;color:#4a4966;margin:4px 0 8px;line-height:1.45">${t}</p>`;
  const ms = (r.milestones ?? []) as Report[];
  const a = r.aftercare ?? {};
  const cap = r.capital ?? {};
  const life = (r.life ?? []) as Report[];
  let html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:680px;margin:0 auto;color:#1b1a3a">
<div style="background:${c};color:#fff;padding:22px 24px;border-radius:16px">
<div style="font-size:13px;opacity:.85">Year One alumni outcomes · ${esc(monthLabel)}</div>
<div style="font-size:24px;font-weight:800;margin-top:4px">${esc(org.name)}</div></div>
${p(`<b>${r.cohort_suppressed ? `Fewer than ${k}` : esc(r.cohort)}</b> alumni enrolled. Every figure resting on fewer than ${k} people is withheld, so no one can be identified. Sobriety is self-reported in the app.`)}`;
  html += h2("After discharge") + table(row(["", "People", "Still checking in", "Sober (self-reported)", "Returned to use", "Lost to follow-up"], true) +
    ms.map((m) => row([`<b>${MS[m.day] ?? m.day}</b>`, ...(m.suppressed ? [`Fewer than ${k} yet`, "", "", "", ""] : [num(m.eligible), pct(m.active), `<b>${pct(m.sober)}</b>`, pct(m.returned), pct(m.lost)])])).join(""));
  html += h2("Aftercare follow-through") + p("From appointments alumni record and answer “Did you go?”. Treatment appointments only. Self-reported.") +
    table(row(["Kept an aftercare appointment within 7 days of discharge", pct(a.fu7)]) + row(["Within 30 days", pct(a.fu30)]) +
      row(["2 or more in the first 30 days", pct(a.engaged30)]) + row(["Scheduled aftercare kept, first 90 days", pct(a.attend90)]) +
      row(["Still taking 80%+ of medication doses at 6 months", pct(r.med_continuity?.pct)]));
  html += h2("Recovery capital (BARC-10, 10 to 60)") + table(row(["", "People", "Average", "47 or higher", "Change from start"], true) +
    row(["<b>At the start</b>", num(cap.baseline?.n), num(cap.baseline?.mean), pct(cap.baseline?.hi), "—"]) +
    ((cap.at ?? []) as Report[]).map((x) => row([`<b>${AT[x.day]}</b>`, num(x.n), num(x.mean), pct(x.hi), x.change === null || x.change === undefined ? "—" : `${x.change > 0 ? "+" : ""}${x.change}`])).join(""));
  if (life.some((x) => x.n !== null)) {
    html += h2("Life outcomes") + p("Answered once a month. Each percentage is of the people who answered that question.") +
      table(row(["", "People", "Stable housing", "Working or in school", "ER or hospital (30 days)", "Legal trouble (30 days)", "Back in treatment (30 days)"], true) +
        life.map((x) => row([`<b>${AT[x.day]}</b>`, num(x.n), pct(x.housing), pct(x.work), pct(x.er), pct(x.legal), pct(x.readmit)])).join(""));
  }
  if (r.response?.months?.length) html += h2("Who the numbers represent") + p(`${r.response.enrolled === null ? `Fewer than ${k}` : esc(r.response.enrolled)} of ${esc(r.response.discharged)} people discharged in the months you entered enrolled (${pct(r.response.pct)}).`);
  html += p(`See the full report, download it, or print it in the partner portal: <a href="https://yearoneapp.com/app/partners" style="color:${c}">yearoneapp.com/app/partners</a>.`) +
    `<p style="font-size:12px;color:#8a89a3;margin-top:18px">You're receiving this because a manager at ${esc(org.name)} added this address to the monthly report. A manager can remove it in the partner portal.</p></div>`;
  return html;
}

async function build(orgId: string) {
  const { data: org } = await db.from("orgs").select("id, name, color_primary, active").eq("id", orgId).maybeSingle();
  if (!org) return null;
  const { data: r, error } = await db.rpc("org_report_core", { p_org: orgId, p_program: null, p_from: null, p_to: null });
  if (error) throw error;
  return { org, report: r as Report };
}

const lastMonth = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); };
const label = (month: string) => new Date(month + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

async function email(to: string[], subject: string, html: string): Promise<boolean> {
  const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("REPORT_FROM");
  if (!key || !from || !to.length) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, html }),
  });
  if (!res.ok) console.error("email failed", res.status, (await res.text()).slice(0, 300));
  return res.ok;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    // The scheduled job's secret lives in a table only the server can read (job_secrets).
    const given = req.headers.get("x-cron-secret");
    const { data: js } = given ? await db.from("job_secrets").select("value").eq("name", "cron").maybeSingle() : { data: null };
    if (given && js?.value && given === js.value) {
      const month = lastMonth();
      const { data: orgs } = await db.from("orgs").select("id").eq("active", true);
      let made = 0, sent = 0;
      for (const o of orgs ?? []) {
        const { data: have } = await db.from("org_report_archive").select("id").eq("org_id", o.id).eq("month", month).maybeSingle();
        if (have) continue;
        const b = await build(o.id);
        if (!b) continue;
        const html = renderReport(b.org, b.report, label(month));
        const { data: rec } = await db.from("org_report_recipients").select("email").eq("org_id", o.id);
        const to = (rec ?? []).map((x) => x.email);
        const ok = await email(to, `${b.org.name}: alumni outcomes, ${label(month)}`, html);
        await db.from("org_report_archive").insert({ org_id: o.id, month, html, sent_to: ok ? to.length : 0 });
        made++; if (ok) sent += to.length;
      }
      return json({ made, sent });
    }
    // A staff member previewing their center's email.
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: me } = await db.auth.getUser(jwt);
    if (!me?.user) return json({ error: "Sign in again." }, 401);
    const body = await req.json().catch(() => ({}));
    const orgId = String(body?.org_id ?? "");
    const [{ data: staff }, { data: admin }] = await Promise.all([
      db.from("org_staff").select("role").eq("org_id", orgId).eq("user_id", me.user.id).maybeSingle(),
      db.from("admins").select("user_id").eq("user_id", me.user.id).maybeSingle(),
    ]);
    if (!staff && !admin) return json({ error: "Not allowed." }, 403);
    const b = await build(orgId);
    if (!b) return json({ error: "Not found." }, 404);
    return json({ html: renderReport(b.org, b.report, label(new Date().toISOString().slice(0, 10))), email_ready: !!(Deno.env.get("RESEND_API_KEY") && Deno.env.get("REPORT_FROM")) });
  } catch (e) {
    console.error("monthly-report failed", e instanceof Error ? e.message : e);
    return json({ error: "Something went wrong." }, 500);
  }
});
