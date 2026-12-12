import * as _ from './utils';

/**
 * One visual line inside a contenteditable for line-aware caret offsets.
 * Empty lines (placeholder `<br>` / empty div) use caretTarget for Selection.
 */
type DomVisualLine = {
  textNodes: Array<{ node: Text; length: number }>;
  caretTarget: Node | null;
};

/**
 * DOM manipulations helper
 * @todo get rid of class and make separate utility functions
 */
export default class Dom {
  /**
   * Check if passed tag has no closed tag
   * @param {HTMLElement} tag - element to check
   * @returns {boolean}
   */
  public static isSingleTag(tag: HTMLElement): boolean {
    return tag.tagName && [
      'AREA',
      'BASE',
      'BR',
      'COL',
      'COMMAND',
      'EMBED',
      'HR',
      'IMG',
      'INPUT',
      'KEYGEN',
      'LINK',
      'META',
      'PARAM',
      'SOURCE',
      'TRACK',
      'WBR',
    ].includes(tag.tagName);
  }

  /**
   * Check if element is BR or WBR
   * @param {HTMLElement} element - element to check
   * @returns {boolean}
   */
  public static isLineBreakTag(element: HTMLElement): element is HTMLBRElement {
    return element && element.tagName && [
      'BR',
      'WBR',
    ].includes(element.tagName);
  }

  /**
   * Helper for making Elements with class name and attributes
   * @param  {string} tagName - new Element tag name
   * @param  {string[]|string} [classNames] - list or name of CSS class name(s)
   * @param  {object} [attributes] - any attributes
   * @returns {HTMLElement}
   */
  public static make(tagName: string, classNames: string | (string | undefined)[] | null = null, attributes: object = {}): HTMLElement {
    const el = document.createElement(tagName);

    if (Array.isArray(classNames)) {
      const validClassnames = classNames.filter(className => className !== undefined) as string[];

      el.classList.add(...validClassnames);
    } else if (classNames) {
      el.classList.add(classNames);
    }

    for (const attrName in attributes) {
      if (Object.prototype.hasOwnProperty.call(attributes, attrName)) {
        el[attrName] = attributes[attrName];
      }
    }

    return el;
  }

  /**
   * Creates Text Node with the passed content
   * @param {string} content - text content
   * @returns {Text}
   */
  public static text(content: string): Text {
    return document.createTextNode(content);
  }

  /**
   * Append one or several elements to the parent
   * @param  {Element|DocumentFragment} parent - where to append
   * @param  {Element|Element[]|DocumentFragment|Text|Text[]} elements - element or elements list
   */
  public static append(
    parent: Element | DocumentFragment,
    elements: Element | Element[] | DocumentFragment | Text | Text[]
  ): void {
    if (Array.isArray(elements)) {
      elements.forEach((el) => parent.appendChild(el));
    } else {
      parent.appendChild(elements);
    }
  }

  /**
   * Append element or a couple to the beginning of the parent elements
   * @param {Element} parent - where to append
   * @param {Element|Element[]} elements - element or elements list
   */
  public static prepend(parent: Element, elements: Element | Element[]): void {
    if (Array.isArray(elements)) {
      elements = elements.reverse();
      elements.forEach((el) => parent.prepend(el));
    } else {
      parent.prepend(elements);
    }
  }

  /**
   * Swap two elements in parent
   * @param {HTMLElement} el1 - from
   * @param {HTMLElement} el2 - to
   * @deprecated
   */
  public static swap(el1: HTMLElement, el2: HTMLElement): void {
    // create marker element and insert it where el1 is
    const temp = document.createElement('div'),
        parent = el1.parentNode;

    parent.insertBefore(temp, el1);

    // move el1 to right before el2
    parent.insertBefore(el1, el2);

    // move el2 to right before where el1 used to be
    parent.insertBefore(el2, temp);

    // remove temporary marker node
    parent.removeChild(temp);
  }

  /**
   * Selector Decorator
   *
   * Returns first match
   * @param {Element} el - element we searching inside. Default - DOM Document
   * @param {string} selector - searching string
   * @returns {Element}
   */
  public static find(el: Element | Document = document, selector: string): Element | null {
    return el.querySelector(selector);
  }

