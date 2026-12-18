// Temporary: shows what this server gets back from bajus.org. Removed after the check.
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export async function GET() {
  const started = Date.now();
  const out: Record<string, unknown> = { region: process.env.VERCEL_REGION ?? null };
  for (const [name, url] of [
    ["bajus.org", "https://www.bajus.org/gold-price"],
    ["bajus.info", "https://bajus.info/"],
  ] as const) {
    try {
      const response = await fetch(url, {
        cache: "no-store",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; GoldPriceCalculator/1.0)", Accept: "text/html" },
        signal: AbortSignal.timeout(10000),
      });
      const text = await response.text();
      out[name] = {
        status: response.status,
        server: response.headers.get("server"),
        cfMitigated: response.headers.get("cf-mitigated"),
        bytes: text.length,
        hasPrice: /KARAT\s+Gold/i.test(text) || /22K|২২ ক্যারেট/.test(text),
        title: text.match(/<title>([^<]*)/i)?.[1] ?? null,
        ms: Date.now() - started,
      };
    } catch (error) {
      out[name] = { error: String(error), ms: Date.now() - started };
    }
  }
  return Response.json(out);
}
