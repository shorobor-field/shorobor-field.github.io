import webpush from "npm:web-push@3.6.7";

const url = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: cors });

async function rpc(fn: string, args: unknown) {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(t);
  return t ? JSON.parse(t) : null;
}

// the signing keys are made once, on first use, and stay in the locked table
async function keys() {
  return (await rpc("push_keys", {})) ?? (await rpc("push_keys", { p_new: webpush.generateVAPIDKeys() }));
}

function text(m: any) {
  const d = m.data ?? {};
  if (m.kind === "roll") {
    const verdict = d.success === true ? ", success" : d.success === false ? ", failure" : "";
    return `${m.speaker} rolled ${d.aspect ?? d.rolls.length + "d6"}: ${d.evens} even${d.evens === 1 ? "" : "s"}${verdict}`;
  }
  if (m.kind === "end") return `adventure ${d.n} is over`;
  if (m.kind === "scene") return `scene: ${m.body}`;
  if (m.kind === "narrate") return m.body;
  if (m.kind === "attack") return `${m.speaker} goes for ${d.target}: ${m.body}`;
  if (m.kind === "clash") return `${m.speaker} ${m.body}. ${d.lines.join(". ")}`;
  if (m.kind === "do") return `${m.speaker} ${m.body}`;
  if (m.kind === "call") return `roll called${m.body ? ": " + m.body : ""}`;
  return `${m.speaker}${d.to ? " (whisper)" : ""}: ${m.body}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const k = await keys();
    if (req.method === "GET") return out({ key: k.publicKey });
    const { token, id, test } = await req.json();
    // the token is the caller's login. push_claim throws if it isn't valid.
    const job = await rpc("push_claim", { p_token: String(token), p_msg: test ? 0 : Number(id), p_test: !!test });
    if (!job) return out({ sent: 0 });
    webpush.setVapidDetails("https://shorobor-field.github.io", k.publicKey, k.privateKey);
    const payload = (up: boolean) => JSON.stringify({
      title: job.test ? job.room : up ? job.msg.kind === "end" ? `${job.room} · roll to grow` : `${job.room} · your move` : `${job.room} · ${job.msg.channel === "game" ? "in-game" : "table talk"}`,
      body: job.test ? "notifications work" : text(job.msg).slice(0, 180),
      code: job.code,
      channel: job.test ? "game" : job.msg.channel,
      up,
    });
    const gone: string[] = [];
    let sent = 0;
    await Promise.all(job.subs.map(async (s: any) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload(!!s.up), { TTL: 86400, urgency: "high" });
        sent++;
      } catch (e: any) {
        if (e.statusCode === 404 || e.statusCode === 410) gone.push(s.endpoint);
        else console.error("push failed", e.statusCode, e.message);
      }
    }));
    if (gone.length) await rpc("push_gone", { p_endpoints: gone });
    return out({ sent });
  } catch (e: any) {
    console.error(e);
    return out({ error: "push failed" }, 400);
  }
});
