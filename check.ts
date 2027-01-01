import { CheckResult, SclReasons } from "./foundation/reasons.js";
import { collect } from "./foundation/collect.js";

import { subscribe } from "./tExtRef/subscribe.js";
import { subscribeReasons } from "./tExtRef/checkSubscribe.js";
import { insertIed } from "./tIED/insertIED.js";
import { insertIedReasons } from "./tIED/checkInsertIed.js";

type Operation<Args extends unknown[]> = (...args: Args) => unknown;

/* eslint-disable @typescript-eslint/no-explicit-any */
const rules = new Map<
  Operation<any[]>,
  (...args: any[]) => Iterable<SclReasons>
>([
  [insertIed, insertIedReasons],
  [subscribe, subscribeReasons],
]);
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Checks whether an operation is possible
 * @example
 * ```ts
 * check(insertIed, { all: true }, scl, ied);
 * ```
 * @param operation - The function to check, e.g. `insertIed`
 * @param options.all - Whether to return every reason. Default is the first
 * @param args - The arguments for the operation
 * @returns Whether the operation is allowed and, if not, why
 */
export function check<Args extends unknown[]>(
  operation: Operation<Args>,
  options: { all?: boolean },
  ...args: Args
): CheckResult {
  const reasons = rules.get(operation);
  if (!reasons) throw new TypeError(`No check for ${operation.name}`);

  return collect(reasons(...args), options.all);
}