  /**
   * Get Element by Id
   * @param {string} id - id to find
   * @returns {HTMLElement | null}
   */
  public static get(id: string): HTMLElement | null {
    return document.getElementById(id);
  }

  /**
   * Selector Decorator.
   *
   * Returns all matches
   * @param {Element|Document} el - element we searching inside. Default - DOM Document
   * @param {string} selector - searching string
   * @returns {NodeList}
   */
  public static findAll(el: Element | Document = document, selector: string): NodeList {
    return el.querySelectorAll(selector);
  }

  /**
   * Returns CSS selector for all text inputs
   */
  public static get allInputsSelector(): string {
    const allowedInputTypes = ['text', 'password', 'email', 'number', 'search', 'tel', 'url'];

    return '[contenteditable=true], textarea, input:not([type]), ' +
      allowedInputTypes.map((type) => `input[type="${type}"]`).join(', ');
  }

  /**
   * Returns native inputs, textareas, and contenteditable roots only.
   * Contenteditables nested inside another contenteditable are excluded.
   *
   * Changed from splitting contenteditables into line divs (PR #589 / commit 63a82d34, 2019,
   * moved in PR #1123) because that caused stale currentInput: inputIndex tracked lines,
   * but nothing updated it on caret moves inside one contenteditable (focus listeners
   * attached to non-focusable inner divs, mousedown before selection moves, selectionchange
   * doesn't touch currentInput, arrows update after 20ms delay). This broke P13: Delete on
   * the last empty line jumped to |abc instead of merging the Next block.
   *
   * @param holder - element where to find inputs
   */
  public static findAllInputs(holder: Element): HTMLElement[] {
    const allMatches = _.array(holder.querySelectorAll(Dom.allInputsSelector));

    return allMatches.filter((input) => {
      /* Keep all native inputs */
      if (Dom.isNativeInput(input)) {
        return true;
      }

      /* For contenteditables, exclude those nested inside another contenteditable */
      let parent = input.parentElement;

      while (parent && parent !== holder) {
        if (parent.matches('[contenteditable=true]')) {
          return false; /* Nested contenteditable, exclude */
        }
        parent = parent.parentElement;
      }

      return true; /* Root contenteditable */
    });
  }

  /**
   * Search for deepest node which is Leaf.
   * Leaf is the vertex that doesn't have any child nodes
   * @description Method recursively goes throw the all Node until it finds the Leaf
   * @param {Node} node - root Node. From this vertex we start Deep-first search
   *                      {@link https://en.wikipedia.org/wiki/Depth-first_search}
   * @param {boolean} [atLast] - find last text node
   * @returns - it can be text Node or Element Node, so that caret will able to work with it
   *            Can return null if node is Document or DocumentFragment, or node is not attached to the DOM
   */
  public static getDeepestNode(node: Node, atLast = false): Node | null {
    /**
     * Current function have two directions:
     * - starts from first child and every time gets first or nextSibling in special cases
     * - starts from last child and gets last or previousSibling
     * @type {string}
     */
    const child = atLast ? 'lastChild' : 'firstChild',
        sibling = atLast ? 'previousSibling' : 'nextSibling';

    if (node && node.nodeType === Node.ELEMENT_NODE && node[child]) {
      let nodeChild = node[child] as Node;

      /**
       * special case when child is single tag that can't contain any content
       */
      if (
        Dom.isSingleTag(nodeChild as HTMLElement) &&
        !Dom.isNativeInput(nodeChild) &&
        !Dom.isLineBreakTag(nodeChild as HTMLElement)
      ) {
        /**
         * 1) We need to check the next sibling. If it is Node Element then continue searching for deepest
         * from sibling
         *
         * 2) If single tag's next sibling is null, then go back to parent and check his sibling
         * In case of Node Element continue searching
         *
         * 3) If none of conditions above happened return parent Node Element
         */
        if (nodeChild[sibling]) {
          nodeChild = nodeChild[sibling];
        } else if (nodeChild.parentNode[sibling]) {
          nodeChild = nodeChild.parentNode[sibling];
        } else {
          return nodeChild.parentNode;
        }
      }

      return this.getDeepestNode(nodeChild, atLast);
    }

    return node;
  }

