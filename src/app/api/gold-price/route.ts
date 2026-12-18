import { fetchBajusRates, SAVED_RATES } from "@/components/gallery/gold-price-bajus";

// BAJUS changes the gold price often, sometimes twice in a day, so the rate is read again at
// most every 30 minutes. If BAJUS can't be reached, the last good rate keeps being served.
export const revalidate = 1800;

export async function GET() {
  try {
    return Response.json(await fetchBajusRates());
  } catch (error) {
    // At build time there is no earlier copy to fall back on, so start from the saved rate.
    if (process.env.NEXT_PHASE === "phase-production-build") return Response.json(SAVED_RATES);
    throw error;
  }
}
