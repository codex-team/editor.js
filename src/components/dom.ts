import * as _ from './utils';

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
   * doesn't touch currentInput, arrows update after 20ms delay). Broke Delete on a last
   * empty line of e.g. `<div>abc</div><div><br></div>` (jumped to |abc instead of merging).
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
}

/**
 * True when text is only layout whitespace that never paints on its own: tabs and
 * newlines (e.g. `"\n"` between div lines). Regular spaces are not included — use
 * {@link isCharacterRendered} / {@link rangeHasRenderedContent} for caret boundaries,
 * and {@link isWhitespaceOnly} for soft-break empty lines like `□<br>□`.
 * @param textContent — any string, for ex a textContent of a node
 * @returns True if the string has no non-tab/newline characters
 */
export function isCollapsedWhitespaces(textContent: string): boolean {
  /**
   * "\t" TAB \u0009
   * "\n" LF  \u000A
   * "\r" CR  \u000D
   */
  return !/[^\t\n\r]/.test(textContent);
}

/**
 * True when text is only HTML whitespace including regular spaces (` `, tabs, newlines).
 * Used for soft-break empty lines authored as `□<br>□`, not for caret boundary checks.
 * @param textContent — any string, for ex a textContent of a node
 */
export function isWhitespaceOnly(textContent: string): boolean {
  return !/[^\t\n\r ]/.test(textContent);
}

/**
 * True when the character at `offset` in a text node paints with non-zero width.
 *
 * Under CSS `white-space: normal`, a leading/trailing U+0020 (or a space next to a
 * soft break) is collapsed and has no client rects — it must not count as caret-boundary
 * content. A space between words, or `&nbsp;` (`\u00A0`), is rendered and does.
 * @param textNode — text node that owns the character
 * @param offset — 0-based index into `textNode.data`
 */
export function isCharacterRendered(textNode: Text, offset: number): boolean {
  const text = textNode.data;

  if (offset < 0 || offset >= text.length) {
    return false;
  }

  const ch = text.charAt(offset);

  /**
   * NBSP always counts as visible content for caret boundaries
   */
  if (ch === '\u00A0') {
    return true;
  }

  /**
   * Tabs and newlines are layout-only
   */
  if (ch === '\t' || ch === '\n' || ch === '\r') {
    return false;
  }

  /**
   * Non-space characters are content
   */
  if (ch !== ' ') {
    return true;
  }

  const doc = textNode.ownerDocument;
  const range = doc.createRange();

  range.setStart(textNode, offset);
  range.setEnd(textNode, offset + 1);

  const rects = range.getClientRects();

  for (let i = 0; i < rects.length; i++) {
    if (rects[i].width > 0) {
      return true;
    }
  }

  return false;
}

/**
 * True when any text character inside `range` is rendered content for caret boundaries
 * (letters, `&nbsp;`, or a regular space that takes width). Collapsed U+0020, tabs, and
 * newlines do not count.
 * @param range — live DOM range (layout must be available)
 */
export function rangeHasRenderedContent(range: Range): boolean {
  const ancestor = range.commonAncestorContainer;
  const root = ancestor.nodeType === Node.ELEMENT_NODE
    ? ancestor
    : ancestor.parentNode;

  if (root === null) {
    return false;
  }

  const doc = root.ownerDocument;

  if (doc === null) {
    return false;
  }

  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();

  while (node !== null) {
    const textNode = node as Text;
    const text = textNode.data;
    const entirelyBefore = range.comparePoint(textNode, text.length) < 0;
    const entirelyAfter = range.comparePoint(textNode, 0) > 0;

    if (entirelyBefore || entirelyAfter) {
      node = walker.nextNode();
      continue;
    }

    let from = 0;
    let to = text.length;

    if (textNode === range.startContainer) {
      from = range.startOffset;
    }

    if (textNode === range.endContainer) {
      to = range.endOffset;
    }

    for (let i = from; i < to; i++) {
      if (isCharacterRendered(textNode, i)) {
        return true;
      }
    }

    node = walker.nextNode();
  }

  return false;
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
