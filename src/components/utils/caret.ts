import $, { isCollapsedWhitespaces } from '../dom';
import { isNodeInsideRange } from './range';

/**
 * Returns the node and offset representing the current caret position.
 *
 * Never returns a position inside a void element (`<br>`, `<img>`, etc.):
 * if the browser reports such a node as `focusNode` (Firefox may do this for `<br>`),
 * the position is normalized to [parent, childIndex].
 *
 * An empty element that can have children, such as an empty contenteditable,
 * is returned as [element, 0], so the position stays inside it.
 * @returns [node, offset] or [null, 0] if there is no selection
 */
export function getCaretNodeAndOffset(): [ Node | null, number ] {
  const selection = window.getSelection();

  if (selection === null || selection.focusNode === null) {
    return [null, 0];
  }

  let focusNode = selection.focusNode;
  let focusOffset = selection.focusOffset;

  /**
   * Case when focusNode is a text node: return it directly with the offset
   */
  if (focusNode.nodeType === Node.TEXT_NODE) {
    return [focusNode, focusOffset];
  }

  /**
   * Case when focusNode is an Element. focusOffset is a child index.
   * We need to descend to find the actual position, but never return a position
   * inside a void element or childless element.
   */
  const element = focusNode as Element;

  /**
   * If the element has no children, we can't descend further.
   *
   * A void element (Firefox may report `<br>` as focusNode) cannot hold a caret,
   * so use the position before it in the parent.
   * An empty element that can have children (an empty contenteditable) stays
   * as [element, 0], so the position does not leave the element.
   */
  if (element.childNodes.length === 0) {
    if ($.isSingleTag(element as HTMLElement)) {
      const parent = element.parentNode;

      if (parent !== null) {
        const index = Array.from(parent.childNodes).indexOf(element as ChildNode);

        return [parent, index];
      }
    }

    return [focusNode, 0];
  }

  /**
   * focusOffset points between children: before childNodes[focusOffset]
   * or after the last child if focusOffset === childNodes.length
   */
  if (focusOffset < element.childNodes.length) {
    const childAtOffset = element.childNodes[focusOffset];

    /**
     * If the child is a text node, descend into it
     */
    if (childAtOffset.nodeType === Node.TEXT_NODE) {
      return [childAtOffset, 0];
    }

    /**
     * If the child is a void element (br, img, etc.) or has no children,
     * we can't descend into it. Return the position before it.
     */
    if ($.isSingleTag(childAtOffset as HTMLElement) || childAtOffset.childNodes.length === 0) {
      return [element, focusOffset];
    }

    /**
     * Otherwise, descend to the deepest text node at the start of this child
     */
    const deepest = $.getDeepestNode(childAtOffset, false);

    if (deepest !== null && deepest.nodeType === Node.TEXT_NODE) {
      return [deepest, 0];
    }

    /**
     * If we can't find a text node, return the position before the child
     */
    return [element, focusOffset];
  } else {
    /**
     * focusOffset === childNodes.length (or beyond in Firefox):
     * the caret is after the last child
     */
    const lastChild = element.childNodes[element.childNodes.length - 1];

    /**
     * If the last child is a text node, return its end
     */
    if (lastChild.nodeType === Node.TEXT_NODE) {
      return [lastChild, lastChild.textContent.length];
    }

    /**
     * If the last child is a void element or has no children,
     * return the position after it (not inside it)
     */
    if ($.isSingleTag(lastChild as HTMLElement) || lastChild.childNodes.length === 0) {
      return [element, element.childNodes.length];
    }

    /**
     * Otherwise, descend to the deepest text node at the end of the last child
     */
    const deepest = $.getDeepestNode(lastChild, true);

    if (deepest !== null && deepest.nodeType === Node.TEXT_NODE) {
      return [deepest, deepest.textContent.length];
    }

    /**
     * If we can't find a text node, return the position after the last child
     */
    return [element, element.childNodes.length];
  }
}

