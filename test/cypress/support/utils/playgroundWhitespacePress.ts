/**
 * Keys used by playground whitespace boundary cases
 */
export const PLAYGROUND_KEYS = {
  ArrowDown: 40,
  ArrowRight: 39,
  ArrowUp: 38,
  ArrowLeft: 37,
  Delete: 46,
  Backspace: 8,
} as const;

/**
 * Returns a node and offset to put the caret to
 */
export type PlaygroundCaretPoint = (contenteditable: HTMLElement) => [Node, number];

/**
 * Document selection used by caret assertions
 * @param docOrWin - document or window that owns the selection
 */
function requireSelection(docOrWin: Document | Window): Selection {
  const selection = 'getSelection' in docOrWin ? docOrWin.getSelection() : null;

  if (selection === null) {
    throw new Error('Expected a Selection');
  }

  return selection;
}

/**
 * Point at the passed offset inside a text node that equals or contains `text`
 * @param text - exact text, or a substring of the text node
 * @param offset - offset inside `text` ('end' for its length)
 */
export function inText(text: string, offset: number | 'end'): PlaygroundCaretPoint {
  return (contenteditable) => {
    const walker = contenteditable.ownerDocument.createTreeWalker(contenteditable, NodeFilter.SHOW_TEXT);
    let substringMatch: [Node, number] | null = null;

    while (walker.nextNode()) {
      const content = walker.currentNode.textContent ?? '';

      if (content === text) {
        return [walker.currentNode, offset === 'end' ? text.length : offset];
      }

      if (substringMatch === null) {
        const index = content.indexOf(text);

        if (index !== -1) {
          const localOffset = offset === 'end' ? text.length : offset;

          substringMatch = [walker.currentNode, index + localOffset];
        }
      }
    }

    if (substringMatch !== null) {
      return substringMatch;
    }

    throw new Error(`No text node "${text}"`);
  };
}

/**
 * Caret at an offset inside the contenteditable's first child
 * @param offset - offset inside the first child
 */
export function inFirstChild(offset: number): PlaygroundCaretPoint {
  return (contenteditable) => {
    const first = contenteditable.firstChild;

    if (first === null) {
      throw new Error('Expected firstChild');
    }

    return [first, offset];
  };
}

/**
 * Strip data-empty noise from a contenteditable's HTML
 * @param el - contenteditable element
 */
export function cleanHtml(el: HTMLElement): string {
  return el.innerHTML.replace(/ data-empty="(true|false)"/g, '');
}

/**
 * Three-block editor: Previous | middle HTML | Next
 * @param html - middle paragraph HTML (playground case)
 */
export function createPlaygroundCase(html: string): void {
  cy.createEditor({
    data: {
      blocks: [
        {
          type: 'paragraph',
          data: {
            text: 'Previous',
          },
        },
        {
          type: 'paragraph',
          data: {
            text: html,
          },
        },
        {
          type: 'paragraph',
          data: {
            text: 'Next',
          },
        },
      ],
    },
  });

  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(1)
    .find('[contenteditable=true]')
    .should(($el) => {
      expect(cleanHtml($el[0])).to.eq(html);
    });
}

/**
 * Puts the caret and presses a key on the middle block
 * @param point - where to put the caret
 * @param key - key to press
 * @param blockIndex - which block to target
 */
export function press(
  point: PlaygroundCaretPoint,
  key: keyof typeof PLAYGROUND_KEYS,
  blockIndex = 1
): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(blockIndex)
    .find('[contenteditable=true]')
    .click()
    .then(($contenteditable) => {
      const contenteditable = $contenteditable[0];
      const doc = contenteditable.ownerDocument;
      const [node, offset] = point(contenteditable);
      const range = doc.createRange();
      const selection = requireSelection(doc);
      const view = doc.defaultView;

      if (view === null) {
        throw new Error('Expected a defaultView');
      }

      range.setStart(node, offset);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);

      view.addEventListener('keydown', (event) => {
        contenteditable.dataset.prevented = String(event.defaultPrevented);
      }, {
        once: true,
      });
    })
    .trigger('mousedown')
    .trigger('keydown', {
      key,
      keyCode: PLAYGROUND_KEYS[key],
    });
}

/**
 * Assert each block's first contenteditable HTML
 * @param expectedHtml - clean innerHTML per block
 */
export function expectBlocks(expectedHtml: string[]): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .should('have.length', expectedHtml.length);

  expectedHtml.forEach((html, index) => {
    cy.get('[data-cy=editorjs]')
      .find('.ce-block')
      .eq(index)
      .find('[contenteditable=true]')
      .first()
      .should(($el) => {
        expect(cleanHtml($el[0])).to.equal(html);
      });
  });
}

/**
 * Assert the caret is inside the given block at the given text offset
 * @param blockIndex - block that should own the caret
 * @param text - expected textContent of the caret's text node
 * @param offset - expected caret offset
 */
export function expectCaret(blockIndex: number, text: string, offset: number): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(blockIndex)
    .should(($block) => {
      const selection = requireSelection($block[0].ownerDocument);
      const node = selection.anchorNode;

      expect($block[0].contains(node)).to.be.true;
      expect(node && node.textContent).to.equal(text);
      expect(selection.anchorOffset).to.equal(offset);
    });
}

/**
 * Fire ArrowLeft on the focused contenteditable. If the editor does not preventDefault,
 * apply a native-like caret move via Selection.modify (synthetic keydown has no browser default).
 */
export function pressArrowLeftWithNativeMove(): void {
  cy.window()
    .then((win) => {
      const selection = requireSelection(win);
      const anchor = selection.anchorNode;

      if (anchor === null) {
        throw new Error('Expected a caret');
      }

      const parent = anchor.nodeType === Node.ELEMENT_NODE
        ? anchor as HTMLElement
        : anchor.parentElement;

      if (parent === null) {
        throw new Error('Expected a caret parent');
      }

      const contenteditable = parent.closest('[contenteditable=true]') as HTMLElement | null;

      if (contenteditable === null) {
        throw new Error('Expected a contenteditable');
      }

      let prevented = false;

      win.addEventListener('keydown', (event) => {
        prevented = event.defaultPrevented;
      }, {
        once: true,
      });

      contenteditable.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        keyCode: PLAYGROUND_KEYS.ArrowLeft,
        bubbles: true,
        cancelable: true,
      }));

      if (!prevented) {
        selection.modify('move', 'backward', 'character');
      }
    });
}