  /**
   * Check if object is DOM node
   * @param {*} node - object to check
   * @returns {boolean}
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public static isElement(node: any): node is Element {
    if (_.isNumber(node)) {
      return false;
    }

    return node && node.nodeType && node.nodeType === Node.ELEMENT_NODE;
  }

  /**
   * Check if object is DocumentFragment node
   * @param {object} node - object to check
   * @returns {boolean}
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public static isFragment(node: any): node is DocumentFragment {
    if (_.isNumber(node)) {
      return false;
    }

    return node && node.nodeType && node.nodeType === Node.DOCUMENT_FRAGMENT_NODE;
  }

  /**
   * Check if passed element is contenteditable
   * @param {HTMLElement} element - html element to check
   * @returns {boolean}
   */
  public static isContentEditable(element: HTMLElement): boolean {
    return element.contentEditable === 'true';
  }

  /**
   * Checks target if it is native input
   * @param {*} target - HTML element or string
   * @returns {boolean}
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public static isNativeInput(target: any): target is HTMLInputElement | HTMLTextAreaElement {
    const nativeInputs = [
      'INPUT',
      'TEXTAREA',
    ];

    return target && target.tagName ? nativeInputs.includes(target.tagName) : false;
  }

  /**
   * Checks if we can set caret
   * @param {HTMLElement} target - target to check
   * @returns {boolean}
   */
  public static canSetCaret(target: HTMLElement): boolean {
    let result = true;

    if (Dom.isNativeInput(target)) {
      switch (target.type) {
        case 'file':
        case 'checkbox':
        case 'radio':
        case 'hidden':
        case 'submit':
        case 'button':
        case 'image':
        case 'reset':
          result = false;
          break;
      }
    } else {
      result = Dom.isContentEditable(target);
    }

    return result;
  }

  /**
   * Checks node if it is empty
   * @description Method checks simple Node without any childs for emptiness
   * If you have Node with 2 or more children id depth, you better use {@link Dom#isEmpty} method
   * @param {Node} node - node to check
   * @param {string} [ignoreChars] - char or substring to treat as empty
   * @returns {boolean} true if it is empty
   */
  public static isNodeEmpty(node: Node, ignoreChars?: string): boolean {
    let nodeText;

    if (this.isSingleTag(node as HTMLElement) && !this.isLineBreakTag(node as HTMLElement)) {
      return false;
    }

    if (this.isElement(node) && this.isNativeInput(node)) {
      nodeText = (node as HTMLInputElement).value;
    } else {
      nodeText = node.textContent.replace('\u200B', '');
    }

    if (ignoreChars) {
      nodeText = nodeText.replace(new RegExp(ignoreChars, 'g'), '');
    }

    return nodeText.length === 0;
  }

  /**
   * checks node if it is doesn't have any child nodes
   * @param {Node} node - node to check
   * @returns {boolean}
   */
  public static isLeaf(node: Node): boolean {
    if (!node) {
      return false;
    }

    return node.childNodes.length === 0;
  }

  /**
   * breadth-first search (BFS)
   * {@link https://en.wikipedia.org/wiki/Breadth-first_search}
   * @description Pushes to stack all DOM leafs and checks for emptiness
   * @param {Node} node - node to check
   * @param {string} [ignoreChars] - char or substring to treat as empty
   * @returns {boolean}
   */
  public static isEmpty(node: Node, ignoreChars?: string): boolean {
    const treeWalker = [ node ];

    while (treeWalker.length > 0) {
      node = treeWalker.shift();

      if (!node) {
        continue;
      }

      if (this.isLeaf(node) && !this.isNodeEmpty(node, ignoreChars)) {
        return false;
      }

      if (node.childNodes) {
        treeWalker.push(...Array.from(node.childNodes));
      }
    }

    return true;
  }