/**
 * Checks content at left or right of the passed node for emptiness.
 *
 * Visible text and line breaks are content. The &lt;br&gt; rules:
 *
 * Direction "left":
 *  - Any &lt;br&gt; to the left is content (ends a line above the caret)
 *  - Example: `abc&lt;br&gt;|def` — there is a &lt;br&gt; to the left, so the caret is not on the first line → not at start
 *
 * Direction "right":
 *  - If no block element lies between the caret and the first &lt;br&gt;, that &lt;br&gt; just terminates
 *    the caret's line and renders nothing after it → skipped → at end
 *  - Examples where the first &lt;br&gt; is skipped (caret is at end):
 *    - `abc|&lt;br&gt;` — the &lt;br&gt; ends the line the caret is in
 *    - `|&lt;br&gt;` — placeholder &lt;br&gt;, renders no line after it
 *  - Examples where &lt;br&gt; is content (caret is not at end):
 *    - `abc|&lt;br&gt;&lt;br&gt;` — the second &lt;br&gt; renders an empty line below
 *    - `&lt;div&gt;abc|&lt;/div&gt;&lt;br&gt;` — the &lt;br&gt; comes after a block, so it is a separate line below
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

  /**
   * Direction "left": any <br> is content (ends a line above)
   */
  if (direction === 'left' && lineBreaks.length > 0) {
    return false;
  }

  /**
   * Direction "right": the first <br> is ignored if no block element lies between the caret and it
   */
  if (direction === 'right' && lineBreaks.length > 0) {
    const [firstLineBreak, ...nextLineBreaks] = lineBreaks;
    const toFirstLineBreak = range.cloneRange();

    toFirstLineBreak.setEndBefore(firstLineBreak);

    const hasBlockBefore = toFirstLineBreak.cloneContents().querySelector($.blockElements.join(',')) !== null;

    /**
     * If there are more <br>s after the first, or a block element before it, there is content to the right
     */
    if (nextLineBreaks.length > 0 || hasBlockBefore) {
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
 * Returns the editable root element for caret boundary detection.
 *
 * When a contenteditable contains block children, Dom.findAllInputs splits it into separate
 * "inputs" (one per deepest block element, since commit 63a82d34 / PR #589, 2019-01-12).
 * However, the caret moves through all of them natively, so for start/end detection we measure
 * against the whole contenteditable.
 *
 * @param input - A Block input (may be a child block element split by findAllInputs)
 * @returns The closest contenteditable ancestor, or the input itself if none
 */
function getEditableRoot(input: HTMLElement): HTMLElement {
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

  const editableRoot = getEditableRoot(input);

  /**
   * An empty input is at the start, unless it is an (empty) line with other lines around.
   * A contenteditable with <br> elements (e.g. <br><br>) has visible lines but no text,
   * so check those normally instead of using the empty shortcut.
   */
  if (editableRoot === input && $.isEmpty(input) && input.querySelectorAll('br').length === 0) {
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
  return checkContenteditableSliceForEmptiness(editableRoot, caretNode, caretOffset, 'left');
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
  return checkContenteditableSliceForEmptiness(getEditableRoot(input), caretNode, caretOffset, 'right');
}

/**
 * Focus an element, placing the caret at start or end.
 * Similar to @editorjs/caret's focus(), but with a key difference:
 * when no text node exists and an empty text node must be created for the browser
 * to place the caret (since browsers can't focus into <br> or other void elements),
 * this implementation creates it inside the DEEPEST element reached, not the root.
 *
 * Example: for `<div contenteditable><div><br></div></div>`, the empty text node
 * goes inside the inner div as `<div><textNode /><br></div>`, not after it.
 *
 * This matters for block merge: with findAllInputs returning only the contenteditable
 * root, blockEvents.mergeBlocks focuses lastInput before merge. If the empty text node
 * ends up at the root level after the last div, paragraph tool's merge no longer sees
 * a trailing empty div to remove.
 *
 * @param element - element to focus
 * @param atStart - true to focus at start, false for end
 */
export function focusElement(element: HTMLElement, atStart: boolean): void {
  const range = document.createRange();
  const selection = window.getSelection();

  if (!selection) {
    return;
  }

  /**
   * Navigate to find the target node: deepest at start or end
   */
  let targetNode: Node = element;

  while (targetNode.nodeType === Node.ELEMENT_NODE && targetNode.childNodes.length > 0) {
    targetNode = atStart ? targetNode.firstChild! : targetNode.lastChild!;
  }

  /**
   * If we found a text node, focus it
   */
  if (targetNode.nodeType === Node.TEXT_NODE) {
    const offset = atStart ? 0 : targetNode.textContent!.length;

    range.setStart(targetNode, offset);
    range.collapse(true);
  } else {
    /**
     * No text node found. The browser needs a text node to place the caret
     * (can't focus into <br> or other void elements).
     *
     * Key difference from @editorjs/caret: create the empty text node in the
     * DEEPEST element reached, not the root. For `<div><br></div>`, put it
     * inside the div before the br: `<div><textNode /><br></div>`.
     */
    const deepestElement = targetNode.nodeType === Node.ELEMENT_NODE
      ? targetNode as HTMLElement
      : targetNode.parentElement!;

    const textNode = document.createTextNode('');

    if (atStart) {
      deepestElement.insertBefore(textNode, deepestElement.firstChild);
    } else {
      /**
       * At end: for elements ending with <br>, insert before it.
       * Otherwise append.
       */
      const lastChild = deepestElement.lastChild;

      if (lastChild && $.isLineBreakTag(lastChild as HTMLElement)) {
        deepestElement.insertBefore(textNode, lastChild);
      } else {
        deepestElement.appendChild(textNode);
      }
    }

    range.setStart(textNode, 0);
    range.collapse(true);
  }

  selection.removeAllRanges();
  selection.addRange(range);
}
