import { CheckResult, SclReasons } from "../foundation/reasons.js";
import { collect } from "../foundation/collect.js";
import { identity } from "../tBaseElement/identity.js";

import type { InsertIedOptions } from "./insertIED.js";

/** @returns The reasons that prevent `ied` from being inserted into `scl` */
export function* insertIedReasons(
  scl: Element,
  ied: Element,
): Generator<SclReasons> {
  let fits = true;
  for (const [element, expected] of [
    [scl, "SCL"],
    [ied, "IED"],
  ] as const)
    if (element.tagName !== expected) {
      yield {
        target: { kind: [{ tag: element.nodeName, expected: [expected] }] },
      };
      fits = false;
    }
  if (!fits) return;

  const name = ied.getAttribute("name");
  const conflict = scl.querySelector(`IED[name="${name}"]`);
  if (name && conflict)
    yield {
      identity: {
        nameTaken: [{ tag: "IED", name, conflict: `${identity(conflict)}` }],
      },
    };
}

/**
 * Checks whether [[`insertIed`]] can add an IED to a project
 * @param scl - The parent SCL element to insert the IED to
 * @param ied - The new IED to be added to the project
 * @param options - The options for `insertIed`
 * @param options.all - Whether to return every reason. Default is the first
 * @returns Whether the IED can be inserted and, if not, why
 */
export function checkInsertIed(
  scl: Element,
  ied: Element,
  options: Partial<InsertIedOptions> & { all?: boolean } = {},
): CheckResult {
  return collect(insertIedReasons(scl, ied), options.all);
}
