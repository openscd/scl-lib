import { CheckResult, SclReasons } from "../foundation/reasons.js";
import { collect } from "../foundation/collect.js";
import { identity } from "../tBaseElement/identity.js";

import { extRefRestrictionReasons } from "./doesFcdaMeetExtRefRestrictions.js";
import type { Connection, SubscribeOptions } from "./subscribe.js";

export const serviceTypes: Partial<Record<string, "Report" | "GOOSE" | "SMV">> =
  {
    ReportControl: "Report",
    GSEControl: "GOOSE",
    SampledValueControl: "SMV",
  };

const sinkTags = ["ExtRef", "Inputs", "LN", "LN0"];

/** @returns Whether `fcda` has all that is needed to refer to its data */
function isUsableSource(fcda: Element): boolean {
  return (
    !!fcda.closest("IED")?.getAttribute("name") &&
    ["ldInst", "lnClass", "doName", "fc"].every((name) =>
      fcda.getAttribute(name),
    )
  );
}

/** @returns The reasons that prevent a single connection */
export function* subscribeReasons(
  connection: Connection,
  options: Partial<SubscribeOptions> = {},
): Generator<SclReasons> {
  if (Array.isArray(connection))
    throw new TypeError("Check one connection at a time");

  const { sink, source } = connection;
  const { fcda, controlBlock } = source;

  const tag = sink.tagName;
  if (!sinkTags.includes(tag)) {
    yield { target: { kind: [{ tag, expected: sinkTags }] } };
    return;
  }

  if (tag === "ExtRef" && !sink.getAttribute("intAddr")) {
    yield { target: { invalid: [{ tag }] } };
    return;
  }

  if (!isUsableSource(fcda)) {
    yield { target: { invalid: [{ tag: "FCDA" }] } };
    return;
  }

  // the restrictions of `ExtRef` only exist for later binding
  if (tag !== "ExtRef") return;

  if (sink.getAttribute("iedName"))
    yield {
      identity: { alreadyPresent: [{ tag, conflict: `${identity(sink)}` }] },
    };

  //TODO: check connection via Communication section

  yield* extRefRestrictionReasons(sink, fcda, {
    controlBlockType: controlBlock
      ? serviceTypes[controlBlock.tagName]
      : "Poll",
    checkOnlyBType: options.checkOnlyBType,
  });
}

/**
 * Checks whether [[`subscribe`]] can make a connection. With several
 * connections check each of them, as `subscribe` leaves out only those that
 * are not possible.
 * @param connection - The connection to check
 * @param options - The options for `subscribe`. The check ignores `force`, so
 * that the reasons can be shown before forcing the connection.
 * @param options.all - Whether to return every reason. Default is the first
 * @returns Whether the connection is allowed and, if not, why
 */
export function checkSubscribe(
  connection: Connection,
  options: Partial<SubscribeOptions> & { all?: boolean } = {},
): CheckResult {
  return collect(subscribeReasons(connection, options), options.all);
}
