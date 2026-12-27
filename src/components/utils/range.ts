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

  const range = eventDocument.createRange();

  range.setStart(position.offsetNode, position.offset);
  range.collapse(true);

  return range;
}
