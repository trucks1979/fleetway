// Cloudflare Worker: live DVSA MOT history lookup for the Fleetpride site.
// Keeps the DVSA credentials on the server so they never reach the browser.
//
// Secrets (set with `npx wrangler secret put NAME`):
//   MOT_CLIENT_ID, MOT_CLIENT_SECRET, MOT_TOKEN_URL, MOT_API_KEY
// Optional variables:
//   MOT_SCOPE      default https://tapi.dvsa.gov.uk/.default
//   MOT_BASE_URL   default https://history.mot.api.gov.uk
//   ALLOWED_ORIGIN the site addresses whose pages may call this, comma separated (required)
//
// The address check stops other websites using the lookup. A script outside a browser can fake it,
// so it is not a sign-in.
//
// Call: GET https://<worker>/?reg=AB21CDE  ->  JSON in the same shape as mot/data.json vehicles.

let tok = { value: null, exp: 0 };

async function token(env) {
  if (tok.value && Date.now() < tok.exp) return tok.value;
  const r = await fetch(env.MOT_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: env.MOT_CLIENT_ID,
      client_secret: env.MOT_CLIENT_SECRET,
      scope: env.MOT_SCOPE || "https://tapi.dvsa.gov.uk/.default",
    }),
  });
  if (!r.ok) throw new Error("token " + r.status);
  const j = await r.json();
  tok = { value: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in || 3600) - 120) * 1000 };
  return tok.value;
}

function summarise(v) {
  const tests = (v.motTests || []).map((t) => ({
    date: (t.completedDate || "").slice(0, 10),
    result: t.testResult,
    expiry: t.expiryDate,
    miles: t.odometerValue,
    unit: t.odometerUnit,
    defects: (t.defects || []).map((d) => ({ type: d.type, text: d.text })),
  }));
  tests.sort((a, b) => (a.date < b.date ? 1 : -1));
  const expiry = (tests.find((t) => t.expiry) || {}).expiry || v.motTestDueDate || null;
  return {
    reg: v.registration, make: v.make, model: v.model, colour: v.primaryColour,
    fuel: v.fuelType, firstUsed: v.firstUsedDate, expiry, tests,
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean).includes(origin);
    const cors = {
      ...(allowed ? { "Access-Control-Allow-Origin": origin } : {}),
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Vary": "Origin",
    };
    const send = (obj, status = 200, extra = {}) =>
      new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", ...cors, ...extra } });
    if (!allowed) return send({ error: "not allowed" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return send({ error: "method" }, 405);

    const reg = (new URL(request.url).searchParams.get("reg") || "").replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z0-9]{2,8}$/.test(reg)) return send({ error: "bad registration" }, 400);

    try {
      const base = (env.MOT_BASE_URL || "https://history.mot.api.gov.uk").replace(/\/$/, "");
      const r = await fetch(`${base}/v1/trade/vehicles/registration/${encodeURIComponent(reg)}`, {
        headers: { Authorization: "Bearer " + (await token(env)), "X-API-Key": env.MOT_API_KEY, Accept: "application/json" },
      });
      if (r.status === 404) return send({ error: "not found" }, 404);
      if (!r.ok) return send({ error: "dvsa " + r.status }, 502);
      return send(summarise(await r.json()), 200, { "Cache-Control": "private, max-age=900" });
    } catch (e) {
      return send({ error: "upstream" }, 502);
    }
  },
};
