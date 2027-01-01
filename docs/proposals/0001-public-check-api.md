# Proposal: a public check API

Issue: [#109](https://github.com/openscd/scl-lib/issues/109)

This document has two parts. Sections 1 to 4 define the API and need agreement. Sections 5 to 8 are the guide for anyone who writes or changes a function.  The appendix explains every failure reason.

## 1. Problem

When scl-lib cannot make an edit, it returns `null` or `[]`. The caller cannot tell why, so a plugin cannot disable a button in advance or explain the refusal to the user.

```ts
createDataSet(ln0, { attributes: { name: "DS1" } });
// null: is the name taken, or is the maximum reached?
```

## 2. The API

**Any operation that can refuse gets a check function.** The check takes the same arguments as the operation, changes nothing, and returns the reasons that prevent it. All checks share one result type and one vocabulary of reasons, so a host handles every operation in the same way.

```ts
const check = checkAddDataSet(ln0, { attributes: { name: "DS1" } });

addButton.disabled = !check.allowed;
if (!check.allowed && check.reasons.identity?.nameTaken) {
  // ask for another name
}
```

By default, a check returns as soon as it finds one reason. With `all: true`, it returns every reason it can establish. Even so, this does not guarantee for complex operations that the next operation will succeed, only that the next operation will provide further information if the previous checks are remediated.

```ts
checkAddDataSet(ln0, { attributes: { name: "DS1" }, all: true });
// {
//   allowed: false,
//   reasons: {
//     identity: { nameTaken: [{ tag: "DataSet", name: "DS1", conflict: "IED1>>LD1>DS1" }] },
//     limit: { reached: [{ tag: "DataSet", scope: "IED", current: 12, requested: 1, max: 12 }] },
//   },
// }
```

### One entry point

`check` finds the right check for an operation, so a host can handle any of them without knowing each check by name:

```ts
check(createDataSet, { all: true }, ln0, { attributes: { name: "DS1" } });
// the same result as
checkAddDataSet(ln0, { attributes: { name: "DS1" }, all: true });
```

The operation comes first, then the options of the check, then the arguments of the operation. An operation that has no check is a mistake in the call, so `check` throws.

Importing `check` brings in every operation that has one. A plugin that needs only one or two should import the named checks.

### Rules for every check

1. **A check and its operation agree.** The operation calls its check and returns `null` or `[]` when the check refuses, so each rule is written once. An empty result does not always mean a refusal: `importLNodeType` returns `[]` when the type is already there.
2. **A check reports refusals only.** Errors are not part of the result. They are thrown as ordinary JavaScript errors.
3. **`skipCheck` and `force` bypass the check in the operation, but the check itself ignores them.** A host can then show the reasons and ask the user before it forces the operation. Options that change the rules, such as `checkOnlyBType`, apply to both.
4. **A missing service means what IEC 61850 says it means.** In most cases the device does not offer the service, so the operation is refused with `capability.undeclared`. See "When a service is not declared" below. Declared limits are enforced, including `max="0"`.
5. **Reasons are unordered.** Which one is found first is not part of the API. A host that shows only one should use `all: true` and choose by category.
6. **A result is a snapshot.** Checks are synchronous and the document can change afterwards. Reasons therefore refer to elements by their `identity()` string, never by the element itself, and no function accepts an earlier result as an argument.

### When a service is not declared

IEC 61850-6:2009+AMD1:2018, 9.3.2 says of the service classes: "If they do not appear, then the services are not available at the IED." Annex G of the same part (S56) requires a system configuration tool to prohibit usage that the device does not support. For supervision, IEC 61850-7-1:2011+AMD1:2020, Annex G (normative) gives the same rule as a flow chart.

| Not declared | Operation | Result | Source |
|---|---|---|---|
| `ConfDataSet` | Add a `DataSet` | Refused | Part 6, Table 11: the maximum is the number already configured |
| `ConfDataSet`, or only its `maxAttributes` | Add an `FCDA` | Allowed | Part 6, Table 11: existing data sets may be modified, and no default is given for `maxAttributes` |
| `GOOSE`, `SMVsc`, `ConfReportControl` | Add a control block | Refused | Part 6, 9.3.2 |
| `SupSubscription` | Add an `LGOS` or `LSVS` | Refused | Part 6, Table 11, and part 7-1, Figure G.1 |
| `SupSubscription` | Use an `LGOS` or `LSVS` that supervises nothing | Allowed | As above: preconfigured ones may be used |

An IED with no `Services` element at all declares nothing, so the same table applies. The host can explain the refusal and, where the operation has `skipCheck`, let the user continue.

### What real files showed

We sampled 120 of 716 SCL files, plus the four largest. These findings shaped the rules:

| Finding | Consequence |
|---|---|
| 83 of 676 IEDs have no `Services`, and 58 files use a service that they do not declare | Undeclared services are common, so they have their own reason. A host can tell the user that the file says nothing, which is different from "full" |
| 44 `GOOSE` and 12 `SMVsc` declarations have `max="0"` | Zero is a statement about the device, with its own reason |
| Some `lnType`, `datSet` and `iedName` references have no target | A check looks only at what its own operation touches. It does not refuse because of a fault elsewhere |
| 49 of 103 files with an `ExtRef` have no `pDO` | A missing restriction does not refuse an edit |

## 3. Reasons

A reason has a category and a key, for example `limit.reached`. The category says what kind of problem it is, and is enough for a host that does not need the detail.

| Category | Question |
|---|---|
| `target` | Is there a valid place for the operation? |
| `capability` | Does the device support it, according to `Services`? |
| `limit` | Is there room within the declared maximum? |
| `identity` | Does something else already have this name, id or instance? |
| `reference` | Do the pointers involved have a target, or would the operation break one? |
| `mapping` | Does `Communication` contain what the operation needs? |
| `restriction` | Does the data itself allow the change? |

```ts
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
```

**Every key holds a list,** because one operation can meet the same problem twice. Changing `name` and `datSet` of a control block in one step, for example, can hit two names that are already taken. With a single reason for each key, the second would replace the first without anyone noticing. Most lists have one entry, but changing a key to a list after the release would break every host, so we start with lists. A key without a problem is left out, so a list is never empty. The order of its entries has no meaning (rule 5).

The appendix explains when each reason is returned and what a host can do about it.

These types are exported. **The vocabulary only grows:** we may add keys, or fields to an existing reason. We will never remove or reinterpret a key, or remove a field (this is to ensure backward compatibility).

scl-lib returns data, not sentences. A separate library, `scl-lib-utils`, will provide descriptions and translations (as required):

```ts
describe(reasons: SclReasons, options?: { locale: string }): string
```

## 4. Release

The first release adds the result types, `check` and these checks:

| Check | Operation |
|---|---|
| `checkAddDataSet` | `createDataSet` |
| `checkAddFCDA` | none: it replaces `canAddFCDA`, and is not available through `check` |
| `checkAddGSEControl` | `createGSEControl` |
| `checkAddReportControl` | `createReportControl` |
| `checkAddSampledValueControl` | `createSampledValueControl` |
| `checkInstantiateSubscriptionSupervision` | `instantiateSubscriptionSupervision` |

Checks for the other operations that can refuse, such as `subscribe`, `insertIed` and `removeDataType`, follow as separate issues.

### Compatibility

The check functions and types are new exports. Existing signatures do not change. `canAddFCDA` and `canInstantiateSubscriptionSupervision` stay, deprecated.

### Differences from scl-lib today

| | Today | This proposal |
|---|---|---|
| Why an operation was refused | Not known: `null` or `[]` | Reasons from one vocabulary |
| Asking before the operation | `canAddFCDA` and `canInstantiateSubscriptionSupervision`, which return a boolean | A check for every operation that can refuse, and `check` for any of them |
| Where the rules are | In the operations and in `can*` functions | Once, in the check. The operation calls it |

Most operations give the same result as today, including the refusal when a service is not declared. These results change:

| Case | Today | This proposal |
|---|---|---|
| Add an `FCDA` where `maxAttributes` is not declared | Refused | Allowed |
| Supervise with a free `LGOS` or `LSVS` where `SupSubscription` is not declared, or where the IED already has more than the maximum | Refused | Allowed, as no `LN` is added |
| Add an unbuffered report when `maxBuf` is reached but `max` is not | Refused, as every report is checked as if it were buffered | Allowed. `maxBuf` limits buffered reports only (part 6, Table 11) |
| Add a report with several `instances` | Checked as one instance, so the maximum can be exceeded | All instances count |
| Add a report when the maximum is reached in other `LN` or `LN0` elements | Allowed, as only the reports in the same `LN` or `LN0` are counted | Refused. Reports are counted in the whole scope, as for the other control blocks |
| Add a report where the `AccessPoint` declares `max="0"` and the `IED` a higher maximum | Allowed | Refused. The access point does not send reports (part 6, 9.3.2) |
| Ask for a new supervision `LN` (`newSupervisionLn`) at the maximum, while another one is free | Allowed, and the maximum is exceeded | Refused |
| Several subscriptions in one `subscribe` call | Each supervision is checked as if it were the only one, so the maximum can be exceeded | Supervisions added earlier in the call count. Those that do not fit are left out |

The new refusals only concern edits that go beyond what the device declares. `skipCheck` still allows them for reports.

Some existing tests expect the old results and change with them. They are in the specs for `canAddFCDA`, `canAddReportControl` (which reserves `maxBuf` instances for buffered reports) and `instantiateSubscriptionSupervision` (`newSupervisionLn` with 4 of 4 in use).

The last row must be part of the first release. Otherwise a device with one free `LGOS` and no `SupSubscription` would get new `LGOS` elements as soon as two control blocks are subscribed in one call.

scl-lib does not check two other declarations today, and the first release does not add them: `*Settings` attributes with the value `Fix`, and `ConfDataSet` with `modify="false"`. They would be new refusals, with a new `capability` key.

### Open question

`createGSEControl` and `createSampledValueControl` return only the control block when there is no `ConnectedAP`, even if the caller passed `gse` or `smv` options. In the same way, `subscribe` makes the subscription but leaves out the supervision if that is not possible. The check allows both, so the host does not learn that a part is missing. Should a check refuse, for example with `mapping.missing`, when a part that the caller asked for is not possible? This proposal leaves the behaviour as it is until that is agreed.

## 5. Creating or changing a function

**Creating an operation.** Decide first what can prevent it, and match each case to a reason in Section 3. If nothing can prevent it, it needs no check. Otherwise write the check with the operation (Section 6), and add a reason only if none fits (Section 7).

**Giving an existing operation a check.** Find every place where it returns `null` or `[]`, including any `can*` function it calls. Move each refusal into the check as a reason, then call the check from the operation. Keep its signature and return type. If a refusal changes on the way, say so in the pull request.

**Changing a rule.** Change it in the check only, and the operation follows. Consider what callers will see:

| Change | Effect on callers |
|---|---|
| Report an existing refusal in more detail | None, if only keys or fields are added |
| Allow something that was refused | Callers get an edit where they got `null` or `[]`. Mention it in the release notes |
| Refuse something that was allowed | Can break callers. Treat it as a breaking change, unless the old edit was invalid |
| Rename, remove or reinterpret a key, or remove a field | Not allowed (Section 3). Add a new key instead |

**Writing a check in a plugin.** A plugin with its own rules can return the same `CheckResult`, so its host code and `describe` work unchanged. Use only keys from Section 3. If one is missing, propose it here.

## 6. Adding a check

1. **Name it after the operation:** `checkAdd<Element>` for a `create*` function, otherwise `check<Operation>`. Put it beside the operation and export it from `index.ts`.
2. **Take the operation's arguments,** plus `all?: boolean`. Do not add an option that the operation ignores.
3. **Write each rule once,** as a generator that yields reasons. A shared helper stops after the first or collects them all.
4. **Call the check from the operation,** and delete the operation's own copy of the rules.
5. **Register it** in the map behind `check`.

```ts
// foundation/check.ts, shared by every check
export function collect(
  found: Iterable<SclReasons>,
  all = false,
): CheckResult {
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
```

```ts
// tDataSet/checkAddDataSet.ts
export function* dataSetReasons(
  parent: Element,
  options: CreateDataSetOptions = { attributes: {} },
): Generator<SclReasons> {
  const tag = "DataSet";
  const name = options.attributes.name;

  const anyLn = targetLn(parent);
  if (!anyLn) {
    yield { target: { missing: [{ tag: "LN0" }] } };
    return; // nothing else can be checked without a target
  }

  const conflict = name && childByName(anyLn, tag, name);
  if (conflict)
    yield {
      identity: {
        nameTaken: [{ tag, name, conflict: `${identity(conflict)}` }],
      },
    };

  const service = "ConfDataSet";
  const declared = declaredMax(anyLn, service);
  if (!declared) {
    yield { capability: { undeclared: [{ tag, service }] } };
    return;
  }

  const { value, scope } = declared; // value is "" if `max` is absent
  const max = Number(value);
  const current = countDataSets(anyLn, scope);
  const requested = 1;
  if (!/^\d+$/.test(value))
    yield { capability: { invalid: [{ tag, service, scope, value }] } };
  else if (max === 0) yield { capability: { zero: [{ tag, service, scope }] } };
  else if (current + requested > max)
    yield { limit: { reached: [{ tag, scope, current, requested, max }] } };
}

export function checkAddDataSet(
  parent: Element,
  options: CreateDataSetOptions & { all?: boolean } = { attributes: {} },
): CheckResult {
  return collect(dataSetReasons(parent, options), options.all);
}
```

```ts
// tDataSet/createDataSet.ts
if (!options.skipCheck && !checkAddDataSet(parent, options).allowed)
  return null;
```

```ts
// check.ts
type Operation<Args extends unknown[]> = (...args: Args) => unknown;
type Rules = (...args: any[]) => Iterable<SclReasons>;

const rules = new Map<Operation<any[]>, Rules>([
  [createDataSet, dataSetReasons],
  // one line for each operation
]);

export function check<Args extends unknown[]>(
  operation: Operation<Args>,
  options: { all?: boolean },
  ...args: Args
): CheckResult {
  const reasons = rules.get(operation);
  if (!reasons) throw new TypeError(`No check for ${operation.name}`);

  return collect(reasons(...args), options.all);
}
```

`targetLn`, `childByName`, `declaredMax` and `countDataSets` stand for small helpers. The first three can serve every family. `declaredMax` returns the text of the attribute and where the service is declared, or nothing if it is not declared.

### What to watch for

- **Stop when a precondition fails.** A missing target yields only `target.missing`, and `max="0"` yields only `capability.zero`. Reasons should be independent problems, not consequences of each other.
- **Report each problem as its own entry.** `collect` adds problems with the same key to the same list. What makes up one problem stays in one entry: `reference.inUse` names every element that uses the one to be removed, and `restriction.mismatch` names every attribute that differs.
- **Check the place that the operation would use.** Given an `IED`, `createDataSet` uses its first `LN0`. The check must look at the same one, even if another has room.
- **Count what the same call has already added.** `insertSubscriptionSupervisions` handles several supervisions in one call. It passes the rules the `LN` elements it has already used and how many it has added. These are arguments of the internal generator, not of the public check.
- **Do not change the arguments.** A host passes the same options to the check and then to the operation.
- **Check one thing at a time.** For an operation that takes a list, such as `subscribe`, the check takes one item and throws if it gets a list. The host then knows which item was refused. Each item is checked against the document as it is, so items that are allowed one by one can still conflict with each other.
- **Keep it cheap.** Hosts call checks while rendering. Do not create or clone elements, run generators such as `lnInstGenerator`, or cache results. Do cheap rules first.

### Counting rules

Limits are read from `Services` of the `AccessPoint`, or of the `IED` if the `AccessPoint` declares none.

| Attribute | Counts |
|---|---|
| `ConfDataSet@max` | `DataSet` elements in the scope |
| `ConfDataSet@maxAttributes` | `FCDA` elements in the `DataSet` |
| `GOOSE@max` | `GSEControl` elements in the scope |
| `SMVsc@max` | `SampledValueControl` elements in the scope |
| `ConfReportControl@max` | Report instances in the scope, buffered and unbuffered: the sum of `RptEnabled@max`, or 1 where it is absent |
| `ConfReportControl@maxBuf` | The same, for buffered reports only. If absent, only `max` applies |
| `SupSubscription@maxGo`, `@maxSv` | `LGOS` or `LSVS` elements in the IED. Count only if the operation adds an `LN`. One that supervises nothing can be used whatever the maximum, except 0 |

Whether `ConfReportControl@max` should count control blocks instead of instances is a separate issue. It does not affect this API.

## 7. Adding a reason

Use an existing key if one fits. The appendix says when to use each one, and which are easily confused.

If none fits, add a key:

1. Choose the category by its question in Section 3. A new category should be rare and needs its own discussion.
2. Name the constraint, not the symptom or the element. `tag` already gives the element, so `limit.reached` serves every family.
3. Include the values that were compared, so a host can explain the refusal without reading the document again.
4. Say in the doc comment where the rule comes from: the schema, a part of IEC 61850, or a decision of this library.
5. Add it to the appendix.
6. Tell `scl-lib-utils`, so that `describe` covers it.

## 8. Tests

For each check:

- One test for each reason it can return, comparing the whole reason object.
- One test with two independent problems: `all: true` returns both, and the default returns one of them. Do not assert which.
- If two problems can have the same key, one test that `all: true` returns both.
- One test with no `Services` element, with the result given in Section 2.
- One test that `check(operation, …)` gives the same result as the named check.
- One test that the check and the operation agree, over allowed and refused cases. If the operation can also return an empty result because there is nothing to do, leave those cases out:

```ts
expect(createDataSet(ln0, options) === null).to.equal(
  !checkAddDataSet(ln0, options).allowed,
);
```

## Appendix. Reasons

Every reason, when a check returns it, and what a host can do about it. The fields of each are in Section 3. "Used by" names the operations. Not all of them have a check in the first release (Section 4).

### `target`: is there a valid place for the operation?

This also covers the other elements passed to an operation, such as the source of a subscription. `tag` says which element it is.

If a `target` reason is returned, nothing else could be checked. The usual response is to disable the action.

| Reason | Returned when | Used by | What a host can do |
|---|---|---|---|
| `target.missing` | The element to work on or in does not exist. Examples: the parent contains no `LN0`, or the IED has no `LGOS` to copy | `create*` for data sets and control blocks, supervisions, `importLNodeType`, `updateLNodeType`, `removeDataType` | Ask for another parent |
| `target.kind` | The element exists but has the wrong tag. `expected` lists the tags that fit. Example: a `SubNetwork` passed to `createGSE`, which needs a `ConnectedAP` | `createGSE`, `createSMV`, `insertIed`, `subscribe`, `update*`, `remove*` | Offer the action only on elements with the expected tag |
| `target.invalid` | The tag is right, but the element cannot be used. Examples: an `ExtRef` with no `intAddr`, an `FCDA` with no `doName`, or an `IED` with no name | `subscribe`, `updateIED`, `removeIED` | Explain that the element must be corrected first |
| `target.detached` | The element has no parent in a document, for example because it was already removed | `updateDataSet` | Refresh the view and select the element again |

### `capability`: does the device support it?

These come from `Services` and describe the device. The user cannot fix them in the same dialog.

| Reason | Returned when | Used by | What a host can do |
|---|---|---|---|
| `capability.undeclared` | The service is not declared for the `AccessPoint` or the `IED`, and the operation needs it. Example: a new `GSEControl` where there is no `GOOSE` element | `create*` for data sets and control blocks, adding a supervision `LN` | Say that the file does not declare the service. If the operation has `skipCheck`, offer to continue |
| `capability.zero` | The service is declared with a maximum of 0. Example: `<GOOSE max="0"/>` | `create*` for data sets and control blocks, adding an `FCDA`, supervisions | Say that the device does not support it |
| `capability.mode` | The service is declared, but not for the kind requested. Example: a buffered report where `bufMode="unbuffered"` | `createReportControl` | Offer the kind that is supported |
| `capability.invalid` | The declared maximum is not a whole number, or a required one is absent. Example: `max="many"`. `value` gives the text found, or an empty string | As `capability.zero` | Report a fault in the file |

### `limit`: is there room?

These also come from `Services`, but here the device supports the element and is full. `current`, `requested` and `max` give the numbers. The operation is refused when `current` plus `requested` is more than `max`.

| Reason | Returned when | Used by | What a host can do |
|---|---|---|---|
| `limit.reached` | The operation would exceed the maximum. Example: a report with 3 instances where 8 of 10 are used. For an `FCDA` the maximum is `maxAttributes`, and for a supervision `maxGo` or `maxSv` | `create*` for data sets and control blocks, adding an `FCDA`, supervisions | Show "8 of 10 used, 3 more needed", and suggest removing some |
| `limit.bufferedReached` | A buffered report would exceed `maxBuf` | `createReportControl` | Suggest an unbuffered report |

### `identity`: is it already taken?

The user can usually fix these at once. `conflict` gives the identity of the element in the way, so a host can link to it.

| Reason | Returned when | Used by | What a host can do |
|---|---|---|---|
| `identity.nameTaken` | Another element has the name, in the scope where it must be unique. Example: a second `DataSet` named "DS1" in the same `LN0`. The same name in another `LN0` is not a conflict | `create*` for data sets and control blocks, `insertIed`, `update*` when the name changes | Mark the name field and ask for another |
| `identity.idTaken` | A different type in `DataTypeTemplates` has the id. An identical type is not a conflict | `importLNodeType` | Ask for another id, or whether to overwrite |
| `identity.instanceTaken` | The `LN` instance is in use. Example: the chosen `LGOS` supervises another control block | Supervisions | Offer another instance |
| `identity.alreadyPresent` | What the operation would add is already there. Examples: the control block is already supervised, or the `ExtRef` is already subscribed | Supervisions, `subscribe`, `createGSE`, `createSMV` | Show it as done, and link to it |

### `reference`: do the pointers work?

| Reason | Returned when | Used by | What a host can do |
|---|---|---|---|
| `reference.missing` | The operation needs a pointer whose target does not exist. Example: `datSet="DS2"` with no such `DataSet`. `attribute` and `value` give the pointer | `create*` and `update*` for control blocks, `subscribe` | Offer the targets that exist |
| `reference.inUse` | Other elements still use this one, so changing or removing it would affect them. `affected` lists them by tag | `removeDataType`, `removeSupervision`, `updateLNodeType`, `update*` for control blocks when `datSet` changes | List what is affected. If the operation has `force`, ask for confirmation |

### `mapping`: is `Communication` complete?

| Reason | Returned when | Used by | What a host can do |
|---|---|---|---|
| `mapping.missing` | The caller asks for a `GSE` or `SMV`, but the access point has no `ConnectedAP`. Not returned if only the control block is requested | `createGSEControl`, `createSampledValueControl`, subject to the open question in Section 4 | Suggest connecting the access point to a subnetwork first |

### `restriction`: does the data allow it?

| Reason | Returned when | Used by | What a host can do |
|---|---|---|---|
| `restriction.mismatch` | The data does not match what the element requires. `differences` lists each attribute with its expected and actual value. Example: an `ExtRef` with `pServT="GOOSE"` and a sampled value source | `subscribe` | Show both values, and offer matching data |
| `restriction.notEditable` | The file does not allow the value to be changed: `valKind` is neither `Conf` nor `RO`, or `valImport` is not `true` | Supervisions, `removeSupervision` | Say that the value is fixed by the device |

### Easily confused

| Situation | Use | Not |
|---|---|---|
| `max="0"` | `capability.zero` | `limit.reached` |
| The service is not declared | `capability.undeclared` | `capability.zero` |
| The parent exists but has the wrong tag | `target.kind` | `target.missing` |
| The parent exists but a `datSet` or `lnType` has no target | `reference.missing` | `target.missing` |
| The control block is already supervised | `identity.alreadyPresent` | `identity.nameTaken` |
| The supervision `LN` is occupied by another control block | `identity.instanceTaken` | `identity.alreadyPresent` |
| `maxBuf` is reached for a buffered report | `limit.bufferedReached` | `limit.reached` |
| `maxAttributes` is not declared, or an `ExtRef` has no restriction | no reason | any |
