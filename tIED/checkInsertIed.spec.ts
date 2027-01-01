import { expect } from "chai";

import { findElement } from "../foundation/helpers.test.js";
import { check } from "../check.js";

import { checkInsertIed } from "./checkInsertIed.js";
import { insertIed } from "./insertIED.js";

const scl = findElement(
  `<SCL><IED name="IED1"/><DataTypeTemplates/></SCL>`,
  "SCL",
) as Element;

function ied(attributes: string): Element {
  return findElement(`<SCL><IED ${attributes}/></SCL>`, "IED") as Element;
}

describe("Function to check inserting an IED", () => {
  it("allows an IED with a new name", () =>
    expect(checkInsertIed(scl, ied('name="IED2"'))).to.deep.equal({
      allowed: true,
    }));

  it("reports a name that is taken", () =>
    expect(checkInsertIed(scl, ied('name="IED1"'))).to.deep.equal({
      allowed: false,
      reasons: {
        identity: {
          nameTaken: [{ tag: "IED", name: "IED1", conflict: "IED1" }],
        },
      },
    }));

  it("reports a parent that is not SCL", () =>
    expect(checkInsertIed(ied(""), ied(""))).to.deep.equal({
      allowed: false,
      reasons: { target: { kind: [{ tag: "IED", expected: ["SCL"] }] } },
    }));

  it("reports an element that is not an IED", () =>
    expect(checkInsertIed(scl, scl)).to.deep.equal({
      allowed: false,
      reasons: { target: { kind: [{ tag: "SCL", expected: ["IED"] }] } },
    }));

  it("reports both arguments when neither fits", () =>
    expect(checkInsertIed(ied(""), scl, { all: true })).to.deep.equal({
      allowed: false,
      reasons: {
        target: {
          kind: [
            { tag: "IED", expected: ["SCL"] },
            { tag: "SCL", expected: ["IED"] },
          ],
        },
      },
    }));

  it("returns only the first reason by default", () =>
    expect(checkInsertIed(ied(""), scl)).to.deep.equal({
      allowed: false,
      reasons: { target: { kind: [{ tag: "IED", expected: ["SCL"] }] } },
    }));

  it("gives the same result through check", () =>
    expect(check(insertIed, {}, scl, ied('name="IED1"'))).to.deep.equal(
      checkInsertIed(scl, ied('name="IED1"')),
    ));

  it("agrees with insertIed", () => {
    for (const name of ["IED1", "IED2"]) {
      const newIed = ied(`name="${name}"`);
      const { allowed } = checkInsertIed(scl, newIed);

      expect(allowed).to.equal(name === "IED2");
      expect(insertIed(scl, newIed).length > 0).to.equal(allowed);
    }
  });
});

describe("Function to check any operation", () => {
  it("throws for a function without a check", () => {
    function unknown(): null {
      return null;
    }

    expect(() => check(unknown, {})).to.throw(TypeError, "unknown");
  });
});
