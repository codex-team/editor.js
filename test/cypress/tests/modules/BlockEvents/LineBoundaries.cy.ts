import ToolWithLineBreaks from '../../../fixtures/tools/ToolWithLineBreaks';

/**
 * Keys used in the cases
 */
const KEYS = {
  ArrowDown: 40,
  ArrowRight: 39,
  ArrowUp: 38,
  ArrowLeft: 37,
  Delete: 46,
  Backspace: 8,
};

/**
 * Returns a node and an offset to put the Caret to
 */
type CaretPoint = (contenteditable: HTMLElement) => [Node, number];

/**
 * Point at the passed offset inside the passed text node, found by its text
 * @param text - text of the node
 * @param offset - offset inside the node, 'end' for its length
 */
function inText(text: string, offset: number | 'end'): CaretPoint {
  return (contenteditable) => {
    const walker = contenteditable.ownerDocument.createTreeWalker(contenteditable, NodeFilter.SHOW_TEXT);

    while (walker.nextNode()) {
      if (walker.currentNode.textContent === text) {
        return [walker.currentNode, offset === 'end' ? text.length : offset];
      }
    }

    throw new Error(`No text node "${text}"`);
  };
}

/**
 * Point between child nodes of an element
 * @param selector - selector of the element inside the contenteditable, empty for the contenteditable itself
 * @param offset - child index
 */
function inElement(selector: string, offset: number): CaretPoint {
  return (contenteditable) => [selector === '' ? contenteditable : contenteditable.querySelector(selector), offset];
}

/**
 * Creates the Editor with a paragraph, the passed Block and a paragraph
 * @param type - 'paragraph' or 'lineBreaksTool'
 * @param html - content of the middle Block
 */
function createEditor(type: 'paragraph' | 'lineBreaksTool', html: string): void {
  cy.createEditor({
    tools: {
      lineBreaksTool: ToolWithLineBreaks,
    },
    data: {
      blocks: [
        { type: 'paragraph',
          data: { text: 'Previous' } },
        { type,
          data: { text: html } },
        { type: 'paragraph',
          data: { text: 'Next' } },
      ],
    },
  });

  /**
   * Make sure the content is rendered as is
   */
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(1)
    .find('[contenteditable=true]')
    .should(($contenteditable) => {
      expect($contenteditable[0].innerHTML.replace(/ data-empty="(true|false)"/g, '')).to.eq(html);
    });
}

/**
 * Puts the Caret to the middle Block and presses the key
 * @param point - where to put the Caret
 * @param key - key to press
 */
function press(point: CaretPoint, key: keyof typeof KEYS): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(1)
    .find('[contenteditable=true]')
    .click()
    .then(($contenteditable) => {
      const contenteditable = $contenteditable[0];
      const doc = contenteditable.ownerDocument;
      const [node, offset] = point(contenteditable);
      const range = doc.createRange();

      range.setStart(node, offset);
      range.collapse(true);
      doc.getSelection().removeAllRanges();
      doc.getSelection().addRange(range);

      /**
       * The window gets the event after the Editor's listeners
       */
      doc.defaultView.addEventListener('keydown', (event) => {
        contenteditable.dataset.prevented = String(event.defaultPrevented);
      }, { once: true });
    })
    /**
     * Let the Editor update the current input from the new Caret position
     */
    .trigger('mousedown')
    .trigger('keydown', {
      key,
      keyCode: KEYS[key],
    });
}

/**
 * Checks the key was left to the browser: not prevented, Caret is still in the middle Block
 */
function expectNative(): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(1)
    .find('[contenteditable=true]')
    .should('have.attr', 'data-prevented', 'false')
    .then(($contenteditable) => {
      const selection = $contenteditable[0].ownerDocument.getSelection();

      expect($contenteditable[0].contains(selection.anchorNode)).to.be.true;
    });

  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .should('have.length', 3);
}

/**
 * Checks the Editor moved the Caret to the passed Block
 * @param blockIndex - index of the Block that should contain the Caret
 */
function expectCaretInBlock(blockIndex: number): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(1)
    .find('[contenteditable=true]')
    .should('have.attr', 'data-prevented', 'true');

  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(blockIndex)
    .should(($block) => {
      const selection = $block[0].ownerDocument.getSelection();

      expect($block[0].contains(selection.anchorNode)).to.be.true;
    });
}

/**
 * Checks the Editor handled the key itself (merge or remove) and the number of Blocks decreased
 */
function expectHandledByEditor(): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .should('have.length.lessThan', 3);
}

