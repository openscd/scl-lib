import { expect } from "chai";

import { collect } from "./collect.js";
import { SclReasons } from "./reasons.js";

function nameTaken(tag: string, name: string): SclReasons {
  return {
    identity: { nameTaken: [{ tag, name, conflict: `IED1>>LD1>${name}` }] },
  };
}

const controlBlock = nameTaken("GSEControl", "GOOSE1");
const dataSet = nameTaken("DataSet", "DS1");

describe("Function to collect the reasons of a check", () => {
  it("allows when there is no reason", () =>
    expect(collect([])).to.deep.equal({ allowed: true }));

  it("keeps two reasons that have the same key", () =>
    expect(collect([controlBlock, dataSet], true)).to.deep.equal({
      allowed: false,
      reasons: {
        identity: {
          nameTaken: [
            { tag: "GSEControl", name: "GOOSE1", conflict: "IED1>>LD1>GOOSE1" },
            { tag: "DataSet", name: "DS1", conflict: "IED1>>LD1>DS1" },
          ],
        },
      },
    }));

  it("does not change the reasons that it is given", () => {
    collect([controlBlock, dataSet], true);

    expect(controlBlock.identity?.nameTaken).to.have.lengthOf(1);
  });

  it("does not look for a second reason by default", () => {
    function* reasons(): Generator<SclReasons> {
      yield controlBlock;
      throw new Error("looked further");
    }

    expect(collect(reasons())).to.deep.equal({
      allowed: false,
      reasons: controlBlock,
    });
  });
});
