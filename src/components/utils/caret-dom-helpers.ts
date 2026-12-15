import Dom, { isCollapsedWhitespaces } from '../dom';

/**
 * One visible line inside a contenteditable.
 * Used to compute line-aware caret offsets after merge, detect multi-line blocks,
 * and cut the first visual line on Delete.
 */
export type DomVisualLine = {
  /**
   * Non-empty text nodes of the line, in document order.
   * Empty when the line has no text (placeholder `<br>`, empty div, or empty container).
   */
  textNodes: Array<{ node: Text; length: number }>;

  /**
   * Node used to place the caret on an empty line (placeholder `<br>`, empty div, or the
   * contenteditable / parent used as fallback).
   * Null only while a line is being built in {@link splitInlineNodesByBr}; always set on
   * every line returned by {@link getVisualLines}.
   */
  caretTarget: Node | null;

  /**
   * The `<br>` that ends a non-empty soft-break line and is not part of the line's text
   * (e.g. the break after `abc` in `abc<br>def`).
   * Null for an empty line (that `<br>` is {@link DomVisualLine.caretTarget} instead), and
   * for a line that is not closed by a soft-break terminator (plain last line, or a
   * div-bounded line). A last line can still have a terminator when the DOM is `abc<br>`
   * (one visual line that keeps its trailing break).
   */
  terminatorBr: Node | null;
};

/**
 * Split a sequence of inline nodes by `<br>` into visual lines.
 * A trailing terminator empty line is discarded: `abc<br>` is one line, `abc<br><br>` is
 * two, and a sole `<br>` is one empty line.
 * @param nodes - sibling inline nodes (text, `<br>`, `<b>`, …)
 * @param fallbackAnchor - element used as caret target for empty lines without a `<br>`
 */
function splitInlineNodesByBr(nodes: Node[], fallbackAnchor: Node): Array<DomVisualLine> {
  const lines: Array<DomVisualLine> = [];
  let current: DomVisualLine = {
    textNodes: [],
    caretTarget: null,
    terminatorBr: null,
  };
  let lastBr: Node | null = null;

  const visit = (node: Node): void => {
    /**
     * Text: `abc` is appended to the current line's textNodes.
     */
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';

      /**
       * Collapsed whitespace alone is not a visual line (e.g. spaces around `<br>` in
       * `□<br>□`). Skip it so that block counts as one empty line, like a sole `<br>`.
       */
      if (text.length > 0 && !isCollapsedWhitespaces(text)) {
        current.textNodes.push({
          node: node as Text,
          length: text.length,
        });
      }

      return;
    }

    if (node.nodeType === Node.ELEMENT_NODE && Dom.isLineBreakTag(node as HTMLElement)) {
      /**
       * Soft break after text (`abc<br>def`): this `<br>` is the terminator of line `abc`,
       * not line content. Soft break on an empty line (`<br>`, or the second break in
       * `abc<br><br>`): the `<br>` is the placeholder caret target of that empty line.
       */
      if (current.textNodes.length > 0) {
        current.terminatorBr = node;
      } else if (current.caretTarget === null) {
        current.caretTarget = node;
      }

      lines.push(current);
      lastBr = node;
      current = {
        textNodes: [],
        caretTarget: null,
        terminatorBr: null,
      };

      return;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      Array.from(node.childNodes).forEach(visit);
    }
  };

  nodes.forEach(visit);

  /**
   * Trailing handling: after `abc<br>` the open `current` is empty and is dropped (one
   * line with terminatorBr). After `abc<br><br>` the second break already pushed an empty
   * line, so the open `current` is dropped again. A sole `<br>` pushed that empty line and
   * leaves an empty `current` that is also dropped — unless there were no lines yet, in
   * which case we keep `current` as the one empty line (placeholder).
   */
  if (current.textNodes.length > 0 || lines.length === 0) {
    if (current.caretTarget === null) {
      current.caretTarget = lastBr ?? fallbackAnchor;
    }

    lines.push(current);
  }

  lines.forEach((line) => {
    if (line.caretTarget === null) {
      line.caretTarget = fallbackAnchor;
    }
  });

  return lines.length > 0 ? lines : [ {
    textNodes: [],
    caretTarget: fallbackAnchor,
    terminatorBr: null,
  } ];
}