describe('Caret at the boundaries of an input with line breaks', function () {
  describe('plain paragraph', function () {
    describe('trailing <br> (no visible line after it)', function () {
      const html = 'abc<br>';

      (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
        it(`${key} at the end of the text should move Caret to the next Block`, function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), key);
          expectCaretInBlock(2);
        });
      });

      it('Delete at the end of the text should be handled by the Editor', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectHandledByEditor();
      });
    });

    describe('two <br> at the end (a visible empty line)', function () {
      const html = 'abc<br><br>';

      it('ArrowDown at the end of the text should stay native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });

      it('Delete at the end of the text should stay native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('ArrowDown on the empty last line should move Caret to the next Block', function () {
        createEditor('paragraph', html);
        press(inElement('', 2), 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('ArrowUp on the empty last line should stay native', function () {
        createEditor('paragraph', html);
        press(inElement('', 2), 'ArrowUp');
        expectNative();
      });
    });

    describe('leading <br> (a visible empty first line)', function () {
      const html = '<br>abc';

      (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
        it(`${key} at the start of the text should stay native`, function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), key);
          expectNative();
        });

        it(`${key} on the empty first line should move Caret to the previous Block`, function () {
          createEditor('paragraph', html);
          press(inElement('', 0), key);
          expectCaretInBlock(0);
        });
      });

      it('Backspace at the start of the text should stay native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 0), 'Backspace');
        expectNative();
      });

      it('Backspace on the empty first line should be handled by the Editor', function () {
        createEditor('paragraph', html);
        press(inElement('', 0), 'Backspace');
        expectHandledByEditor();
      });

      it('ArrowDown at the end of the text should move Caret to the next Block', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'ArrowDown');
        expectCaretInBlock(2);
      });
    });

    describe('<br> placeholder of an empty Block', function () {
      it('ArrowDown should move Caret to the next Block', function () {
        createEditor('paragraph', '<br>');
        press(inElement('', 0), 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('ArrowUp should move Caret to the previous Block', function () {
        createEditor('paragraph', '<br>');
        press(inElement('', 0), 'ArrowUp');
        expectCaretInBlock(0);
      });
    });

    describe('P5: two <br> only (two visible empty lines)', function () {
      const html = '<br><br>';

      it('ArrowUp from offset 0 (start, before first <br>) moves to Previous', function () {
        createEditor('paragraph', html);
        press(inElement('', 0), 'ArrowUp');
        expectCaretInBlock(0);
      });

      it('ArrowUp from offset 1 (between <br>s) stays native', function () {
        createEditor('paragraph', html);
        press(inElement('', 1), 'ArrowUp');
        expectNative();
      });

      it('ArrowUp from offset 2 (end, after second <br>) stays native', function () {
        createEditor('paragraph', html);
        press(inElement('', 2), 'ArrowUp');
        expectNative();
      });

      it('ArrowDown from offset 0 (before first <br>) stays native', function () {
        createEditor('paragraph', html);
        press(inElement('', 0), 'ArrowDown');
        expectNative();
      });

      it('ArrowDown from offset 1 (between <br>s) moves to Next', function () {
        createEditor('paragraph', html);
        press(inElement('', 1), 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('ArrowDown from offset 2 (end, after second <br>) moves to Next', function () {
        createEditor('paragraph', html);
        press(inElement('', 2), 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('Delete from offset 0 stays native (joins the two empty lines)', function () {
        createEditor('paragraph', html);
        press(inElement('', 0), 'Delete');
        expectNative();
      });

      it('Backspace from offset 2 stays native (joins the two empty lines)', function () {
        createEditor('paragraph', html);
        press(inElement('', 2), 'Backspace');
        expectNative();
      });

      it('Backspace from offset 0 is handled by Editor (removes the block)', function () {
        createEditor('paragraph', html);
        press(inElement('', 0), 'Backspace');
        expectHandledByEditor();
      });

      it('Delete from offset 2 is handled by Editor (merges with Next)', function () {
        createEditor('paragraph', html);
        press(inElement('', 2), 'Delete');
        expectHandledByEditor();
      });
    });
  });

  describe('Tool with line breaks', function () {
    describe('lines without <br>', function () {
      const html = '<div>abc</div><div>def</div>';

      (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
        it(`${key} at the end of a non-last line should stay native`, function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), key);
          expectNative();
        });

        it(`${key} at the end of the last line should move Caret to the next Block`, function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), key);
          expectCaretInBlock(2);
        });
      });

      (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
        it(`${key} at the start of a non-first line should stay native`, function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), key);
          expectNative();
        });

        it(`${key} at the start of the first line should move Caret to the previous Block`, function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), key);
          expectCaretInBlock(0);
        });
      });
    });

    describe('lines with trailing <br> (Firefox)', function () {
      const html = '<div>abc<br></div><div>def<br></div>';

      it('ArrowDown at the end of the first line should stay native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });

      it('ArrowDown at the end of the last line should move Caret to the next Block', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 'end'), 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('Delete at the end of the last line should be handled by the Editor', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 'end'), 'Delete');
        expectCaretInBlock(2);
      });

      it('Delete at the end of the first line should stay native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });
    });

    describe('empty line', function () {
      it('ArrowDown at the end of a line followed by an empty line should stay native', function () {
        createEditor('lineBreaksTool', '<div>abc</div><div><br></div>');
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });

      it('ArrowDown on the empty last line should move Caret to the next Block', function () {
        createEditor('lineBreaksTool', '<div>abc</div><div><br></div>');
        press(inElement('div:last-child', 0), 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('ArrowUp on the empty first line should move Caret to the previous Block', function () {
        createEditor('lineBreaksTool', '<div><br></div><div>abc</div>');
        press(inElement('div:first-child', 0), 'ArrowUp');
        expectCaretInBlock(0);
      });

      it('Backspace at the start of a line after an empty line should stay native', function () {
        createEditor('lineBreaksTool', '<div><br></div><div>abc</div>');
        press(inText('abc', 0), 'Backspace');
        expectNative();
      });

      it('Backspace on an empty line between lines should stay native', function () {
        createEditor('lineBreaksTool', '<div>abc</div><div><br></div><div>def</div>');
        press(inElement('div:nth-child(2)', 0), 'Backspace');
        expectNative();
      });

      it('Backspace on an empty line after an empty line should stay native', function () {
        createEditor('lineBreaksTool', '<div><br></div><div><br></div>');
        press(inElement('div:last-child', 0), 'Backspace');
        expectNative();
      });
    });

    describe('Firefox lines: <div>abc</div><br> after Enter, <div>abc</div>def after typing', function () {
      it('ArrowDown at the end of the first line should stay native, since the <br> renders an empty line', function () {
        createEditor('lineBreaksTool', '<div>abc</div><br>');
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });

      it('Backspace on the empty last line (<br>) should stay native', function () {
        createEditor('lineBreaksTool', '<div>abc</div><br>');
        press(inElement('', 1), 'Backspace');
        expectNative();
      });

      it('ArrowDown at the end of the first line should stay native when the last line is bare text', function () {
        createEditor('lineBreaksTool', '<div>abc</div>def');
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });

      it('ArrowDown at the end of the bare last line should move Caret to the next Block', function () {
        createEditor('lineBreaksTool', '<div>abc</div>def');
        press(inText('def', 'end'), 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('Delete at the end of the bare last line should be handled by the Editor', function () {
        createEditor('lineBreaksTool', '<div>abc</div>def');
        press(inText('def', 'end'), 'Delete');
        expectCaretInBlock(2);
      });
    });

    describe('bare first line (Chrome)', function () {
      const html = 'abc<div>def</div>';

      it('ArrowDown at the end of the bare first line should stay native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });

      it('ArrowUp at the start of the second line should stay native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 0), 'ArrowUp');
        expectNative();
      });

      it('ArrowDown at the end of the last line should move Caret to the next Block', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 'end'), 'ArrowDown');
        expectCaretInBlock(2);
      });
    });

    describe('L5: two <br> only (same as P5)', function () {
      const html = '<br><br>';

      it('ArrowUp from offset 0 moves to Previous', function () {
        createEditor('lineBreaksTool', html);
        press(inElement('', 0), 'ArrowUp');
        expectCaretInBlock(0);
      });

      it('ArrowUp from offset 1 stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inElement('', 1), 'ArrowUp');
        expectNative();
      });

      it('ArrowDown from offset 0 stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inElement('', 0), 'ArrowDown');
        expectNative();
      });

      it('ArrowDown from offset 1 moves to Next', function () {
        createEditor('lineBreaksTool', html);
        press(inElement('', 1), 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('Delete from offset 0 stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inElement('', 0), 'Delete');
        expectNative();
      });

      it('Backspace from offset 2 stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inElement('', 2), 'Backspace');
        expectNative();
      });
    });
  });
});
