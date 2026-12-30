# scl-lib

[![npm version](https://img.shields.io/npm/v/@openscd/scl-lib.svg)](https://www.npmjs.com/package/@openscd/scl-lib)
[![Test](https://github.com/openscd/scl-lib/actions/workflows/test-branch.yml/badge.svg)](https://github.com/openscd/scl-lib/actions/workflows/test-branch.yml)
[![Release](https://github.com/openscd/scl-lib/actions/workflows/release.yml/badge.svg)](https://github.com/openscd/scl-lib/actions/workflows/release.yml)
[![Released with release-please](https://img.shields.io/badge/released%20with-release--please-blue.svg)](https://github.com/googleapis/release-please)
[![License](https://img.shields.io/npm/l/@openscd/scl-lib.svg)](https://github.com/openscd/scl-lib/blob/main/LICENSE)

This repository - SclLib - is a collection of TypeScript functions, that allow to faster develop modules for SCL editing.

- [API documentation](https://openscd.github.io/scl-lib/)
- [Contributing](https://github.com/openscd/scl-lib/blob/main/CONTRIBUTING.md)

## Installation

```sh
npm install @openscd/scl-lib
```

The library is made for the browser and is published as ES modules. It loads the file `nsd.json` relative to its own location when it is first imported. If you bundle your code, the bundler has to:

- copy files referenced with `new URL("...", import.meta.url)`. For Rollup, use [`@web/rollup-plugin-import-meta-assets`](https://modern-web.dev/docs/building/rollup-plugin-import-meta-assets/).
- support top-level `await`, i.e. target ES2022 or newer.

## Content

SclLib is primarily exporting functions, that allow to manipulate SCL elements.
There are various types of functions you can find in this library grouped into:

- <u>element creation</u>: Those functions are triggered by the wish to create a valid SCL element. Those functions do check primarily whether limitation to create such an element are met.

  - The input is the parent/ancestor element and and an options object defining a user-defined configuration of the element to be created.
  - The output is a delta compared to the current SCL

- <u>edit checks</u>: Those function are triggered by the wish to edit a specific SCL element, e.g. `GSEControl`.

  - The input is a delta to the actual SCL formulated as `SetAttributes`, `Insert` or `Remove`.
  - The output is a corrected delta formulated as an array of `SetAttributes`, `Insert` or `Remove`. The difference between the input and output contains expertise related to IEC 61850-6.

- <u>generators</u>: Generator functions that allow to dynamically create unique value such as MAC-addresses, APPID and others

## Usage

The functions do not change the document. They return edits, which you then apply with an editor. This means you can inspect, combine or discard them first, and the editor can undo them.

These examples use the editor from [`@openscd/oscd-editor`](https://www.npmjs.com/package/@openscd/oscd-editor) (`npm install @openscd/oscd-editor`). They build on each other and start from this shortened SCL document:

```ts
import { XMLEditor } from "@openscd/oscd-editor";
import {
  find,
  findControlBlockSubscription,
  identity,
  subscribe,
  updateIED,
} from "@openscd/scl-lib";

const doc = new DOMParser().parseFromString(
  `<SCL xmlns="http://www.iec.ch/61850/2003/SCL" version="2007" revision="B" release="4">
    <IED name="Publisher">
      <AccessPoint name="AP1"><Server><LDevice inst="LD0">
        <LN0 lnClass="LLN0" inst="" lnType="LLN0">
          <DataSet name="TripData">
            <FCDA ldInst="LD0" prefix="" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
          </DataSet>
          <GSEControl name="Trip" datSet="TripData" appID="Trip"/>
        </LN0>
      </LDevice></Server></AccessPoint>
    </IED>
    <IED name="Subscriber">
      <AccessPoint name="AP1"><Server><LDevice inst="LD0">
        <LN0 lnClass="LLN0" inst="" lnType="LLN0">
          <Inputs><ExtRef intAddr="TripInput"/></Inputs>
        </LN0>
      </LDevice></Server></AccessPoint>
    </IED>
  </SCL>`,
  "application/xml",
);

const editor = new XMLEditor();
```

### Subscribe an ExtRef to a DataSet

Connect the `ExtRef` to one entry (`FCDA`) of the `DataSet` and to the control block that sends it:

```ts
const extRef = doc.querySelector('ExtRef[intAddr="TripInput"]')!;
const fcda = doc.querySelector('DataSet[name="TripData"] > FCDA')!;
const controlBlock = find(doc, "GSEControl", "Publisher>>LD0>Trip")!;

const subscribeEdits = subscribe({
  sink: extRef,
  source: { fcda, controlBlock },
});
editor.commit(subscribeEdits, { title: "Subscribe to trip" });

extRef.getAttribute("iedName"); // "Publisher"
extRef.getAttribute("srcCBName"); // "Trip"
```

To connect several at once, pass an array to a single `subscribe` call. Edits are based on the document as it is at the time of the call, so separate calls do not know about each other until their edits are applied.

### Find all subscriptions to a control block

```ts
const subscribers = findControlBlockSubscription(controlBlock);

subscribers.map((subscriber) => identity(subscriber.closest("IED"))); // ["Subscriber"]
```

### Rename an IED

`updateIED` also updates the references to the IED, such as the `ExtRef` from the first example:

```ts
const ied = find(doc, "IED", "Publisher")!;

const renameEdits = updateIED({
  element: ied,
  attributes: { name: "Bay1Protection" },
});
editor.commit(renameEdits, { title: "Rename Publisher" });

extRef.getAttribute("iedName"); // "Bay1Protection"

editor.undo();

extRef.getAttribute("iedName"); // "Publisher"
```

### In an OpenSCD plugin

In a plugin, OpenSCD owns the document and the editor. Commit the edits with the `editor` property that it sets on your plugin:

```ts
this.editor.commit(renameEdits, { title: "Rename Publisher" });
```

Or dispatch them as an event:

```ts
import { newEditEventV2 } from "@openscd/oscd-api/utils.js";

this.dispatchEvent(newEditEventV2(renameEdits, { title: "Rename Publisher" }));
```

The [plugin API](https://github.com/openscd/oscd-api/blob/main/docs/plugin-api.md) describes both.
