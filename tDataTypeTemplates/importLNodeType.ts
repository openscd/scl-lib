import { EditV2, Insert } from "@openscd/oscd-api";

import { createElement } from "../foundation/utils.js";

import { getReference } from "../tBaseElement/getReference.js";
import { hashElement, isEqualNode } from "./foundation.js";

type ImportLNodeTypeOptions = {
  overwrite?: boolean;
};

const typeTags = ["LNodeType", "DOType", "DAType", "EnumType"];

function findType(
  root: Element | null,
  tag: string,
  id: string | null,
): Element | null {
  return (
    Array.from(root?.children ?? []).find(
      (type) => type.tagName === tag && type.getAttribute("id") === id,
    ) ?? null
  );
}

/** @returns tag name of the data type that `child` refers to */
function referencedTag(child: Element): string | null {
  if (["DO", "SDO"].includes(child.tagName)) return "DOType";
  if (!["DA", "BDA"].includes(child.tagName)) return null;
  return child.getAttribute("bType") === "Enum" ? "EnumType" : "DAType";
}

/**
 * Importing `LNodeType` including all its sub data structures `DOType`,
 * `DAType` and `EnumType` including a check for duplicate data.
 *
 * Types that already exist in the target with the same content are reused. If
 * the `id` is already used for different content, the imported type gets a new
 * `id` made of the original one and a hash of its content. This also applies to
 * the `LNodeType`, so read its `id` from the returned edits.
 * @param lNodeType the `LNodeType` element to be imported
 * @param targetDoc the target XML document to import to
 * @param option.overwrite whether to replace an existing `LNodeType` with the
 * same `id` instead. The types it refers to are never replaced.
 * @returns an edit array inserting data type template
 */
export function importLNodeType(
  lNodeType: Element,
  targetDoc: XMLDocument,
  option: ImportLNodeTypeOptions = {},
): EditV2[] {
  const targetScl = targetDoc.querySelector("SCL");
  if (!targetScl) return [];

  const source = lNodeType.ownerDocument.querySelector(
    ":root > DataTypeTemplates",
  );
  const existing = targetScl.querySelector(":scope > DataTypeTemplates");
  const target = existing ?? createElement(targetDoc, "DataTypeTemplates", {});

  const newTypes: Element[] = [];
  const removes: EditV2[] = [];
  const importedIds = new Map<Element, string>();

  /** Imports `type` after the types it refers to, @returns its id in the target */
  function importType(type: Element): string {
    const known = importedIds.get(type);
    if (known) return known;

    const node = type.cloneNode(true) as Element;
    for (const child of Array.from(node.children)) {
      const tag = referencedTag(child);
      const subType = tag && findType(source, tag, child.getAttribute("type"));
      if (subType) child.setAttribute("type", importType(subType));
    }

    let id = node.getAttribute("id")!;
    let sameId = findType(target, node.tagName, id);
    if (sameId && !isEqualNode(node, sameId)) {
      if (type === lNodeType && option.overwrite) {
        removes.push({ node: sameId });
        sameId = null;
      } else {
        id = `${id}_${hashElement(node)}`;
        node.setAttribute("id", id);
        sameId = findType(target, node.tagName, id);
      }
    }

    if (!sameId) newTypes.push(node);
    importedIds.set(type, id);
    return id;
  }

  importType(lNodeType);

  const inserts: Insert[] = newTypes
    .sort((a, b) => typeTags.indexOf(a.tagName) - typeTags.indexOf(b.tagName))
    .map((node) => ({
      parent: target,
      node,
      reference: getReference(target, node.tagName),
    }));
  if (!existing)
    inserts.unshift({
      parent: targetScl,
      node: target,
      reference: getReference(targetScl, "DataTypeTemplates"),
    });

  return [...inserts, ...removes];
}
