import Dom, { isCollapsedWhitespaces } from '../dom';

/**
 * One visual line inside a contenteditable for line-aware caret offsets.
 * Empty lines (placeholder `<br>` / empty div) use caretTarget for Selection.
 */
export type DomVisualLine = {
  textNodes: Array<{ node: Text; length: number }>;
  caretTarget: Node | null;
};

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
 * Split a contenteditable into visual lines.
 * Line breaks come from:
 * - `<br>` that starts a new visible line (a lone trailing `<br>` terminator is ignored)
 * - boundaries between block-level line elements (and bare inline runs next to them)
 * Collapsed whitespace-only text between blocks (e.g. `"\n"` in P14) is not a line.
 * @param root - contenteditable element
 */
export function getVisualLines(root: HTMLElement): Array<DomVisualLine> {
  const lines = collectVisualLinesFromContainer(root);

  if (lines.length === 0) {
    return [{ textNodes: [],
      caretTarget: root }];
  }

  return lines;
}

/**
 * Node to cut before when extracting every visual line that precedes `line`
 * (innermost block line-box, else the line's first text / caret target).
 * @param root - contenteditable root
 * @param line - the first line that must stay in `root`
 */
function getVisualLineCutNode(root: HTMLElement, line: DomVisualLine): Node | null {
  const anchor = line.textNodes.length > 0 ? line.textNodes[0].node : line.caretTarget;

  if (anchor === null || !root.contains(anchor)) {
    return null;
  }

  /**
   * Prefer the innermost block wrapper (Chrome Enter `<div>` line) so extractContents
   * does not pull an empty shell of that line into the fragment.
   */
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
 * Extract the first `count` visual lines from a contenteditable into a fragment
 * (same Range.extractContents idea as Enter-split). Remaining lines stay in `root`.
 *
 * Soft-break terminators (`<br>` after a non-empty line) are consumed with the line but
 * stripped from the fragment so merge does not glue a trailing `<br>` into the previous
 * block (P6/P7). A fragment that is only an empty line (`<br>`) keeps its placeholder.
 *
 * @param root - contenteditable
 * @param count - how many leading visual lines to remove (usually 1)
 */
export function extractVisualLinesPrefix(root: HTMLElement, count: number): DocumentFragment {
  const lines = getVisualLines(root);

  if (count <= 0 || lines.length === 0) {
    return document.createDocumentFragment();
  }

  if (count >= lines.length) {
    const range = document.createRange();

    range.selectNodeContents(root);

    return range.extractContents();
  }

  const cutNode = getVisualLineCutNode(root, lines[count]);

  if (cutNode === null) {
    return document.createDocumentFragment();
  }

  const range = document.createRange();

  range.selectNodeContents(root);
  range.setEndBefore(cutNode);

  const fragment = range.extractContents();

  trimExtractedVisualLineFragment(fragment);

  return fragment;
}

/**
 * After Range.extractContents up to the next line, drop soft-break terminators and empty
 * inline shells so the fragment is only the line's content (for merge/save).
 * @param fragment - extracted prefix
 */
function trimExtractedVisualLineFragment(fragment: DocumentFragment): void {
  /**
   * Partial selects at inline boundaries (e.g. cut before text inside `<b>`) leave empty
   * wrappers like `<b></b>` at the end of the fragment — remove those first.
   */
  while (fragment.lastChild !== null &&
    fragment.lastChild.nodeType === Node.ELEMENT_NODE &&
    !Dom.isLineBreakTag(fragment.lastChild as HTMLElement) &&
    !Dom.isBlockElement(fragment.lastChild as HTMLElement) &&
    Dom.isEmpty(fragment.lastChild)) {
    fragment.removeChild(fragment.lastChild);
  }

  const hasNonBrContent = Array.from(fragment.childNodes).some((node) => {
    if (node.nodeType === Node.ELEMENT_NODE && Dom.isLineBreakTag(node as HTMLElement)) {
      return false;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').length > 0;
    }

    return true;
  });

  /**
   * Non-empty line: consume trailing `<br>` separators (do not merge them into the target).
   * Empty-line fragment that is only `<br>` keeps the placeholder.
   */
  if (hasNonBrContent) {
    while (fragment.lastChild !== null &&
      fragment.lastChild.nodeType === Node.ELEMENT_NODE &&
      Dom.isLineBreakTag(fragment.lastChild as HTMLElement)) {
      fragment.removeChild(fragment.lastChild);
    }
  }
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
 * Split a sequence of inline nodes by `<br>`, discarding a trailing terminator empty line
 * (so `abc<br>` is one line, `abc<br><br>` is two).
 * @param nodes - sibling inline nodes (text, `<br>`, `<b>`, …)
 * @param fallbackAnchor - element used as caret target for empty lines without a `<br>`
 */
function splitInlineNodesByBr(nodes: Node[], fallbackAnchor: Node): Array<DomVisualLine> {
  const lines: Array<DomVisualLine> = [];
  let current: DomVisualLine = { textNodes: [],
    caretTarget: null };
  let lastBr: Node | null = null;

  const visit = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const length = node.textContent === null ? 0 : node.textContent.length;

      if (length > 0) {
        current.textNodes.push({
          node: node as Text,
          length,
        });
      }

      return;
    }

    if (node.nodeType === Node.ELEMENT_NODE && Dom.isLineBreakTag(node as HTMLElement)) {
      if (current.textNodes.length === 0 && current.caretTarget === null) {
        current.caretTarget = node;
      }

      lines.push(current);
      lastBr = node;
      current = { textNodes: [],
        caretTarget: null };

      return;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      Array.from(node.childNodes).forEach(visit);
    }
  };

  nodes.forEach(visit);

  /**
   * Trailing `<br>` leaves an empty `current`. Keep it only when it is the sole line
   * (placeholder `<br>`), otherwise drop it as a line terminator.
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

  return lines.length > 0 ? lines : [{ textNodes: [],
    caretTarget: fallbackAnchor }];
}
