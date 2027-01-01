import $ from '../dom';

/**
 * Block tags plus td, th and dd.
 * Cells stay out of $.blockElements: that list cuts HTML into editor Blocks.
 * Paste still treats cells as structure, so the first sanitizer keeps them and flatten can unwrap them.
 */
export const pasteStructuralTags = [...$.blockElements, 'td', 'th', 'dd'];

/**
 * True when the browser should handle the text: the element is a native input or textarea, and the transfer has no files.
 * Pass the paste or drop target, or the Block input the caret would land in when the pointer is beside the field.
 * File paste and drop stay with the Editor, otherwise the browser would open the file.
 *
 * @param target - EventTarget: paste or drop target, or the destination Block input.
 *   null: the event has no target. undefined: the destination Block has no inputs
 * @param dataTransfer - DataTransfer: clipboard or drag data. null: the event has no transfer object
 * @returns {boolean}
 */
export function isNativeInputTextTransfer(target: EventTarget | null | undefined, dataTransfer: DataTransfer | null): boolean {
  if (dataTransfer === null) {
    return false;
  }

  return $.isNativeInput(target) && dataTransfer.types.includes('Files') === false;
}

/**
 * True when this element is a separate piece of pasted content and must not be flattened into neighbouring text.
 *
 * Most such tags are already in $.blockElements: p, li, tr, and so on.
 * td, th and dd are missing from that list. Paste uses $.blockElements to cut HTML into editor Blocks,
 * so adding cells there would change that split.
 *
 * They still have to count here. A row with two cells, <tr><td>A</td><td>B</td></tr>,
 * would otherwise have no block children, look like plain text, and paste into the current Block as AB.
 *
 * @param element - element to check
 * @returns {boolean}
 */
function isInlinePasteBlockElement(element: HTMLElement): boolean {
  return pasteStructuralTags.includes(element.tagName.toLowerCase());
}

/**
 * True when pasted HTML can be flattened into the current Block without losing its structure.
 * Text and media are checked separately; this only looks at nesting.
 *
 * At each level the content is either inline-only, or a single block with only whitespace beside it.
 * Then the same check runs inside that block.
 *
 * Yes: <p><b>Hello</b></p>, and <ul><li><p>Text</p></li></ul> — one block per level.
 * No: a <ul> with two <li> — two blocks on one level.
 * No: <li>One<ul><li>Two</li></ul></li> — text beside a nested list would paste as OneTwo.
 *
 * @param element - element to check
 * @returns {boolean}
 */
function hasInlinePasteStructure(element: HTMLElement): boolean {
  const childNodes = Array.from(element.childNodes);
  const blockChildren = childNodes.filter((node) => {
    return node.nodeType === Node.ELEMENT_NODE && isInlinePasteBlockElement(node as HTMLElement);
  });

  if (blockChildren.length === 0) {
    return true;
  }

  if (blockChildren.length !== 1) {
    return false;
  }

  const [ blockChild ] = blockChildren;
  const hasForeignContent = childNodes.some((node) => {
    if (node === blockChild) {
      return false;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent ?? '').trim() !== '';
    }

    return node.nodeType !== Node.COMMENT_NODE;
  });

  if (hasForeignContent) {
    return false;
  }

  return hasInlinePasteStructure(blockChild as HTMLElement);
}

/**
 * True when pasted Block content can go into the current Block as text.
 *
 * It needs text, no media that would be lost, and a structure that can be flattened.
 * `<img>` and `<hr>` have no text. `<figure><img>Caption</figure>` has text, but the image would disappear.
 *
 * Yes: `<p>Hello</p>`, `<ul><li><p>Text</p></li></ul>`.
 * No: `<img>`, `<hr>`, `<figure><img>Caption</figure>`, a `<ul>` with two `<li>`.
 *
 * @param content - pasted Block content
 * @returns {boolean}
 */
export function canPasteInline(content: HTMLElement): boolean {
  if ($.isSingleTag(content) || $.isNodeEmpty(content) || $.hasMedia(content)) {
    return false;
  }

  return hasInlinePasteStructure(content);
}