  /**
   * Check if string contains html elements
   * @param {string} str - string to check
   * @returns {boolean}
   */
  public static isHTMLString(str: string): boolean {
    const wrapper = Dom.make('div');

    wrapper.innerHTML = str;

    return wrapper.childElementCount > 0;
  }

  /**
   * Return length of node`s text content
   * @param {Node} node - node with content
   * @returns {number}
   */
  public static getContentLength(node: Node): number {
    if (Dom.isNativeInput(node)) {
      return (node as HTMLInputElement).value.length;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      return (node as Text).length;
    }

    return node.textContent.length;
  }

  /**
   * True when the node is a block-level HTML element (see {@link Dom.blockElements}).
   * Used to detect visual line boxes (e.g. Chrome Enter `<div>` lines).
   * @param node - node to check
   */
  public static isBlockElement(node: Node): node is HTMLElement {
    return node.nodeType === Node.ELEMENT_NODE &&
      Dom.blockElements.includes((node as HTMLElement).tagName.toLowerCase());
  }

  /**
   * Line-aware offset at the end of the last visual line's text:
   * visible text length of every line + one per visual line break before the last line.
   *
   * Used as the merge "glue" cursor: after the tool appends the next block into the last
   * line, the same offset resolves to the boundary between prevLast and nextFirst.
   * @param root - contenteditable (or native input) whose end is the glue
   */
  public static getMergeGlueOffset(root: Node): number {
    if (Dom.isNativeInput(root)) {
      return Dom.getContentLength(root);
    }

    const lines = Dom.getVisualLines(root as HTMLElement);
    let textLength = 0;

    lines.forEach((line) => {
      line.textNodes.forEach(({ length }) => {
        textLength += length;
      });
    });

    return textLength + Math.max(0, lines.length - 1);
  }

