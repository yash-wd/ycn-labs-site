import type postgres from "postgres";
import { dispatch } from "./alerts";
import { requireNotice } from "./store";
import { assertEnabled, type Settings } from "./gate";

export function inspectedAttempt(args: string[]) {
  const [kind, leadId, previous, attempt, confirmation] = args;
  if (args.length !== 5 || confirmation !== "--confirmed-not-delivered" ||
      (kind !== "creation" && kind !== "completion") ||
      (previous !== "failed" && previous !== "unknown") ||
      !/^lead_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(leadId) ||
      !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?(?:[+-]\d\d(?::\d\d)?)?$/.test(attempt)) {
    throw new Error("Invalid inspected attempt");
  }
  return { alert: { kind, leadId }, recovery: {
    authorized: true, confirmedNotDelivered: true, previous, attempt,
  } } as const;
}

// Local operator only. No web endpoint. The exact DB text stamp (including
// microseconds) and inspected state participate in the same atomic claim.
export async function retryAlert(sql: postgres.Sql, cfg: Settings, args: string[]) {
  const { alert, recovery } = inspectedAttempt(args);
  assertEnabled(cfg);
  if (cfg.mode !== "production") throw new Error("Production only");
  await sql.begin(tx => requireNotice(tx, cfg));
  return dispatch(sql, cfg, alert, undefined, recovery);
}
