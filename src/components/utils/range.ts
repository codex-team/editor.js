/**
 * TypeScript 5.0 DOM types in this repo do not include the standard caret hit-test.
 * Newer TypeScript already declares it, and the signatures merge.
 */
declare global {
  interface Document {
    caretPositionFromPoint(x: number, y: number): {
      offsetNode: Node;
      offset: number;
    } | null;
  }
}

/**
 * Return a collapsed Range at the pointer, or null when the browser cannot resolve that point.
 *
 * Drop uses this to place the caret before Paste inserts the text.
 * Paste writes at the current selection, and clientX/clientY are screen coordinates, not a text position.
 * caretPositionFromPoint turns those coordinates into a node and offset.
 *
 * @param {DragEvent} dropEvent - drop event
 * @returns {Range | null}
 */
export function getRangeAtPoint(dropEvent: DragEvent): Range | null {
  const eventDocument = (dropEvent.target instanceof Node ? dropEvent.target.ownerDocument : null) ?? document;
  const position = eventDocument.caretPositionFromPoint?.(dropEvent.clientX, dropEvent.clientY);

  if (position === undefined || position === null) {
    return null;
  }

  const { offsetNode, offset } = position;
  const maxOffset = offsetNode.nodeType === Node.TEXT_NODE
    ? (offsetNode.nodeValue ?? '').length
    : offsetNode.childNodes.length;

  /**
   * caretPositionFromPoint reports a character offset for an input or textarea.
   * Those elements have no child nodes, so setStart throws IndexSizeError and the drop never reaches Paste.
   */
  if (offset > maxOffset) {
    return null;
  }

  const range = eventDocument.createRange();

  range.setStart(offsetNode, offset);
  range.collapse(true);

  return range;
}
