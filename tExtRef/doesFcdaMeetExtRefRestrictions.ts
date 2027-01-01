import { Difference, SclReasons } from "../foundation/reasons.js";
import { collect } from "../foundation/collect.js";
import { fcdaBaseTypes } from "../tFCDA/fcdaBaseTypes.js";
import { extRefTypeRestrictions } from "./extRefTypeRestrictions.js";

function isBasicTypeEqual(
  bTypeFcda: string | undefined,
  bTypeExtRef: string | undefined,
): boolean {
  // Basic types not the same
  return (
    bTypeFcda === bTypeExtRef ||
    // Enum to INT32 mappings specifically allowed, Ed 1 to Ed 2 compatibility
    (bTypeFcda === "INT32" && bTypeExtRef === "Enum") ||
    (bTypeFcda === "Enum" && bTypeExtRef === "INT32")
  );
}

export type DoesFcdaMeetExtRefRestrictionsOptions = {
  /** The control block type to check against `pServT` */
  controlBlockType?: "GOOSE" | "Report" | "SMV" | "Poll";
  /** Whether to check only service type (pServT) and basic type (not pDO and pLN). Default false */
  checkOnlyBType?: boolean;
};

/** Ed 1 to Ed 2 compatibility: ENS <> INS and ENC <> INC are compatible */
function isCdcCompatible(cdcFcda: string, cdcExtRef: string): boolean {
  const compatible: Record<string, string> = {
    ENS: "INS",
    INS: "ENS",
    ENC: "INC",
    INC: "ENC",
  };

  return cdcFcda === cdcExtRef || compatible[cdcFcda] === cdcExtRef;
}

/** @returns Each restriction of `extRef` that `fcda` does not meet */
export function* extRefRestrictionReasons(
  extRef: Element,
  fcda: Element,
  options: DoesFcdaMeetExtRefRestrictionsOptions = { checkOnlyBType: false },
): Generator<SclReasons> {
  // Vendor does not provide data for the check so any FCDA meets restriction
  const pDO = extRef.getAttribute("pDO");
  if (pDO === null) return;

  const extRefSpec = extRefTypeRestrictions(extRef);
  if (!extRefSpec) {
    const pDA = extRef.getAttribute("pDA");
    const value = pDA ? `${pDO}.${pDA}` : pDO;
    yield {
      reference: { missing: [{ tag: "ExtRef", attribute: "pDO", value }] },
    };
    return;
  }

  const fcdaTypes = fcdaBaseTypes(fcda);
  if (!fcdaTypes) {
    const [doName, daName] = ["doName", "daName"].map((name) =>
      fcda.getAttribute(name),
    );
    const value = [doName, daName].filter((name) => name).join(".");
    yield {
      reference: { missing: [{ tag: "FCDA", attribute: "doName", value }] },
    };
    return;
  }

  const differences: Difference[] = [];

  const pServT = extRef.getAttribute("pServT");
  const { controlBlockType, checkOnlyBType } = options;
  if (pServT && controlBlockType && controlBlockType !== pServT)
    differences.push({
      attribute: "pServT",
      expected: pServT,
      actual: controlBlockType,
    });

  // Some vendors allow subscribing of e.g. ACT to SPS, both bType BOOLEAN
  if (!checkOnlyBType) {
    const pLN = extRef.getAttribute("pLN");
    const lnClass = fcda.getAttribute("lnClass");
    if (pLN && pLN !== lnClass)
      differences.push({
        attribute: "pLN",
        expected: pLN,
        actual: lnClass ?? "",
      });

    if (!isCdcCompatible(fcdaTypes.cdc, extRefSpec.cdc))
      differences.push({
        attribute: "pDO",
        expected: extRefSpec.cdc,
        actual: fcdaTypes.cdc,
      });
  }

  if (
    (checkOnlyBType || extRef.getAttribute("pDA")) &&
    !isBasicTypeEqual(fcdaTypes.bType, extRefSpec.bType)
  )
    differences.push({
      attribute: "pDA",
      expected: extRefSpec.bType ?? "",
      actual: fcdaTypes.bType ?? "",
    });

  if (differences.length)
    yield { restriction: { mismatch: [{ tag: "ExtRef", differences }] } };
}

/**
 * This function checks if restrictions of an `ExtRef` element given by
 * `pDO` and optionally by `pDA`, `pLN` and `pServT` are met by the FCDA/FCD
 * @param extRef - The `ExtRef` element to be checked against
 * @param data - The `FCDA` element to be checked
 * @param controlBlockType - The control block type to check back with `pServT`
 * @returns Whether the FCDA basic types meet the restrictions of the
 * ExtRef element
 */
export function doesFcdaMeetExtRefRestrictions(
  extRef: Element,
  fcda: Element,
  options: DoesFcdaMeetExtRefRestrictionsOptions = { checkOnlyBType: false },
): boolean {
  return collect(extRefRestrictionReasons(extRef, fcda, options)).allowed;
}