/**
 * Walk a container's child nodes into visual lines (block children recurse; inlines split on `<br>`).
 * @param container - element whose children form lines
 */
function collectVisualLinesFromContainer(container: HTMLElement): Array<DomVisualLine> {
  const hasBlockChild = Array.from(container.childNodes).some((child) => Dom.isBlockElement(child));

  if (!hasBlockChild) {
    return splitInlineNodesByBr(Array.from(container.childNodes), container);
  }

  const lines: Array<DomVisualLine> = [];
  let inlineRun: Node[] = [];

  const flushInlineRun = (): void => {
    if (inlineRun.length === 0) {
      return;
    }

    const onlyCollapsedWhitespace = inlineRun.every((node) => {
      return node.nodeType === Node.TEXT_NODE && isCollapsedWhitespaces(node.textContent ?? '');
    });

    if (onlyCollapsedWhitespace) {
      inlineRun = [];

      return;
    }

    lines.push(...splitInlineNodesByBr(inlineRun, container));
    inlineRun = [];
  };

  Array.from(container.childNodes).forEach((child) => {
    if (Dom.isBlockElement(child)) {
      flushInlineRun();
      lines.push(...collectVisualLinesFromContainer(child));
    } else {
      inlineRun.push(child);
    }
  });

  flushInlineRun();

  return lines;
}

/**
 * Drop empty inline shells left by partial Range.extractContents at tag boundaries.
 * Soft-break terminators are handled in extractFirstVisualLine, not here.
 * @param fragment - extracted prefix
 */
function trimExtractedVisualLineFragment(fragment: DocumentFragment): void {
  while (fragment.lastChild !== null &&
    fragment.lastChild.nodeType === Node.ELEMENT_NODE &&
    !Dom.isLineBreakTag(fragment.lastChild as HTMLElement) &&
    !Dom.isBlockElement(fragment.lastChild as HTMLElement) &&
    Dom.isEmpty(fragment.lastChild)) {
    fragment.removeChild(fragment.lastChild);
  }
}

/**
 * Node to cut before when extracting every visual line that precedes `line`.
 * Prefers the innermost block wrapper of the line; otherwise the line's first text /
 * caret target. Soft-break cuts inside a shared div are handled via terminatorBr in
 * {@link extractFirstVisualLine} before this helper runs.
 * @param root - contenteditable root
 * @param line - the first line that must stay in `root`
 */
function getVisualLineCutNode(root: HTMLElement, line: DomVisualLine): Node | null {
  const anchor = line.textNodes.length > 0 ? line.textNodes[0].node : line.caretTarget;

  if (anchor === null || !root.contains(anchor)) {
    return null;
  }

  let node: Node | null = anchor.nodeType === Node.TEXT_NODE ? anchor.parentNode : anchor;

  while (node !== null && node !== root) {
    if (node.nodeType === Node.ELEMENT_NODE && Dom.isBlockElement(node as HTMLElement)) {
      return node;
    }

    node = node.parentNode;
  }

  return anchor;
}

/**
 * Split a contenteditable into visual lines.
 * Line breaks come from:
 * - `<br>` that starts a new visible line (a lone trailing `<br>` terminator is ignored)
 * - boundaries between block-level line elements (and bare inline runs next to them)
 * Collapsed whitespace-only text between blocks (e.g. `"\n"` between div lines) is not a line.
 * @param root - contenteditable element
 */
export function getVisualLines(root: HTMLElement): Array<DomVisualLine> {
  const lines = collectVisualLinesFromContainer(root);

  if (lines.length === 0) {
    return [ {
      textNodes: [],
      caretTarget: root,
      terminatorBr: null,
    } ];
  }

  return lines;
}

/**
 * True when the given contenteditable has more than one visual line.
 * Used so `<br><br>` is not deleted as a single empty placeholder.
 * Callers pass the merge-relevant input (Delete: next firstInput; Backspace: previous lastInput).
 *
 * @param input - contenteditable to inspect; undefined or native input → false
 */
