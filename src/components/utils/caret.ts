import $, { isCollapsedWhitespaces } from '../dom';

/**
 * Returns TextNode containing a caret and a caret offset in it
 * Returns null if there is no caret set
 *
 * Handles a case when focusNode is an ElementNode and focusOffset is a child index,
 * returns child node with focusOffset index as a new focusNode
 */
export function getCaretNodeAndOffset(): [ Node | null, number ] {
  const selection = window.getSelection();

  if (selection === null) {
    return [null, 0];
  }

  let focusNode = selection.focusNode;
  let focusOffset = selection.focusOffset;

  if (focusNode === null) {
    return [null, 0];
  }

  /**
   * Case when focusNode is an Element (or Document). In this case, focusOffset is a child index.
   * We need to return child with focusOffset index as a new focusNode.
   *
   * <div>|hello</div> <---- Selection references to <div> instead of text node
   *
   *
   */
  if (focusNode.nodeType !== Node.TEXT_NODE && focusNode.childNodes.length > 0) {
    /**
     * In normal cases, focusOffset is a child index.
     */
    if (focusNode.childNodes[focusOffset]) {
      focusNode = focusNode.childNodes[focusOffset];
      focusOffset = 0;
    /**
     * But in Firefox, focusOffset can be 1 with the single child.
     */
    } else {
      focusNode = focusNode.childNodes[focusOffset - 1];
      focusOffset = focusNode.textContent.length;
    }
  }

  return [focusNode, focusOffset];
}

/**
 * Checks content at left or right of the passed node for emptiness.
 *
 * Visible text and line breaks are content:
 *  - "left": any `<br>` before the passed point ends a line above it, so it is content
 *  - "right": a `<br>` that ends the line the point is in renders nothing after it
 *    (`abc|<br>`, a placeholder `|<br>`), so it is ignored. Any other `<br>` renders a line
 *    (`abc|<br><br>`, `<div>abc|</div><div><br></div>`, `<div>abc|</div><br>`), so it is content
 *
 * @param contenteditable - The contenteditable element containing the nodes.
 * @param fromNode - The starting node to check from.
 * @param offsetInsideNode - The offset inside the starting node.
 * @param direction - The direction to check ('left' or 'right').
 * @returns true if adjacent content is empty, false otherwise.
 */
export function checkContenteditableSliceForEmptiness(contenteditable: HTMLElement, fromNode: Node, offsetInsideNode: number, direction: 'left' | 'right'): boolean {
  const range = document.createRange();

  /**
   * Caret can't be inside a void element (for example, Firefox reports `<br>` as the focus node), so use the point before it
   */
  const voidElementParent = fromNode.parentNode;

  if (fromNode !== contenteditable && voidElementParent !== null && $.isSingleTag(fromNode as HTMLElement)) {
    offsetInsideNode = Array.from(voidElementParent.childNodes).indexOf(fromNode as ChildNode);
    fromNode = voidElementParent;
  }

  /**
   * In case of "left":
   * Set range from the start of the contenteditable to the passed offset
   */
  if (direction === 'left') {
    range.setStart(contenteditable, 0);
    range.setEnd(fromNode, offsetInsideNode);

  /**
   * In case of "right":
   * Set range from the passed offset to the end of the contenteditable
   */
  } else {
    range.setStart(fromNode, offsetInsideNode);
    range.setEnd(contenteditable, contenteditable.childNodes.length);
  }

  /**
   * Clone the range's content and check its text content
   */
  const clonedContent = range.cloneContents();
  const tempDiv = document.createElement('div');

  tempDiv.appendChild(clonedContent);

  const lineBreaks = Array.from(contenteditable.querySelectorAll('br'))
    .filter((lineBreak) => isNodeInsideRange(lineBreak, range));

  if (direction === 'left' && lineBreaks.length > 0) {
    return false;
  }

  if (direction === 'right' && lineBreaks.length > 0) {
    const [firstLineBreak, ...nextLineBreaks] = lineBreaks;
    const toFirstLineBreak = range.cloneRange();

    toFirstLineBreak.setEndBefore(firstLineBreak);

    /**
     * The first <br> ends the caret line only if there is no block element (another line) before it
     */
    const endsCaretLine = toFirstLineBreak.cloneContents().querySelector($.blockElements.join(',')) === null;

    if (nextLineBreaks.length > 0 || !endsCaretLine) {
      return false;
    }
  }

  const textContent = tempDiv.textContent || '';

  /**
   * In HTML there are two types of whitespaces:
   * - visible (&nbsp;)
   * - invisible (trailing spaces, tabs, etc.)
   *
   * If text contains only invisible whitespaces, it is considered to be empty
   */
  return isCollapsedWhitespaces(textContent);
}

