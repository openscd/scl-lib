import { expect } from "chai";

import { hashElement, isEqualNode } from "./foundation.js";

function parse(xml: string): Element {
  return new DOMParser().parseFromString(xml, "application/xml")
    .documentElement;
}

const behNameFirst = `<DOType cdc="ENS" id="Beh$oscd$_c6ed035c8137b35a">
  <DA name="stVal" fc="ST" dchg="true" dupd="true" bType="Enum" type="stVal$oscd$_48ba16345b8e7f5b"/>
  <DA name="q" fc="ST" qchg="true" bType="Quality"/>
  <DA name="t" fc="ST" bType="Timestamp"/>
</DOType>`;

const behAlphabetical = `<DOType cdc="ENS" id="Beh$oscd$_c6ed035c8137b35a">
  <DA bType="Enum" dchg="true" dupd="true" fc="ST" name="stVal" type="stVal$oscd$_48ba16345b8e7f5b"/>
  <DA bType="Quality" fc="ST" name="q" qchg="true"/>
  <DA bType="Timestamp" fc="ST" name="t"/>
</DOType>`;

const sameContent: Record<string, [string, string]> = {
  "DA in DOType": [behNameFirst, behAlphabetical],
  "SDO in DOType": [
    `<DOType cdc="WYE" id="A"><SDO name="phsA" type="Z"/><SDO name="phsB" type="Y"/></DOType>`,
    `<DOType cdc="WYE" id="A"><SDO type="Z" name="phsA"/><SDO type="Y" name="phsB"/></DOType>`,
  ],
  "BDA in DAType": [
    `<DAType id="A"><BDA name="ctlNum" bType="INT8U"/><BDA name="Test" bType="BOOLEAN"/></DAType>`,
    `<DAType id="A"><BDA bType="INT8U" name="ctlNum"/><BDA bType="BOOLEAN" name="Test"/></DAType>`,
  ],
  "DO in LNodeType": [
    `<LNodeType lnClass="CILO" id="A"><DO name="Beh" type="Z"/><DO name="EnaCls" type="Y"/></LNodeType>`,
    `<LNodeType lnClass="CILO" id="A"><DO type="Z" name="Beh"/><DO type="Y" name="EnaCls"/></LNodeType>`,
  ],
};

describe("Data type comparison", () => {
  Object.entries(sameContent).forEach(([children, [ours, theirs]]) => {
    it(`ignores the XML attribute order of ${children}`, () => {
      expect(isEqualNode(parse(ours), parse(theirs))).to.be.true;
      expect(hashElement(parse(ours))).to.equal(hashElement(parse(theirs)));
    });
  });

  it("detects a missing attribute", () => {
    const withoutDupd = behNameFirst.replace(' dupd="true"', "");

    expect(isEqualNode(parse(behNameFirst), parse(withoutDupd))).to.be.false;
  });

  it("detects a changed attribute value", () => {
    const otherFc = behNameFirst.replace(
      'name="t" fc="ST"',
      'name="t" fc="MX"',
    );

    expect(isEqualNode(parse(behNameFirst), parse(otherFc))).to.be.false;
  });

  it("keeps the hash of already generated types", () => {
    expect(hashElement(parse(behNameFirst))).to.equal("c6ed035c8137b35a");
  });
});
