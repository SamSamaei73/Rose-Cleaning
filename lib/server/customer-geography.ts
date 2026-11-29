import "server-only";
import { requireSession } from "./auth";
import { supabaseAdmin, supabaseServer } from "./supabase";
import { dbError } from "./http";
const source =
  "https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/ONS_Postcode_Directory_(August_2026)_(Hosted_Table)/FeatureServer/0/query";
// Only public postcode/borough data is cached. No names, street addresses or coordinates leave Rose.
export async function refreshCustomerAreas() {
  await requireSession(true);
  const db = await supabaseServer();
  const pending = await db
    .from("admin_customers")
    .select("postcode")
    .eq("mapping_note", "Lookup pending")
    .limit(100);
  dbError(pending.error);
  const postcodes = [
    ...new Set((pending.data || []).map((r) => r.postcode as string)),
  ].filter((p) => /^[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2}$/.test(p));
  if (!postcodes.length) return;
  try {
    const params = new URLSearchParams({
      f: "json",
      where: `pcds IN (${postcodes.map((p) => `'${p}'`).join(",")})`,
      outFields: "pcds,lad26cd,doterm",
      returnGeometry: "false",
      resultRecordCount: "200",
    });
    const response = await fetch(`${source}?${params}`, {
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    const data = await response.json();
    if (
      !response.ok ||
      data.error ||
      !Array.isArray(data.features) ||
      data.exceededTransferLimit
    )
      return;
    const rows = postcodes.map((postcode) => {
      const candidates = data.features
        .map(
          (f: {
            attributes: {
              pcds: string;
              lad26cd: string;
              doterm: string | null;
            };
          }) => f.attributes,
        )
        .filter((a: { pcds: string }) => a.pcds === postcode);
      const area =
        candidates.find((a: { doterm: string | null }) => !a.doterm) ||
        candidates[0];
      return {
        postcode,
        area_code: /^E\d{8}$/.test(area?.lad26cd || "") ? area.lad26cd : null,
        source: "ONS Postcode Directory August 2026",
        verified_at: new Date().toISOString(),
      };
    });
    const saved = await supabaseAdmin().from("postcode_areas").upsert(rows);
    dbError(saved.error);
  } catch {
    // A directory outage leaves customers explicitly unmapped; it never invents an area.
  }
}
