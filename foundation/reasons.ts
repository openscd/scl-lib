/** Whether an operation is possible and, if not, why */
export type CheckResult =
  | { allowed: true }
  | { allowed: false; reasons: SclReasons };

export type SclReasons = Partial<{
  target: TargetReasons;
  capability: CapabilityReasons;
  limit: LimitReasons;
  identity: IdentityReasons;
  reference: ReferenceReasons;
  mapping: MappingReasons;
  restriction: RestrictionReasons;
}>;

/** Each key holds a list, never empty, as two problems can share a key */
export type Lists<Reasons> = { [Key in keyof Reasons]?: Reasons[Key][] };

/** `tag` is the element that the reason is about */
export type Reason = { tag: string };

export type TargetReasons = Lists<{
  /** The element to work on or in does not exist, e.g. no `LN0` */
  missing: Reason;
  /** It exists but has the wrong tag. `expected` lists the tags that fit */
  kind: Reason & { expected: string[] };
  /** It has the right tag but cannot be used, e.g. it is inside `Private` */
  invalid: Reason;
  /** It is not in a document */
  detached: Reason;
}>;

export type CapabilityReason = Reason & {
  service: string;
  /** Where the service is declared */
  scope: "AccessPoint" | "IED";
};
export type CapabilityReasons = Lists<{
  /** The service is not declared, so the device does not offer it */
  undeclared: Reason & { service: string };
  /** The service is declared with a maximum of 0 */
  zero: CapabilityReason;
  /** The service is declared, but not for this kind, e.g. `bufMode` */
  mode: CapabilityReason & { mode: string };
  /** The declared maximum is absent or not a whole number */
  invalid: CapabilityReason & { value: string };
}>;

export type LimitReason = Reason & {
  /** Where the elements are counted */
  scope: "AccessPoint" | "IED" | "LDevice" | "LN" | "DataSet";
  current: number;
  /** How many the operation would add. More than 1 only for report instances */
  requested: number;
  max: number;
};
export type LimitReasons = Lists<{
  /** `max`, or `maxAttributes` for an `FCDA` */
  reached: LimitReason;
  /** `maxBuf`, for a buffered `ReportControl` */
  bufferedReached: LimitReason;
}>;

/** `conflict` is the identity of the element that is in the way */
export type IdentityReason = Reason & { conflict: string };
export type IdentityReasons = Lists<{
  /** The name is used in the scope where it must be unique */
  nameTaken: IdentityReason & { name: string };
  /** The `DataTypeTemplates` id is used */
  idTaken: IdentityReason & { id: string };
  /** The `LN` instance is used, e.g. it supervises another control block */
  instanceTaken: IdentityReason & { inst: string };
  /** What the operation would add is already there, e.g. a supervision */
  alreadyPresent: IdentityReason;
}>;

export type ReferenceReasons = Lists<{
  /** `attribute`, e.g. `datSet`, points to something that does not exist */
  missing: Reason & { attribute: string; value: string };
  /** Other elements still use this one: their identities, by tag */
  inUse: Reason & { affected: Record<string, string[]> };
}>;

export type MappingReasons = Lists<{
  /** No `ConnectedAP` for the access point */
  missing: Reason & { iedName: string; apName: string };
}>;

export type Difference = {
  attribute: string;
  expected: string;
  actual: string;
};
export type RestrictionReasons = Lists<{
  /** The data does not match what is required, e.g. `pDO` of an `ExtRef` */
  mismatch: Reason & { differences: Difference[] };
  /** `valKind` or `valImport` forbids the change */
  notEditable: Reason & { attribute: string };
}>;
