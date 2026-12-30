import { EditV2 } from "@openscd/oscd-api";

import { importLNodeType } from "./importLNodeType.js";
import { updateLnType } from "../tSubstation/updateLnType.js";

function findExistingLNodeType(
  lNodeType: Element,
  targetDoc: XMLDocument,
): Element | null {
  const targetScl = targetDoc.querySelector("SCL");
  if (!targetScl) return null;
  return targetScl.querySelector(
    `:root > DataTypeTemplates > LNodeType[id="${lNodeType.getAttribute(
      "id",
    )}"]`,
  );
}

export function updateLNodeType(
  lNodeType: Element,
  targetDoc: XMLDocument,
): EditV2[] {
  // Find existing LNodeType in targetDoc
  const existingLNodeType = findExistingLNodeType(lNodeType, targetDoc);
  if (!existingLNodeType) return [];

  // Import the new one including its children
  const edits = importLNodeType(lNodeType, targetDoc, { overwrite: true });

  // Update the substation section
  const removes = updateLnType(lNodeType, targetDoc);

  return [...edits, ...removes];
}
