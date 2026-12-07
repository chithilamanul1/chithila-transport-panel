import { normalizeTransportRefKey } from "./db";
import type { PORequestRecord, RefLookupBundle, TripHireRecord } from "./types";

export function buildRefLookupBundles(
  pos: PORequestRecord[],
  hires: TripHireRecord[]
): RefLookupBundle[] {
  const groups = new Map<string, RefLookupBundle>();

  function ensureGroup(refNo: string): RefLookupBundle {
    // Normalizing just like lookupByReferenceNumber
    const key = String(refNo).trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    const existing = groups.get(key);
    if (existing) return existing;
    const entry: RefLookupBundle = {
      transportRefNo: refNo.trim(),
      hire: null,
      pos: [],
      invoiceData: null,
    };
    groups.set(key, entry);
    return entry;
  }

  for (const h of hires) {
    if (h.transport_ref_no) {
      const g = ensureGroup(h.transport_ref_no);
      if (!g.hire) g.hire = h;
    }
  }

  for (const p of pos) {
    if (p.transport_ref_no) {
      const g = ensureGroup(p.transport_ref_no);
      g.pos.push(p);
    } else if (p.ref_no) {
      const g = ensureGroup(p.ref_no);
      g.pos.push(p);
    }
  }

  return Array.from(groups.values());
}
