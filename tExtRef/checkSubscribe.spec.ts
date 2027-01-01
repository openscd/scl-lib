import { expect } from "chai";

import { findElement } from "../foundation/helpers.test.js";
import { SclReasons } from "../foundation/reasons.js";
import { check } from "../check.js";

import { subscriptionEd1, subscriptionEd2 } from "./subscribe.testfiles.js";
import { checkSubscribe } from "./checkSubscribe.js";
import { Connection, subscribe } from "./subscribe.js";

const docEd1 = findElement(subscriptionEd1) as XMLDocument;
const docEd2 = findElement(subscriptionEd2) as XMLDocument;

function connection(
  sink: string,
  fcda: string,
  controlBlock?: string,
  doc = docEd2,
): Connection {
  const get = (selector: string): Element => {
    const element = doc.querySelector(selector);
    if (!element) throw new Error(`nothing matches ${selector}`);
    return element;
  };

  return {
    sink: get(sink),
    source: {
      fcda: get(fcda),
      controlBlock: controlBlock ? get(controlBlock) : undefined,
    },
  };
}

function reasons(connection: Connection): SclReasons {
  const result = checkSubscribe(connection, { all: true });
  if (result.allowed) throw new Error("expected a refusal");
  return result.reasons;
}

const goose = 'GSEControl[name="GOOSE1"]';
const pos = 'FCDA[desc="goose1stVal"]';
const posQ = 'FCDA[desc="goose1q"]';
const current = 'FCDA[ldInst="Measurement"][doName="A.phsA"]';
const restricted = 'ExtRef[intAddr="someRestrictedExtRef"]';

describe("Function to check a subscription", () => {
  it("allows a valid connection", () =>
    expect(checkSubscribe(connection(restricted, pos, goose))).to.deep.equal({
      allowed: true,
    }));

  it("reports a sink with the wrong tag", () =>
    expect(reasons(connection("LDevice", posQ))).to.deep.equal({
      target: {
        kind: [{ tag: "LDevice", expected: ["ExtRef", "Inputs", "LN", "LN0"] }],
      },
    }));

  it("reports an ExtRef without intAddr", () =>
    expect(
      reasons(connection('ExtRef[desc="missingIntAddr"]', posQ)),
    ).to.deep.equal({ target: { invalid: [{ tag: "ExtRef" }] } }));

  it("reports a FCDA that lacks data", () =>
    expect(
      reasons(
        connection("Inputs", 'FCDA[desc="missingDoName"]', undefined, docEd1),
      ),
    ).to.deep.equal({ target: { invalid: [{ tag: "FCDA" }] } }));

  it("reports an orphan FCDA", () => {
    const { sink, source } = connection("Inputs", posQ);
    const fcda = source.fcda.cloneNode(true) as Element;

    expect(reasons({ sink, source: { fcda } })).to.deep.equal({
      target: { invalid: [{ tag: "FCDA" }] },
    });
  });

  it("reports an ExtRef that is already subscribed", () =>
    expect(
      reasons(connection('ExtRef[desc="subscribedExtRef"]', posQ, goose)),
    ).to.deep.equal({
      identity: {
        alreadyPresent: [
          {
            tag: "ExtRef",
            conflict: "GOOSE_Subscriber>>Earth_Switch> CILO 1>someIntAddr[0]",
          },
        ],
      },
    }));

  it("reports restrictions that are not in the namespace", () => {
    const { sink, source } = connection(restricted, pos, goose);
    const extRef = sink.cloneNode(true) as Element;
    extRef.setAttribute("pDO", "NotADataObject");

    expect(reasons({ sink: extRef, source })).to.deep.equal({
      reference: {
        missing: [
          {
            tag: "ExtRef",
            attribute: "pDO",
            value: "NotADataObject.stVal",
          },
        ],
      },
    });
  });

  it("reports a FCDA without data type", () =>
    expect(
      reasons(
        connection(
          'ExtRef[intAddr="validAnalogue"]',
          'FCDA[ldInst="NonExistingLDinst"]',
        ),
      ),
    ).to.deep.equal({
      reference: {
        missing: [
          {
            tag: "FCDA",
            attribute: "doName",
            value: "A.phsA.cVal.mag.f",
          },
        ],
      },
    }));

  it("reports every difference to the restrictions", () =>
    expect(
      reasons(connection('ExtRef[intAddr="wrongAnalogue"]', pos, goose)),
    ).to.deep.equal({
      restriction: {
        mismatch: [
          {
            tag: "ExtRef",
            differences: [
              { attribute: "pServT", expected: "SMV", actual: "GOOSE" },
              { attribute: "pLN", expected: "MMXU", actual: "CSWI" },
              { attribute: "pDO", expected: "CMV", actual: "DPC" },
              { attribute: "pDA", expected: "FLOAT32", actual: "Dbpos" },
            ],
          },
        ],
      },
    }));

  it("reports fewer differences with checkOnlyBType", () => {
    const wrongLn = connection(
      'ExtRef[intAddr="invalAnalogue1"]',
      current,
      "ReportControl",
    );

    expect(
      reasons(wrongLn).restriction?.mismatch?.[0].differences,
    ).to.deep.equal([{ attribute: "pLN", expected: "PTOC", actual: "MMXU" }]);
    expect(checkSubscribe(wrongLn, { checkOnlyBType: true }).allowed).to.be
      .true;
  });

  it("returns independent reasons together only when asked", () => {
    const { sink, source } = connection(restricted, posQ, goose);
    const extRef = sink.cloneNode(true) as Element;
    extRef.setAttribute("iedName", "Publisher");
    const both = { sink: extRef, source };

    expect(reasons(both)).to.have.all.keys("identity", "restriction");

    const first = checkSubscribe(both);
    expect(first.allowed).to.be.false;
    if (!first.allowed) expect(Object.keys(first.reasons)).to.have.lengthOf(1);
  });

  it("ignores force, so that the reasons can be shown before", () =>
    expect(
      checkSubscribe(connection('ExtRef[desc="missingIntAddr"]', posQ), {
        force: true,
      }).allowed,
    ).to.be.false);

  it("gives the same result through check", () => {
    const options = {
      force: false,
      ignoreSupervision: false,
      checkOnlyBType: false,
    };
    const conn = connection('ExtRef[intAddr="wrongAnalogue"]', pos, goose);

    expect(check(subscribe, { all: true }, conn, options)).to.deep.equal(
      checkSubscribe(conn, { ...options, all: true }),
    );
  });

  it("throws with several connections", () =>
    expect(() =>
      check(subscribe, {}, [connection(restricted, pos, goose)]),
    ).to.throw(TypeError, "one connection"));

  it("agrees with subscribe", () => {
    const outcomes = new Set<boolean>();
    const fcdas = Array.from(docEd2.querySelectorAll("FCDA"));

    for (const sink of docEd2.querySelectorAll("ExtRef, Inputs, LDevice"))
      for (const fcda of fcdas) {
        const conn = { sink, source: { fcda } };
        const { allowed } = checkSubscribe(conn);

        expect(subscribe(conn).length > 0).to.equal(allowed);
        outcomes.add(allowed);
      }

    expect(outcomes.size).to.equal(2);
  });
});