/**
 * Checks if the node is fully inside the range
 *
 * @param node - node to check
 * @param range - range to check
 */
function isNodeInsideRange(node: ChildNode, range: Range): boolean {
  const parent = node.parentNode;

  if (parent === null) {
    return false;
  }

  const index = Array.from(parent.childNodes).indexOf(node);

  return range.comparePoint(parent, index) === 0 && range.comparePoint(parent, index + 1) === 0;
}

/**
 * Returns the contenteditable the input belongs to.
 * When a contenteditable contains block elements, each of them is a separate input (see Dom.findAllInputs),
 * but the caret moves through all of them natively, so the boundaries are the ones of the contenteditable
 *
 * @param input - Block input
 */
function getInputContenteditable(input: HTMLElement): HTMLElement {
  return input.closest<HTMLElement>('[contenteditable="true"]') ?? input;
}

/**
 * Checks if caret is at the start of the passed input
 *
 * Cases:
 *  Native input:
 *   - if offset is 0, caret is at the start
 *  Contenteditable:
 *   - caret at the first text node and offset is 0 — caret is at the start
 *   - caret not at the first text node — we need to check left siblings for emptiness
 *   - caret offset > 0, but all left part is visible (nbsp) — caret is not at the start
 *   - caret offset > 0, but all left part is invisible (whitespaces) — caret is at the start
 *
 * @param input - input where caret should be checked
 */
export function isCaretAtStartOfInput(input: HTMLElement): boolean {
  const firstNode = $.getDeepestNode(input);

  if (firstNode === null) {
    return true;
  }

  /**
   * In case of native input, we simply check if offset is 0
   */
  if ($.isNativeInput(firstNode)) {
    return (firstNode as HTMLInputElement).selectionEnd === 0;
  }

  const contenteditable = getInputContenteditable(input);

  /**
   * An empty input is at the start, unless it is an (empty) line with other lines around
   */
  if (contenteditable === input && $.isEmpty(input)) {
    return true;
  }

  const [caretNode, caretOffset] = getCaretNodeAndOffset();

  /**
   * If there is no selection, caret is not at the start
   */
  if (caretNode === null) {
    return false;
  }

  /**
   * If there is nothing visible to the left of the caret, it is considered to be at the start
   */
  return checkContenteditableSliceForEmptiness(contenteditable, caretNode, caretOffset, 'left');
}

/**
 * Checks if caret is at the end of the passed input
 *
 * Cases:
 * Native input:
 * - if offset is equal to value length, caret is at the end
 * Contenteditable:
 * - caret at the last text node and offset is equal to text length — caret is at the end
 * - caret not at the last text node — we need to check right siblings for emptiness
 * - caret offset < text length, but all right part is visible (nbsp) — caret is at the end
 * - caret offset < text length, but all right part is invisible (whitespaces) — caret is at the end
 *
 * @param input - input where caret should be checked
 */
export function isCaretAtEndOfInput(input: HTMLElement): boolean {
  const lastNode = $.getDeepestNode(input, true);

  if (lastNode === null) {
    return true;
  }

  /**
   * In case of native input, we simply check if offset is equal to value length
   */
  if ($.isNativeInput(lastNode)) {
    return (lastNode as HTMLInputElement).selectionEnd === (lastNode as HTMLInputElement).value.length;
  }

  const [caretNode, caretOffset] = getCaretNodeAndOffset();

  /**
   * If there is no selection, caret is not at the end
   */
  if (caretNode === null) {
    return false;
  }

  /**
   * If there is nothing visible to the right of the caret, it is considered to be at the end
   */
  return checkContenteditableSliceForEmptiness(getInputContenteditable(input), caretNode, caretOffset, 'right');
}