export function hasMultipleVisualLines(input: HTMLElement | undefined): boolean {
  if (input === undefined || Dom.isNativeInput(input)) {
    return false;
  }

  return getVisualLines(input).length > 1;
}

/**
 * Line-aware offset at the end of the last visual line's text:
 * visible text length of every line + one per visual line break before the last line.
 *
 * Used as the merge "glue" cursor: after the tool appends the next block into the last
 * line, the same offset resolves to the boundary between prevLast and nextFirst.
 * @param root - contenteditable (or native input) whose end is the glue
 */
export function getMergeGlueOffset(root: Node): number {
  if (Dom.isNativeInput(root)) {
    return Dom.getContentLength(root);
  }

  const lines = getVisualLines(root as HTMLElement);
  let textLength = 0;

  lines.forEach((line) => {
    line.textNodes.forEach(({ length }) => {
      textLength += length;
    });
  });

  return textLength + Math.max(0, lines.length - 1);
}

/**
 * Resolve a line-aware offset (see {@link getMergeGlueOffset}) to a DOM node + offset.
 * Each visual line break counts as 1. At the end of a line's text the previous text node
 * is preferred; after consuming a break, the next line's first text (or empty-line anchor)
 * is returned.
 * @param root - contenteditable root
 * @param totalOffset - line-aware offset
 */
export function getNodeByLineAwareOffset(root: Node, totalOffset: number): { node: Node | null; offset: number } {
  if (Dom.isNativeInput(root)) {
    return {
      node: root,
      offset: Math.min(totalOffset, Dom.getContentLength(root)),
    };
  }

  const lines = getVisualLines(root as HTMLElement);
  let remaining = totalOffset;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];

    if (lineIndex > 0) {
      if (remaining === 0) {
        const first = line.textNodes[0];

        if (first !== undefined) {
          return {
            node: first.node,
            offset: 0,
          };
        }

        return {
          node: line.caretTarget,
          offset: 0,
        };
      }

      remaining -= 1;
    }

    for (let i = 0; i < line.textNodes.length; i++) {
      const { node, length } = line.textNodes[i];

      if (remaining < length) {
        return {
          node,
          offset: remaining,
        };
      }

      if (remaining === length) {
        return {
          node,
          offset: length,
        };
      }

      remaining -= length;
    }

    /**
     * End of an empty line (no text): glueOffset for a trailing empty last line lands here
     */
    if (line.textNodes.length === 0 && remaining === 0) {
      return {
        node: line.caretTarget,
        offset: 0,
      };
    }
  }

  /**
   * Past the end — last text node end, matching getNodeByOffset overflow behaviour
   */
  for (let lineIndex = lines.length - 1; lineIndex >= 0; lineIndex--) {
    const { textNodes, caretTarget } = lines[lineIndex];

    if (textNodes.length > 0) {
      const last = textNodes[textNodes.length - 1];

      return {
        node: last.node,
        offset: last.length,
      };
    }

    if (caretTarget !== null) {
      return {
        node: caretTarget,
        offset: 0,
      };
    }
  }

  return {
    node: null,
    offset: 0,
  };
}

/**
 * Extract the first visual line from a contenteditable into a fragment (same
 * Range.extractContents idea as Enter-split). Remaining lines stay in `root`.
 *
 * Callers must only use this when `root` has more than one visual line (see
 * BlockManager.mergeBlocksForwards); single-line / empty roots are handled by a
 * full block merge instead.
 *
 * Soft-break terminators are not included in the fragment: the range ends before the
 * recorded `<br>`, then that `<br>` is removed from `root`. A fragment that is only an
 * empty line (`<br>`) keeps its placeholder.
 * @param root - multi-line contenteditable
 */
