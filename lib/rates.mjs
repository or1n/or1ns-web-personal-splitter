// Today's exchange rates (ECB, through Frankfurter). The server asks, so the page's content policy stays closed and only currency codes leave.
const CODE = /^[A-Z]{3}$/;
const fail = (status, message) => Object.assign(new Error(message), { status });

/**
 * `from` is a comma list of codes. Returns { rates: { code: rate into `to` }, dates: { code: day of that rate }, unsupported: [codes the ECB does not publish] }.
 * `ask` is injectable for tests.
 */
export async function getRates({ to, from }, ask = fetch) {
  const codes = [...new Set(String(from || "").split(","))];
  if (!CODE.test(String(to)) || codes.length > 30 || !codes.every((c) => CODE.test(c))) throw fail(400, "Bad currency code");
  const rates = {}, dates = {}, unsupported = [];
  await Promise.all(codes.filter((x) => x !== to).map(async (c) => {
    let body;
    try {
      const r = await ask(`https://api.frankfurter.dev/v1/latest?base=${c}&symbols=${to}`, { signal: AbortSignal.timeout(10_000), redirect: "error" });
      // not published by the ECB: skip this one, the others still count
      if (r.status === 404 || r.status === 422) { unsupported.push(c); return; }
      if (!r.ok) throw fail(502, "status");
      body = await r.json();
    } catch { throw fail(502, "Could not get rates"); }
    const rate = Number(body?.rates?.[to]);
    if (rate > 0) { rates[c] = rate; if (/^[0-9-]{10}$/.test(body.date)) dates[c] = body.date; } else unsupported.push(c);
  }));
  return { rates, dates, unsupported: unsupported.sort() };
}
