/**
 * Checks if the node is fully inside the range
 *
 * @param node - node to check
 * @param range - range to check
 * @returns true if the node is fully contained within the range
 */
export function isNodeInsideRange(node: ChildNode, range: Range): boolean {
  const parent = node.parentNode;

  if (parent === null) {
    return false;
  }

  const index = Array.from(parent.childNodes).indexOf(node);

  return range.comparePoint(parent, index) === 0 && range.comparePoint(parent, index + 1) === 0;
}