  /**
   * Resolve a line-aware offset (see {@link Dom.getMergeGlueOffset}) to a DOM node + offset.
   * Each visual line break counts as 1. At the end of a line's text the previous text node
   * is preferred; after consuming a break, the next line's first text (or empty-line anchor)
   * is returned.
   * @param root - contenteditable root
   * @param totalOffset - line-aware offset
   */
  public static getNodeByLineAwareOffset(root: Node, totalOffset: number): { node: Node | null; offset: number } {
    if (Dom.isNativeInput(root)) {
      return {
        node: root,
        offset: Math.min(totalOffset, Dom.getContentLength(root)),
      };
    }

    const lines = Dom.getVisualLines(root as HTMLElement);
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
  public static getVisualLines(root: HTMLElement): Array<DomVisualLine> {
    const lines = Dom.collectVisualLinesFromContainer(root);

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
  public static getVisualLineCutNode(root: HTMLElement, line: DomVisualLine): Node | null {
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
  public static extractVisualLinesPrefix(root: HTMLElement, count: number): DocumentFragment {
    const lines = Dom.getVisualLines(root);

    if (count <= 0 || lines.length === 0) {
      return document.createDocumentFragment();
    }

    if (count >= lines.length) {
      const range = document.createRange();

      range.selectNodeContents(root);

      return range.extractContents();
    }

    const cutNode = Dom.getVisualLineCutNode(root, lines[count]);

    if (cutNode === null) {
      return document.createDocumentFragment();
    }

    const range = document.createRange();

    range.selectNodeContents(root);
    range.setEndBefore(cutNode);

    const fragment = range.extractContents();

    Dom.trimExtractedVisualLineFragment(fragment);

    return fragment;
  }

  /**
   * Return array of names of block html elements
   * @returns {string[]}
   */
  public static get blockElements(): string[] {
    return [
      'address',
      'article',
      'aside',
      'blockquote',
      'canvas',
      'div',
      'dl',
      'dt',
      'fieldset',
      'figcaption',
      'figure',
      'footer',
      'form',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'header',
      'hgroup',
      'hr',
      'li',
      'main',
      'nav',
      'noscript',
      'ol',
      'output',
      'p',
      'pre',
      'ruby',
      'section',
      'table',
      'tbody',
      'thead',
      'tr',
      'tfoot',
      'ul',
      'video',
    ];
  }

  /**
   * Check if passed content includes only inline elements
   * @param {string|HTMLElement} data - element or html string
   * @returns {boolean}
   */
  public static containsOnlyInlineElements(data: string | HTMLElement): boolean {
    let wrapper: HTMLElement;

    if (_.isString(data)) {
      wrapper = document.createElement('div');
      wrapper.innerHTML = data;
    } else {
      wrapper = data;
    }

    const check = (element: HTMLElement): boolean => {
      return !Dom.blockElements.includes(element.tagName.toLowerCase()) &&
        Array.from(element.children).every(check);
    };

    return Array.from(wrapper.children).every(check);
  }

  /**
   * Helper for get holder from {string} or return HTMLElement
   * @param {string | HTMLElement} element - holder's id or holder's HTML Element
   * @returns {HTMLElement}
   */
  public static getHolder(element: string | HTMLElement): HTMLElement {
    if (_.isString(element)) {
      return document.getElementById(element);
    }

    return element;
  }

  /**
   * Returns true if element is anchor (is A tag)
   * @param {Element} element - element to check
   * @returns {boolean}
   */
  public static isAnchor(element: Element): element is HTMLAnchorElement {
    return element.tagName.toLowerCase() === 'a';
  }

  /**
   * Returns the closest ancestor anchor (A tag) of the given element (including itself)
   * @param element - element to check
   * @returns {HTMLAnchorElement | null}
   */
  public static getClosestAnchor(element: Element): HTMLAnchorElement | null {
    return element.closest('a');
  }

  /**
   * Return element's offset related to the document
   * @todo handle case when editor initialized in scrollable popup
   * @param el - element to compute offset
   */
  public static offset(el): { top: number; left: number; right: number; bottom: number } {
    const rect = el.getBoundingClientRect();
    const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;
    const scrollTop = window.pageYOffset || document.documentElement.scrollTop;

    const top = rect.top + scrollTop;
    const left = rect.left + scrollLeft;

    return {
      top,
      left,
      bottom: top + rect.height,
      right: left + rect.width,
    };
  }

  /**
   * Find text node and offset by total content offset
   * @param {Node} root - root node to start search from
   * @param {number} totalOffset - offset relative to the root node content
   * @returns {{node: Node | null, offset: number}} - node and offset inside node
   */
  public static getNodeByOffset(root: Node, totalOffset: number): {node: Node | null; offset: number} {
    let currentOffset = 0;
    let lastTextNode: Node | null = null;

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      null
    );

    let node: Node | null = walker.nextNode();

    while (node) {
      const textContent = node.textContent;
      const nodeLength = textContent === null ? 0 : textContent.length;

      lastTextNode = node;

      if (currentOffset + nodeLength >= totalOffset) {
        break;
      }

      currentOffset += nodeLength;
      node = walker.nextNode();
    }

    /**
     * If no node found or last node is empty, return null
     * - The root node has no text nodes at all
     * - The TreeWalker couldn't find any text nodes in the DOM tree
     * - The root node itself is null or invalid
     */
    if (!lastTextNode) {
      return {
        node: null,
        offset: 0,
      };
    }

    const textContent = lastTextNode.textContent;

    /**
     * - The text node exists but has no content (textContent is null)
     * - The text node exists but has empty content (textContent.length === 0)
     * This could be due to:
     * - Empty text nodes (<span></span>)
     * - Nodes with only whitespace
     * - Nodes that were cleared but not removed
     */
    if (textContent === null || textContent.length === 0) {
      return {
        node: null,
        offset: 0,
      };
    }

    /**
     * Calculate offset inside found node
     */
    const nodeOffset = Math.min(totalOffset - currentOffset, textContent.length);

    return {
      node: lastTextNode,
      offset: nodeOffset,
    };
  }

  /**
   * After Range.extractContents up to the next line, drop soft-break terminators and empty
   * inline shells so the fragment is only the line's content (for merge/save).
   * @param fragment - extracted prefix
   */
  private static trimExtractedVisualLineFragment(fragment: DocumentFragment): void {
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
  private static collectVisualLinesFromContainer(container: HTMLElement): Array<DomVisualLine> {
    const hasBlockChild = Array.from(container.childNodes).some((child) => Dom.isBlockElement(child));

    if (!hasBlockChild) {
      return Dom.splitInlineNodesByBr(Array.from(container.childNodes), container);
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

      lines.push(...Dom.splitInlineNodesByBr(inlineRun, container));
      inlineRun = [];
    };

    Array.from(container.childNodes).forEach((child) => {
      if (Dom.isBlockElement(child)) {
        flushInlineRun();
        lines.push(...Dom.collectVisualLinesFromContainer(child));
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
  private static splitInlineNodesByBr(nodes: Node[], fallbackAnchor: Node): Array<DomVisualLine> {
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
}

/**
 * Determine whether a passed text content is a collapsed whitespace.
 *
 * In HTML, whitespaces at the start and end of elements and outside elements are ignored.
 * There are two types of whitespaces in HTML:
 * - Visible (&nbsp;)
 * - Invisible (regular trailing spaces, tabs, etc)
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model/Whitespace
 * @see https://www.w3.org/TR/css-text-3/#white-space-processing
 * @param textContent — any string, for ex a textContent of a node
 * @returns True if passed text content is whitespace which is collapsed (invisible) in browser
 */
export function isCollapsedWhitespaces(textContent: string): boolean {
  /**
   *  Throughout, whitespace is defined as one of the characters
   *  "\t" TAB \u0009
   *  "\n" LF  \u000A
   *  "\r" CR  \u000D
   *  " "  SPC \u0020
   */
  return !/[^\t\n\r ]/.test(textContent);
}

/**
 * Calculates the Y coordinate of the text baseline from the top of the element's margin box,
 *
 * The calculation formula is as follows:
 *
 * 1. Calculate the baseline offset:
 * - Typically, the baseline is about 80% of the `fontSize` from the top of the text, as this is a common average for many fonts.
 *
 * 2. Calculate the additional space due to `lineHeight`:
 * - If the `lineHeight` is greater than the `fontSize`, the extra space is evenly distributed above and below the text. This extra space is `(lineHeight - fontSize) / 2`.
 *
 * 3. Calculate the total baseline Y coordinate:
 * - Sum of `marginTop`, `borderTopWidth`, `paddingTop`, the extra space due to `lineHeight`, and the baseline offset.
 * @param element - The element to calculate the baseline for.
 * @returns {number} - The Y coordinate of the text baseline from the top of the element's margin box.
 */
export function calculateBaseline(element: Element): number {
  const style = window.getComputedStyle(element);
  const fontSize = parseFloat(style.fontSize);
  // eslint-disable-next-line @typescript-eslint/no-magic-numbers
  const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.2; // default line-height if not set
  const paddingTop = parseFloat(style.paddingTop);
  const borderTopWidth = parseFloat(style.borderTopWidth);
  const marginTop = parseFloat(style.marginTop);

  /**
   * Typically, the baseline is about 80% of the `fontSize` from the top of the text, as this is a common average for many fonts.
   */
  // eslint-disable-next-line @typescript-eslint/no-magic-numbers
  const baselineOffset = fontSize * 0.8;

  /**
   * If the `lineHeight` is greater than the `fontSize`, the extra space is evenly distributed above and below the text. This extra space is `(lineHeight - fontSize) / 2`.
   */
  const extraLineHeight = (lineHeight - fontSize) / 2;

  /**
   * Calculate the total baseline Y coordinate from the top of the margin box
   */
  const baselineY = marginTop + borderTopWidth + paddingTop + extraLineHeight + baselineOffset;

  return baselineY;
}

/**
 * Toggles the [data-empty] attribute on element depending on its emptiness
 * Used to mark empty inputs with a special attribute for placeholders feature
 * @param element - The element to toggle the [data-empty] attribute on
 */
export function toggleEmptyMark(element: HTMLElement): void {
  element.dataset.empty = Dom.isEmpty(element) ? 'true' : 'false';
}
