// Today's exchange rates (ECB, through Frankfurter). The server asks, so the page's content policy stays closed and only currency codes leave.
const CODE = /^[A-Z]{3}$/;
const fail = (status, message) => Object.assign(new Error(message), { status });

/** `from` is a comma list of codes; returns { code: rate into `to` }. `ask` is injectable for tests. */
export async function getRates({ to, from }, ask = fetch) {
  const codes = [...new Set(String(from || "").split(","))];
  if (!CODE.test(String(to)) || codes.length > 30 || !codes.every((c) => CODE.test(c))) throw fail(400, "Bad currency code");
  const rates = {};
  for (const c of codes.filter((x) => x !== to)) {
    let body;
    try {
      const r = await ask(`https://api.frankfurter.dev/v1/latest?base=${c}&symbols=${to}`, { signal: AbortSignal.timeout(10_000), redirect: "error" });
      if (!r.ok) throw fail(502, "status");
      body = await r.json();
    } catch { throw fail(502, "Could not get rates"); }
    const rate = Number(body?.rates?.[to]);
    if (rate > 0) rates[c] = rate;
  }
  return rates;
}