export function extractFirstVisualLine(root: HTMLElement): DocumentFragment {
  const lines = getVisualLines(root);
  const firstLine = lines[0];
  const range = document.createRange();

  range.selectNodeContents(root);

  /**
   * Prefer ending before the soft-break terminator of the first line, then drop that
   * `<br>` so it is neither merged into the previous block nor left behind.
   */
  if (firstLine.terminatorBr !== null && root.contains(firstLine.terminatorBr)) {
    range.setEndBefore(firstLine.terminatorBr);

    const fragment = range.extractContents();
    const terminator = firstLine.terminatorBr;

    if (terminator.parentNode !== null) {
      terminator.parentNode.removeChild(terminator);
    }

    trimExtractedVisualLineFragment(fragment);

    return fragment;
  }

  const cutNode = getVisualLineCutNode(root, lines[1]);

  if (cutNode === null) {
    return document.createDocumentFragment();
  }

  range.setEndBefore(cutNode);

  const fragment = range.extractContents();

  trimExtractedVisualLineFragment(fragment);

  return fragment;
}

/**
 * Resolve START/END caret placement inside a contenteditable without mutating the DOM.
 * Skips collapsed-whitespace-only text at the edge so `□<br>□` lands on the `<br>`
 * placeholder (same caret as a sole empty line) instead of inside invisible spaces.
 * @param input - contenteditable to place into
 * @param atEnd - true for END, false for START
 */
export function resolveInputEdgePlacement(input: HTMLElement, atEnd: boolean): { node: Node; offset: number } {
  let node = Dom.getDeepestNode(input, atEnd) as Node;
  let offset = atEnd ? Dom.getContentLength(node) : 0;

  if (node.nodeType !== Node.TEXT_NODE || !isCollapsedWhitespaces(node.textContent ?? '')) {
    return {
      node,
      offset,
    };
  }

  const sibling = atEnd ? node.previousSibling : node.nextSibling;

  if (sibling === null) {
    return {
      node,
      offset,
    };
  }

  /**
   * Adjacent soft break is the empty-line caret target — place before it in the parent.
   */
  if (sibling.nodeType === Node.ELEMENT_NODE && Dom.isLineBreakTag(sibling as HTMLElement)) {
    const parent = sibling.parentNode;

    if (parent !== null) {
      return {
        node: parent,
        offset: Array.from(parent.childNodes).indexOf(sibling as ChildNode),
      };
    }
  }

  node = Dom.getDeepestNode(sibling, atEnd) as Node;
  offset = atEnd ? Dom.getContentLength(node) : 0;

  return {
    node,
    offset,
  };
}

/**
 * Soft-break empty lines that are only collapsed spaces (e.g. `□<br>□`) use whitespace
 * text nodes instead of placeholder `<br>`s. Convert them so merge and first-line extract
 * match non-spaced soft-break shapes when a multi-line block is merged:
 * - leading `□<br>…` (first child is only collapsed spaces) → `<br>…`
 * - trailing `…<br>□` → `…<br><br>`
 *
 * Visually empty single-line `□<br>□` is removed by neighbour Delete/Backspace instead;
 * this helper stays for merge of content that still has a spaced trailing empty line.
 * @param root - contenteditable about to merge or lose its first visual line
 */
export function normalizeTrailingEmptyLineAfterSoftBreak(root: HTMLElement): void {
  const first = root.firstChild;

  /**
   * Leading `□<br>…`: the space is a collapsed empty first line, not real content.
   */
  if (first !== null &&
    first.nodeType === Node.TEXT_NODE &&
    isCollapsedWhitespaces(first.textContent ?? '')) {
    const next = first.nextSibling;

    if (next !== null &&
      next.nodeType === Node.ELEMENT_NODE &&
      (next as HTMLElement).tagName === 'BR') {
      root.removeChild(first);
    }
  }

  const last = root.lastChild;

  if (last === null || last.nodeType !== Node.TEXT_NODE) {
    return;
  }

  if (!isCollapsedWhitespaces(last.textContent ?? '')) {
    return;
  }

  const previous = last.previousSibling;

  if (previous === null ||
    previous.nodeType !== Node.ELEMENT_NODE ||
    (previous as HTMLElement).tagName !== 'BR') {
    return;
  }

  /**
   * Trailing `…<br>□`: tool merge strips one trailing `<br>` to fill an empty last line.
   */
  root.removeChild(last);
  root.appendChild(root.ownerDocument.createElement('br'));
}
