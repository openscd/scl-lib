import { expect } from "chai";
import { Insert } from "@openscd/oscd-api";

import { isInsert, isRemove } from "@openscd/oscd-api/utils.js";

import { importLNodeType } from "./importLNodeType.js";
import {
  baseDataTypes,
  emptyBayTemplate,
  competeBayTemplate,
  invalidBayTemplate,
  hardUpdate,
} from "./importLNodeType.testfiles.js";

import { findElement, handleEdit } from "../foundation/helpers.test.js";

const emptyTemplate = findElement(emptyBayTemplate) as XMLDocument;
const completeTemplate = findElement(competeBayTemplate) as XMLDocument;
const invalidTemplate = findElement(invalidBayTemplate) as XMLDocument;
const tctrLNodeType = findElement(
  baseDataTypes,
  'LNodeType[id="Dummy.TCTR"]',
) as Element;
const mmxuLNodeType = findElement(
  baseDataTypes,
  'LNodeType[id="Dummy.MMXU"]',
) as Element;
const tctrHardUpdate = findElement(
  hardUpdate,
  'LNodeType[id="Dummy.TCTR"]',
) as Element;

describe("Function to import LNodeType with its sub data", () => {
  it("is returning an empty string on invalid SCL files", () => {
    const edits = importLNodeType(tctrLNodeType, invalidTemplate);

    expect(edits.length).to.equal(0);
  });

  it("is inserting the LNodeType element itself when missing", () => {
    const edits = importLNodeType(tctrLNodeType, emptyTemplate) as Insert[];

    expect(edits.length).to.equal(6);
    expect((edits[1].node as Element).tagName).to.equal(tctrLNodeType.tagName);
  });

  it("is inserting DataTypeTemplate element when missing", () => {
    const edits = importLNodeType(tctrLNodeType, emptyTemplate) as Insert[];

    expect(edits.length).to.equal(6);
    expect((edits[0].node as Element).tagName).to.equal("DataTypeTemplates");
  });

  it("can deal with structure DOs and DAs", () => {
    const edits = importLNodeType(mmxuLNodeType, completeTemplate);

    expect(edits.length).to.equal(14);
  });

  it("is checking for duplicate data types", () => {
    const edits = importLNodeType(tctrLNodeType, completeTemplate) as Insert[];

    expect(edits.length).to.equal(0);
  });

  it("does not cut out data type from the base project", () => {
    const edits = importLNodeType(mmxuLNodeType, emptyTemplate) as Insert[];

    edits.forEach((edit) => expect(edit.node.isConnected).to.be.false);
  });

  it("insert when not duplicate", () => {
    const edits = importLNodeType(tctrHardUpdate, completeTemplate) as Insert[];

    expect(edits.length).to.equal(1);
  });

  it("allows to overwrite existing LNodeType", () => {
    const edits1 = importLNodeType(tctrHardUpdate, completeTemplate, {
      overwrite: true,
    }) as Insert[];

    expect(edits1.length).to.equal(2);

    expect(edits1[0]).to.satisfies(isInsert);
    expect(edits1[1]).to.satisfies(isRemove);

    const edits2 = importLNodeType(tctrHardUpdate, completeTemplate, {
      overwrite: false,
    }) as Insert[];

    expect(edits2.length).to.equal(1);

    expect(edits2[0]).to.satisfies(isInsert);
  });

  it("does not insert existing types that only differ in XML attribute order", () => {
    const toDoc = (das: string) =>
      new DOMParser().parseFromString(
        `<SCL xmlns="http://www.iec.ch/61850/2003/SCL"><DataTypeTemplates>
          <LNodeType lnClass="CILO" id="CILO"><DO name="Beh" type="Beh"/></LNodeType>
          <DOType cdc="ENS" id="Beh">${das}</DOType>
        </DataTypeTemplates></SCL>`,
        "application/xml",
      );
    const library = toDoc(
      `<DA bType="INT32" fc="ST" name="stVal"/>
       <DA bType="Quality" fc="ST" name="q"/>`,
    );
    const target = toDoc(
      `<DA name="stVal" fc="ST" bType="INT32"/>
       <DA name="q" fc="ST" bType="Quality"/>`,
    );

    const edits = importLNodeType(library.querySelector("LNodeType")!, target);

    expect(edits.length).to.equal(0);
  });

  describe("when the target already uses the ids", () => {
    const behDO = `<DO name="Beh" type="Beh"/>`;

    function toDoc(dos: string, behBType = "Enum"): XMLDocument {
      return new DOMParser().parseFromString(
        `<SCL xmlns="http://www.iec.ch/61850/2003/SCL"><DataTypeTemplates>
          <LNodeType lnClass="CILO" id="CILO">${dos}</LNodeType>
          <DOType cdc="ENS" id="Beh"><DA name="stVal" fc="ST" bType="${behBType}" type="BehKind"/></DOType>
          <EnumType id="BehKind"><EnumVal ord="1">on</EnumVal></EnumType>
        </DataTypeTemplates></SCL>`,
        "application/xml",
      );
    }

    function lNodeType(doc: XMLDocument): Element {
      return doc.querySelector("LNodeType")!;
    }

    function ids(doc: XMLDocument, tag: string): string[] {
      return Array.from(doc.querySelectorAll(`DataTypeTemplates > ${tag}`)).map(
        (type) => type.getAttribute("id")!,
      );
    }

    [
      { content: "identical", dos: behDO },
      { content: "reordered", dos: `<DO type="Beh" name="Beh"/>` },
    ].forEach(({ content, dos }) =>
      it(`keeps the LNodeType when overwriting with ${content} content`, () => {
        const target = toDoc(behDO);
        const existing = lNodeType(target);

        const edits = importLNodeType(lNodeType(toDoc(dos)), target, {
          overwrite: true,
        });

        expect(edits.length).to.equal(0);
        expect(lNodeType(target) === existing).to.be.true;
      }),
    );

    it("gives a different LNodeType a new id", () => {
      const target = toDoc(behDO);
      const library = toDoc(`${behDO}<DO name="EnaOpn" type="Beh"/>`);

      handleEdit(importLNodeType(lNodeType(library), target));

      const lNodeTypeIds = ids(target, "LNodeType");
      expect(lNodeTypeIds).to.have.lengthOf(2);
      expect(lNodeTypeIds).to.include("CILO");
      expect(lNodeTypeIds.find((id) => id !== "CILO")).to.match(
        /^CILO_[0-9a-f]{16}$/,
      );
      expect(ids(target, "DOType")).to.deep.equal(["Beh"]);
    });

    it("gives a different sub type a new id and updates its references", () => {
      const target = toDoc(behDO);
      const library = toDoc(behDO, "INT32");

      handleEdit(
        importLNodeType(lNodeType(library), target, { overwrite: true }),
      );

      const newDoTypeId = ids(target, "DOType").find((id) => id !== "Beh")!;
      expect(newDoTypeId).to.match(/^Beh_[0-9a-f]{16}$/);
      expect(ids(target, "DOType")).to.have.lengthOf(2);
      expect(ids(target, "LNodeType")).to.deep.equal(["CILO"]);
      expect(
        lNodeType(target).querySelector("DO")!.getAttribute("type"),
      ).to.equal(newDoTypeId);
    });

    it("reuses the types when importing again", () => {
      const target = toDoc(behDO);
      const library = toDoc(behDO, "INT32");

      handleEdit(importLNodeType(lNodeType(library), target));

      expect(importLNodeType(lNodeType(library), target).length).to.equal(0);
    });

    it("does not change the source document", () => {
      const library = toDoc(behDO, "INT32");
      const before = library.documentElement.outerHTML;

      handleEdit(importLNodeType(lNodeType(library), toDoc(behDO)));

      expect(library.documentElement.outerHTML).to.equal(before);
    });

    it("imports the sub types of a detached LNodeType", () => {
      const library = toDoc(behDO);
      const target = new DOMParser().parseFromString(
        `<SCL xmlns="http://www.iec.ch/61850/2003/SCL"/>`,
        "application/xml",
      );

      const detached = lNodeType(library).cloneNode(true) as Element;
      handleEdit(importLNodeType(detached, target));

      expect(ids(target, "DOType")).to.deep.equal(["Beh"]);
      expect(ids(target, "EnumType")).to.deep.equal(["BehKind"]);
    });
  });
});
