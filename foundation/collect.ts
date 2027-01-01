import { CheckResult, Reason, SclReasons } from "./reasons.js";

/** Turns the reasons that a check finds into its result.
 * @param found - the reasons, usually from a generator so that they are only
 * looked for when needed
 * @param all - whether to collect every reason or stop at the first
 * @returns Whether the operation is allowed and, if not, why */
export function collect(found: Iterable<SclReasons>, all = false): CheckResult {
  const reasons: Record<string, Record<string, Reason[]>> = {};
  for (const reason of found) {
    for (const [category, keys] of Object.entries(reason))
      for (const [key, list] of Object.entries<Reason[]>(keys))
        ((reasons[category] ??= {})[key] ??= []).push(...list);
    if (!all) break;
  }

  return Object.keys(reasons).length
    ? { allowed: false, reasons: reasons as SclReasons }
    : { allowed: true };
}
