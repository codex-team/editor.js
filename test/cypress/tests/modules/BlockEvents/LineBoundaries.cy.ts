import ToolWithLineBreaks from '../../../fixtures/tools/ToolWithLineBreaks';
import ToolWithSeveralInputs from '../../../fixtures/tools/ToolWithSeveralInputs';
import MergeableToolWithSeveralInputs from '../../../fixtures/tools/MergeableToolWithSeveralInputs';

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
 * Puts the Caret to a Block and presses the key
 * @param point - where to put the Caret
 * @param key - key to press
 * @param blockIndex - which block to target (0=Previous, 1=middle, 2=Next), defaults to 1
 */
function press(point: CaretPoint, key: keyof typeof KEYS, blockIndex = 1): void {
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
 * After a merge, assert the caret is at the glue point by inserting a character.
 * @param beforeMerged - text that should precede the typed marker (e.g. "def", "xyz")
 * @param mergedText - fragment expected after the glue (default "Next")
 * @param blockIndex - block that holds the merge result
 */
function expectCaretAtMergeGlue(beforeMerged: string, mergedText = 'Next', blockIndex = 1): void {
  cy.window()
    .then((win) => {
      const selection = win.getSelection();
      const range = selection.getRangeAt(0);
      const afterCaret = (range.startContainer.textContent ?? '').slice(range.startOffset);

      expect(
        afterCaret.startsWith(mergedText),
        `caret should sit before "${mergedText}", got "${afterCaret}"`
      ).to.be.true;

      win.document.execCommand('insertText', false, 'X');
    });

  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(blockIndex)
    .find('[contenteditable=true]')
    .should(($el) => {
      /**
       * Ignore whitespace-only text nodes between line wrappers (e.g. "\n" in P14)
       */
      const compact = ($el[0].textContent ?? '').replace(/\n/g, '');

      expect(compact).to.include(`${beforeMerged}X${mergedText}`);
    });
}

/**
 * Strip data-empty noise from a block's contenteditable HTML
 * @param $el - jQuery-wrapped contenteditable
 */
function cleanHtml($el: { [index: number]: HTMLElement }): string {
  return $el[0].innerHTML.replace(/ data-empty="(true|false)"/g, '');
}

/**
 * Two-block editor for Delete-at-end / Backspace-from-start merge mirrors
 * @param firstHtml - first paragraph HTML
 * @param secondHtml - second paragraph HTML
 */
function createTwoBlockEditor(firstHtml: string, secondHtml: string): void {
  cy.createEditor({
    data: {
      blocks: [
        {
          type: 'paragraph',
          data: { text: firstHtml },
        },
        {
          type: 'paragraph',
          data: { text: secondHtml },
        },
      ],
    },
  });

  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(0)
    .find('[contenteditable=true]')
    .should(($el) => {
      expect(cleanHtml($el)).to.eq(firstHtml);
    });
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(1)
    .find('[contenteditable=true]')
    .should(($el) => {
      expect(cleanHtml($el)).to.eq(secondHtml);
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

      it('Delete at the end of the text merges Next into abc (HTML assert)', function () {
        /**
         * Previously only checked block count via expectHandledByEditor(), which missed
         * a paragraph merge that left `abc<br>Next` (caret at glue, Next not glued into abc).
         */
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .should(($para) => {
            expect(cleanHtml($para)).to.equal('abcNext');
          });
        expectCaretAtMergeGlue('abc');
      });

      it('Backspace from Next removes trailing br and glues caret after abc', function () {
        createEditor('paragraph', html);
        press(inText('Next', 0), 'Backspace', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .should(($para) => {
            expect(cleanHtml($para)).to.equal('abcNext');
          });
        expectCaretAtMergeGlue('abc');
      });

      it('P1 playground data: Backspace before Next block merges into abc', function () {
        /**
         * Exact playground P1 sandwich labels (Previous block / Next block).
         */
        cy.createEditor({
          data: {
            blocks: [
              { type: 'paragraph', data: { text: 'Previous block' } },
              { type: 'paragraph', data: { text: 'abc<br>' } },
              { type: 'paragraph', data: { text: 'Next block' } },
            ],
          },
        });
        press(inText('Next block', 0), 'Backspace', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .should(($para) => {
            expect(cleanHtml($para)).to.equal('abcNext block');
          });
        expectCaretAtMergeGlue('abc', 'Next block');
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

      it('Backspace from Next fills the empty line with caret before Next', function () {
        createEditor('paragraph', html);
        press(inText('Next', 0), 'Backspace', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .should(($para) => {
            expect(cleanHtml($para)).to.equal('abc<br>Next');
          });
        expectCaretAtMergeGlue('abc');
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

      it('Backspace from Next keeps one empty line (<br>Next)', function () {
        /**
         * Multi-line empty previous must merge (not delete-as-empty). Paragraph
         * merge strips one terminator <br> and keeps the other → <br>Next.
         */
        createEditor('paragraph', html);
        press(inText('Next', 0), 'Backspace', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .should(($para) => {
            expect(cleanHtml($para)).to.equal('<br>Next');
          });
        expectCaretAtMergeGlue('', 'Next');
      });

      /**
       * Chained navigation tests verify the user repro scenario where navigating
       * from a neighboring block into P5 and continuing to navigate stays within
       * P5 (native multi-line navigation) rather than immediately leaving.
       *
       * These are covered by the offset tests above:
       * - From Next at start, ArrowUp → lands at P5 offset 2 (after both brs)
       * - P5 offset 2: ArrowUp stays native (moves to offset 1 or 0)
       * - P5 offset 1/0: further ArrowUp stays native or moves to Previous
       *
       * Similarly from Previous:
       * - From Previous at end, ArrowDown → lands at P5 offset 0
       * - P5 offset 0: ArrowDown stays native (moves to offset 1)
       * - P5 offset 1: ArrowDown moves to Next
       *
       * Testing multi-step keypresses with synthetic events is complex because
       * the browser doesn't actually move the caret in response to our keydown
       * events - we only test whether Editor calls preventDefault.
       */
    });

    describe('P6: soft break in the middle', function () {
      const html = 'abc<br>def';

      it('Delete at end of first line stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of second line stays native', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });

      it('ArrowDown at end of first line stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });

      it('ArrowUp at start of second line stays native', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'ArrowUp');
        expectNative();
      });

      it('Backspace at start of first line is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('abc', 0), 'Backspace');
        expectHandledByEditor();
      });

      it('Delete at end of second line is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('def', 'end'), 'Delete');
        expectHandledByEditor();
      });
    });

    describe('P7: formatted line after soft break', function () {
      const html = 'abc<br><b>de</b>f';

      it('Delete at end of first line stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of bold text stays native', function () {
        createEditor('paragraph', html);
        press(inText('de', 0), 'Backspace');
        expectNative();
      });

      it('ArrowDown at end of first line stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });
    });

    describe('P8: non-editable span inside', function () {
      const html = 'abc<span contenteditable="false">X</span>def';

      it('Delete at end of abc stays native (browser removes span)', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of def stays native (browser removes span)', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });

      it('Backspace at start of abc is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('abc', 0), 'Backspace');
        expectHandledByEditor();
      });

      it('Delete at end of def is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('def', 'end'), 'Delete');
        expectHandledByEditor();
      });
    });

    describe('P9: flat div lines (paragraph)', function () {
      const html = '<div>abc</div><div>def</div>';

      it('Delete at end of first line stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of second line stays native', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });

      it('Backspace at start of first line is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('abc', 0), 'Backspace');
        expectHandledByEditor();
      });

      it('Delete at end of second line is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('def', 'end'), 'Delete');
        expectHandledByEditor();
      });

      it('Backspace from Next merges into last line', function () {
        /**
         * Paragraph (pinned github tip) appends into the deepest last line div.
         */
        createEditor('paragraph', html);
        press(inText('Next', 0), 'Backspace', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .then(($para) => {
            const mergedHtml = $para[0].innerHTML.replace(/ data-empty="(true|false)"/g, '');

            expect(mergedHtml).to.equal('<div>abc</div><div>defNext</div>');
          });
        expectCaretAtMergeGlue('def');
      });
    });

    describe('P10: bare first line + div (paragraph)', function () {
      const html = 'abc<div>def</div>';

      it('Delete at end of bare first line stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of second line stays native', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });

      it('Delete at end of second line is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('def', 'end'), 'Delete');
        expectHandledByEditor();
      });

      it('Backspace from Next merges into last line', function () {
        createEditor('paragraph', html);
        press(inText('Next', 0), 'Backspace', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .then(($para) => {
            const mergedHtml = $para[0].innerHTML.replace(/ data-empty="(true|false)"/g, '');

            expect(mergedHtml).to.equal('abc<div>defNext</div>');
          });
        expectCaretAtMergeGlue('def');
      });
    });

    describe('P11: nested wrapper div', function () {
      const html = '<div><div>abc</div><div>def</div></div>';

      it('Delete at end of first inner line stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of first inner line is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('abc', 0), 'Backspace');
        expectHandledByEditor();
      });

      it('Delete at end of second inner line is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('def', 'end'), 'Delete');
        expectHandledByEditor();
      });

      it('Backspace from Next merges into deepest last line', function () {
        createEditor('paragraph', html);
        press(inText('Next', 0), 'Backspace', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .then(($para) => {
            const mergedHtml = $para[0].innerHTML.replace(/ data-empty="(true|false)"/g, '');

            expect(mergedHtml).to.equal('<div><div>abc</div><div>defNext</div></div>');
          });
        expectCaretAtMergeGlue('def');
      });
    });

    describe('P12: empty div line in the middle (paragraph)', function () {
      const html = '<div>abc</div><div><br></div><div>def</div>';

      it('Delete at end of first line stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace on empty middle line stays native', function () {
        createEditor('paragraph', html);
        press(inElement('div:nth-child(2)', 0), 'Backspace');
        expectNative();
      });

      it('Backspace at start of def stays native', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });

      it('Backspace from Next merges into last line', function () {
        createEditor('paragraph', html);
        press(inText('Next', 0), 'Backspace', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .then(($para) => {
            const mergedHtml = $para[0].innerHTML.replace(/ data-empty="(true|false)"/g, '');

            expect(mergedHtml).to.equal('<div>abc</div><div><br></div><div>defNext</div>');
          });
        expectCaretAtMergeGlue('def');
      });
    });

    describe('P13: empty div lines at start and end (paragraph)', function () {
      const html = '<div><br></div><div>abc</div><div><br></div>';

      it('Backspace on first empty line is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inElement('div:nth-child(1)', 0), 'Backspace');
        expectHandledByEditor();
      });

      it('Backspace at start of abc stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 0), 'Backspace');
        expectNative();
      });

      it('Delete at end of abc stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Delete on last empty line is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inElement('div:nth-child(3)', 0), 'Delete');
        expectHandledByEditor();
      });

      it('P13: Delete on last empty line merges Next block correctly', function () {
        /**
         * Delete from last empty line should merge Next into that trailing empty line
         * (paragraph tip appends into the deepest last visually-empty line).
         */
        createEditor('paragraph', html);

        /* Press Delete from last empty line (third div, offset 0) */
        press(inElement('div:nth-child(3)', 0), 'Delete');

        /* Verify merge happened: should have 2 blocks total (Previous + merged) */
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);

        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .then(($para) => {
            const mergedHtml = $para[0].innerHTML.replace(/ data-empty="(true|false)"/g, '');

            expect(mergedHtml).to.equal('<div><br></div><div>abc</div><div>Next</div>');
          });
      });

      it('P13: currentInput updated on click (root cause test)', function () {
        /**
         * Root cause test: with findAllInputs returning only real inputs, clicking anywhere
         * in the multi-line paragraph should work correctly - currentInput will be the
         * contenteditable (the only input), which equals lastInput, so Delete triggers merge.
         */
        createEditor('paragraph', html);

        /* Click on last empty line and press Delete - should merge (proves currentInput works) */
        press(inElement('div:nth-child(3)', 0), 'Delete');

        /* Verify merge happened: 2 blocks total */
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
      });

      it('P13: Backspace from Next block merges correctly', function () {
        /**
         * Bug 2: Backspace from Next block should merge into the trailing empty line
         * (@editorjs/paragraph 2.11.10-rc.2). Caret must land at the glue before "Next".
         */
        createEditor('paragraph', html);

        /* Press Backspace from start of Next block */
        press(inText('Next', 0), 'Backspace', 2);

        /* Should have 2 blocks after merge */
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);

        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .then(($para) => {
            const mergedHtml = $para[0].innerHTML.replace(/ data-empty="(true|false)"/g, '');

            expect(mergedHtml).to.equal('<div><br></div><div>abc</div><div>Next</div>');
          });

        expectCaretAtMergeGlue('abc');
      });
    });

    describe('P14: whitespace text node between div lines (paragraph)', function () {
      const html = '<div>abc</div>\n<div>def</div>';

      it('Delete at end of first line stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of second line stays native', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });

      it('Backspace from Next merges into last line', function () {
        createEditor('paragraph', html);
        press(inText('Next', 0), 'Backspace', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .then(($para) => {
            const mergedHtml = $para[0].innerHTML.replace(/ data-empty="(true|false)"/g, '');

            expect(mergedHtml).to.equal('<div>abc</div>\n<div>defNext</div>');
          });
        expectCaretAtMergeGlue('def');
      });
    });

    describe('Trailing empty line: Backspace from Next fills deepest empty line', function () {
      /**
       * Paragraph tip clears the deepest last visually-empty line and appends into it.
       */
      const cases: Array<{ title: string; html: string; expected: string }> = [
        {
          title: 'flat trailing empty',
          html: '<div>abc</div><div><br></div>',
          expected: '<div>abc</div><div>Next</div>',
        },
        {
          title: 'bare first line + trailing empty',
          html: 'abc<div><br></div>',
          expected: 'abc<div>Next</div>',
        },
        {
          title: 'nested wrapper + trailing empty',
          html: '<div><div>abc</div><div><br></div></div>',
          expected: '<div><div>abc</div><div>Next</div></div>',
        },
        {
          title: 'whitespace text node before trailing empty',
          html: '<div>abc</div>\n<div><br></div>',
          expected: '<div>abc</div>\n<div>Next</div>',
        },
        {
          title: 'two trailing empty lines — only the last is filled',
          html: '<div>abc</div><div><br></div><div><br></div>',
          expected: '<div>abc</div><div><br></div><div>Next</div>',
        },
      ];

      cases.forEach(({ title, html, expected }) => {
        it(`Backspace from Next: ${title}`, function () {
          createEditor('paragraph', html);
          press(inText('Next', 0), 'Backspace', 2);
          cy.get('[data-cy=editorjs]')
            .find('.ce-block')
            .should('have.length', 2);
          cy.get('[data-cy=editorjs]')
            .find('.ce-block')
            .eq(1)
            .find('.ce-paragraph')
            .should(($para) => {
              expect(cleanHtml($para)).to.equal(expected);
            });
          expectCaretAtMergeGlue('abc');
        });
      });
    });

    describe('Merge: Delete at end of first block (first visual line only)', function () {
      /**
       * Delete at END of the first block merges ONLY the first visual line of the next
       * block; remaining lines stay in block 2. Single-line next still whole-merges.
       * First-line fragment is sanitized with paragraph config; the remainder never is.
       */
      const cases: Array<{
        title: string;
        first: string;
        second: string;
        expectedFirst: string;
        expectedSecond: string | null;
        before: string;
        after: string;
        sameLine: boolean;
      }> = [
        {
          title: 'leading br — empty first line only',
          first: 'xyz',
          second: '<br>abc',
          expectedFirst: 'xyz',
          expectedSecond: 'abc',
          before: 'xyz',
          after: '',
          sameLine: false,
        },
        {
          title: 'double leading br — one empty line consumed',
          first: 'xyz',
          second: '<br><br>abc',
          expectedFirst: 'xyz',
          expectedSecond: '<br>abc',
          before: 'xyz',
          after: '',
          sameLine: false,
        },
        {
          title: 'soft break abc<br>def — no leftover empty line',
          first: 'xyz',
          second: 'abc<br>def',
          expectedFirst: 'xyzabc',
          expectedSecond: 'def',
          before: 'xyz',
          after: 'abc',
          sameLine: true,
        },
        {
          title: 'formatted soft break abc<br><b>de</b>f — no leftover empty line',
          first: 'xyz',
          second: 'abc<br><b>de</b>f',
          expectedFirst: 'xyzabc',
          expectedSecond: '<b>de</b>f',
          before: 'xyz',
          after: 'abc',
          sameLine: true,
        },
        {
          title: 'empty div line then abc — empty line only',
          first: 'xyz',
          second: '<div><br></div><div>abc</div>',
          expectedFirst: 'xyz',
          expectedSecond: '<div>abc</div>',
          before: 'xyz',
          after: '',
          sameLine: false,
        },
        {
          title: 'flat div lines — abc merges, def stays',
          first: 'xyz',
          second: '<div>abc</div><div>def</div>',
          expectedFirst: 'xyzabc',
          expectedSecond: '<div>def</div>',
          before: 'xyz',
          after: 'abc',
          sameLine: true,
        },
        {
          title: 'div first + flat div lines',
          first: '<div>xyz</div>',
          second: '<div>abc</div><div>def</div>',
          expectedFirst: '<div>xyzabc</div>',
          expectedSecond: '<div>def</div>',
          before: 'xyz',
          after: 'abc',
          sameLine: true,
        },
        {
          title: 'whitespace node between next div lines',
          first: 'xyz',
          second: '<div>abc</div>\n<div>def</div>',
          expectedFirst: 'xyzabc',
          expectedSecond: '<div>def</div>',
          before: 'xyz',
          after: 'abc',
          sameLine: true,
        },
        {
          title: 'nested wrapper next',
          first: 'xyz',
          second: '<div><div>abc</div><div>def</div></div>',
          expectedFirst: 'xyzabc',
          expectedSecond: '<div><div>def</div></div>',
          before: 'xyz',
          after: 'abc',
          sameLine: true,
        },
        {
          title: 'soft break inside one div — a merges, b stays',
          first: 'xyz',
          second: '<div>a<br>b</div>',
          expectedFirst: 'xyza',
          expectedSecond: '<div>b</div>',
          before: 'xyz',
          after: 'a',
          sameLine: true,
        },
        {
          title: 'soft break inside first div then another div',
          first: 'xyz',
          second: '<div>a<br>b</div><div>c</div>',
          expectedFirst: 'xyza',
          expectedSecond: '<div>b</div><div>c</div>',
          before: 'xyz',
          after: 'a',
          sameLine: true,
        },
        {
          title: 'terminator br nested in inline tag',
          first: 'xyz',
          second: '<b>ab<br>c</b>d',
          expectedFirst: 'xyzab',
          expectedSecond: '<b>c</b>d',
          before: 'xyz',
          after: 'ab',
          sameLine: true,
        },
      ];

      cases.forEach(({ title, first, second, expectedFirst, expectedSecond, before, after, sameLine }) => {
        it(`Delete at end: ${title}`, function () {
          createTwoBlockEditor(first, second);
          press(inText(before, 'end'), 'Delete', 0);

          const blockCount = expectedSecond === null ? 1 : 2;

          cy.get('[data-cy=editorjs]')
            .find('.ce-block')
            .should('have.length', blockCount);
          cy.get('[data-cy=editorjs]')
            .find('.ce-block')
            .eq(0)
            .find('.ce-paragraph')
            .should(($para) => {
              expect(cleanHtml($para)).to.equal(expectedFirst);
            });

          if (expectedSecond !== null) {
            cy.get('[data-cy=editorjs]')
              .find('.ce-block')
              .eq(1)
              .find('.ce-paragraph')
              .should(($para) => {
                expect(cleanHtml($para)).to.equal(expectedSecond);
              });
          }

          if (sameLine) {
            expectCaretAtMergeGlue(before, after, 0);
          } else {
            cy.window()
              .then((win) => {
                const selection = win.getSelection();
                const range = selection.getRangeAt(0);
                const text = range.startContainer.textContent ?? '';
                const beforeCaret = text.slice(0, range.startOffset);

                expect(beforeCaret.endsWith(before), `caret should sit after "${before}"`).to.be.true;

                win.document.execCommand('insertText', false, 'X');
              });

            cy.get('[data-cy=editorjs]')
              .find('.ce-block')
              .eq(0)
              .find('[contenteditable=true]')
              .should(($el) => {
                expect(cleanHtml($el)).to.include(`${before}X`);
              });
          }
        });
      });

      it('Delete at end: single-line next still whole-merges', function () {
        createTwoBlockEditor('xyz', 'abc');
        press(inText('xyz', 'end'), 'Delete', 0);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 1);
        cy.get('[data-cy=editorjs]')
          .find('.ce-paragraph')
          .should(($para) => {
            expect(cleanHtml($para)).to.equal('xyzabc');
          });
        expectCaretAtMergeGlue('xyz', 'abc', 0);
      });

      it('Backspace from div-line next: paragraph save normalizes to br lines', function () {
        /**
         * Whole-block Backspace merge still uses block.data → paragraph.save(), which
         * normalizeDivLines to abc<br>def so sanitize keeps the soft break.
         */
        createTwoBlockEditor('xyz', '<div>abc</div><div>def</div>');
        press(inText('abc', 0), 'Backspace', 1);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 1);
        cy.get('[data-cy=editorjs]')
          .find('.ce-paragraph')
          .should(($para) => {
            expect(cleanHtml($para)).to.equal('xyzabc<br>def');
          });
        expectCaretAtMergeGlue('xyz', 'abc', 0);
      });

      it('Delete at end: trailing empty first + leading empty next (first line only)', function () {
        /**
         * End of the block is the trailing empty line. Next's first line is empty —
         * only that empty line is consumed (br-only fragment is empty for merge data);
         * "abc" stays in block 2.
         */
        createTwoBlockEditor(
          '<div>xyz</div><div><br></div>',
          '<div><br></div><div>abc</div>'
        );
        press(inElement('div:nth-child(2)', 0), 'Delete', 0);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(0)
          .find('.ce-paragraph')
          .should(($para) => {
            expect(cleanHtml($para)).to.equal('<div>xyz</div><div><br></div>');
          });
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('.ce-paragraph')
          .should(($para) => {
            expect(cleanHtml($para)).to.equal('<div>abc</div>');
          });
      });
    });
  });

  describe('Tool with line breaks', function () {
    describe('L1: trailing single br (lineBreaksTool)', function () {
      const html = 'abc<br>';

      (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
        it(`${key} at end of text should move to Next`, function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), key);
          expectCaretInBlock(2);
        });
      });

      it('Delete at end of text should move to Next (lineBreaksTool merges differently)', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectCaretInBlock(2);
      });
    });

    describe('L2: double trailing br (lineBreaksTool)', function () {
      const html = 'abc<br><br>';

      it('ArrowDown at end of text stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });

      it('Delete at end of text stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('ArrowDown on empty last line moves to Next', function () {
        createEditor('lineBreaksTool', html);
        press(inElement('', 2), 'ArrowDown');
        expectCaretInBlock(2);
      });
    });

    describe('L3: leading br (lineBreaksTool)', function () {
      const html = '<br>abc';

      (['Backspace', 'ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
        it(`${key} at start of text stays native`, function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), key);
          expectNative();
        });

        it(`${key} on empty first line moves to Previous`, function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), key);
          expectCaretInBlock(0);
        });
      });
    });

    describe('L4: placeholder br only (lineBreaksTool)', function () {
      const html = '<br>';

      it('ArrowDown moves to Next', function () {
        createEditor('lineBreaksTool', html);
        press(inElement('', 0), 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('ArrowUp moves to Previous', function () {
        createEditor('lineBreaksTool', html);
        press(inElement('', 0), 'ArrowUp');
        expectCaretInBlock(0);
      });
    });

    describe('L6: soft break in the middle (lineBreaksTool)', function () {
      const html = 'abc<br>def';

      it('Delete at end of first line stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of second line stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });

      it('ArrowDown at end of first line stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });

      it('ArrowUp at start of second line stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 0), 'ArrowUp');
        expectNative();
      });

      it('Backspace at start of first line moves to Previous (lineBreaksTool internal boundaries)', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 0), 'Backspace');
        expectCaretInBlock(0);
      });

      it('Delete at end of second line moves to Next (lineBreaksTool internal boundaries)', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 'end'), 'Delete');
        expectCaretInBlock(2);
      });
    });

    describe('L7: formatted line after soft break (lineBreaksTool)', function () {
      const html = 'abc<br><b>de</b>f';

      it('Delete at end of first line stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of bold text stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('de', 0), 'Backspace');
        expectNative();
      });

      it('ArrowDown at end of first line stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'ArrowDown');
        expectNative();
      });
    });

    describe('L8: non-editable span inside (lineBreaksTool)', function () {
      const html = 'abc<span contenteditable="false">X</span>def';

      it('Delete at end of abc stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of def stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });
    });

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

    describe('L11: nested wrapper div (lineBreaksTool)', function () {
      const html = '<div><div>abc</div><div>def</div></div>';

      it('Backspace at start of first inner line moves to Previous (lineBreaksTool internal boundaries)', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 0), 'Backspace');
        expectCaretInBlock(0);
      });

      it('Delete at end of first inner line stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Delete at end of second inner line moves to Next (lineBreaksTool internal boundaries)', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 'end'), 'Delete');
        expectCaretInBlock(2);
      });
    });

    describe('L15: whitespace text node between div lines (lineBreaksTool)', function () {
      const html = '<div>abc</div>\n<div>def</div>';

      it('Delete at end of first line stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of second line stays native (joins lines)', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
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

      /**
       * Chained navigation for L5 is covered by the offset tests above,
       * same reasoning as P5 chained tests.
       */
    });
  });

  describe('Whitespace cases', function () {
    describe('P15: leading space', function () {
      const html = ' abc';

      it('Backspace at offset 0 (before space) is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText(' abc', 0), 'Backspace');
        expectHandledByEditor();
      });

      it('ArrowUp at offset 0 (before space) moves to Previous', function () {
        createEditor('paragraph', html);
        press(inText(' abc', 0), 'ArrowUp');
        expectCaretInBlock(0);
      });

      it('Backspace at offset 1 (after space, before "a") removes space and stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 0), 'Backspace');
        expectNative();
      });

      it('Delete at end of "abc" is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectHandledByEditor();
      });
    });

    describe('P16: trailing space', function () {
      const html = 'abc ';

      it('Backspace at start of "abc" is handled by Editor', function () {
        createEditor('paragraph', html);
        press(inText('abc', 0), 'Backspace');
        expectHandledByEditor();
      });

      it('Delete at end of "abc" (before space) removes space and stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Delete at offset 4 (after space) is handled by Editor', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 4];

        press(point, 'Delete');
        expectHandledByEditor();
      });
    });

    describe('P17: leading and trailing spaces', function () {
      const html = ' abc ';

      it('Backspace at offset 0 is handled by Editor', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

        press(point, 'Backspace');
        expectHandledByEditor();
      });

      it('Delete at end (offset 5) is handled by Editor', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 5];

        press(point, 'Delete');
        expectHandledByEditor();
      });

      it('Backspace after leading space removes space', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 1];

        press(point, 'Backspace');
        expectNative();
      });

      it('Delete before trailing space removes space', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });
    });

    describe('P18: space before br', function () {
      const html = 'abc <br>def';

      it('Delete at end of "abc" (before space) stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of "def" stays native', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });

      it('ArrowDown after space (before br) stays native', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => {
          const textNode = Array.from(el.childNodes).find((n) => n.textContent === 'abc ');

          return [textNode, 4];
        };

        press(point, 'ArrowDown');
        expectNative();
      });
    });

    describe('P19: space after br', function () {
      const html = 'abc<br> def';

      it('Delete at end of "abc" stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace before "d" (after space) stays native', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });

      it('ArrowUp before space (after br) stays native', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => {
          const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
          const secondText = textNodes.find((n) => n.textContent === ' def');

          return [secondText, 0];
        };

        press(point, 'ArrowUp');
        expectNative();
      });
    });

    describe('P20: spaces around br', function () {
      const html = 'abc <br> def';

      it('Delete at end of "abc" (before space) stays native', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of "def" (after space) stays native', function () {
        createEditor('paragraph', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });
    });

    describe('P21: only spaces', function () {
      const html = '   ';

      it('Backspace at start (offset 0) is handled by Editor', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

        press(point, 'Backspace');
        expectHandledByEditor();
      });

      it('Delete at end (offset 3) is handled by Editor', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 3];

        press(point, 'Delete');
        expectHandledByEditor();
      });

      it('ArrowUp at start moves to Previous', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

        press(point, 'ArrowUp');
        expectCaretInBlock(0);
      });

      it('ArrowDown at end moves to Next', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 3];

        press(point, 'ArrowDown');
        expectCaretInBlock(2);
      });

      it('Backspace in middle (offset 1) stays native', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 1];

        press(point, 'Backspace');
        expectNative();
      });
    });

    describe('P22: spaces with br only', function () {
      const html = ' <br> ';

      it('Backspace at offset 0 is handled by Editor', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

        press(point, 'Backspace');
        expectHandledByEditor();
      });

      it('Delete at end is handled by Editor', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => {
          const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
          const secondText = textNodes[1];

          return [secondText, 1];
        };

        press(point, 'Delete');
        expectHandledByEditor();
      });

      it('ArrowDown before br stays native', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 1];

        press(point, 'ArrowDown');
        expectNative();
      });

      it('ArrowUp after br stays native', function () {
        createEditor('paragraph', html);
        const point = (el: HTMLElement): [Node, number] => {
          const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
          const secondText = textNodes[1];

          return [secondText, 0];
        };

        press(point, 'ArrowUp');
        expectNative();
      });
    });

    describe('L19: leading space (lineBreaks)', function () {
      const html = ' abc';

      it('Backspace at offset 0 moves to Previous', function () {
        createEditor('lineBreaksTool', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

        press(point, 'Backspace');
        expectCaretInBlock(0);
      });

      it('Delete at end moves to Next', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectCaretInBlock(2);
      });
    });

    describe('L20: trailing space (lineBreaks)', function () {
      const html = 'abc ';

      it('Backspace at start moves to Previous', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 0), 'Backspace');
        expectCaretInBlock(0);
      });

      it('Delete at end moves to Next', function () {
        createEditor('lineBreaksTool', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 4];

        press(point, 'Delete');
        expectCaretInBlock(2);
      });
    });

    describe('L21: space before br (lineBreaks)', function () {
      const html = 'abc <br>def';

      it('Delete at end of "abc" stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace at start of "def" stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });
    });

    describe('L22: space after br (lineBreaks)', function () {
      const html = 'abc<br> def';

      it('Delete at end of "abc" stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      it('Backspace before "d" stays native', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 0), 'Backspace');
        expectNative();
      });
    });

    describe('L23: only spaces (lineBreaks)', function () {
      const html = '   ';

      it('Backspace at start moves to Previous', function () {
        createEditor('lineBreaksTool', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

        press(point, 'Backspace');
        expectCaretInBlock(0);
      });

      it('Delete at end moves to Next', function () {
        createEditor('lineBreaksTool', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 3];

        press(point, 'Delete');
        expectCaretInBlock(2);
      });
    });

    describe('L24: multiple spaces between words', function () {
      const html = 'abc  def';

      it('Backspace at start of "abc" moves to Previous', function () {
        createEditor('lineBreaksTool', html);
        press(inText('abc', 0), 'Backspace');
        expectCaretInBlock(0);
      });

      it('Delete at end of "def" moves to Next', function () {
        createEditor('lineBreaksTool', html);
        press(inText('def', 'end'), 'Delete');
        expectCaretInBlock(2);
      });

      it('Backspace between two spaces stays native', function () {
        createEditor('lineBreaksTool', html);
        const point = (el: HTMLElement): [Node, number] => [el.firstChild, 4];

        press(point, 'Backspace');
        expectNative();
      });
    });

    describe('Q3: multi-field empty — Delete checks next firstInput', function () {
      it('Delete at end does not drop a multi-input block whose first field is <br><br>', function () {
        cy.createEditor({
          tools: {
            severalInputs: MergeableToolWithSeveralInputs,
          },
          data: {
            blocks: [
              {
                type: 'severalInputs',
                data: { text: 'xyz',
                  caption: '' },
              },
              {
                type: 'severalInputs',
                data: { text: '<br><br>',
                  caption: '' },
              },
            ],
          },
        });

        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(0)
          .find('[data-cy=several-inputs-caption]')
          .click()
          .then(($el) => {
            const el = $el[0];
            const doc = el.ownerDocument;
            const range = doc.createRange();

            range.selectNodeContents(el);
            range.collapse(false);
            doc.getSelection()?.removeAllRanges();
            doc.getSelection()?.addRange(range);
          })
          .trigger('keydown', {
            keyCode: KEYS.Delete,
            key: 'Delete',
            code: 'Delete',
            which: KEYS.Delete,
            bubbles: true,
            cancelable: true,
          });

        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(1)
          .find('[data-cy=several-inputs-text]')
          .should(($el) => {
            expect(cleanHtml($el)).to.equal('<br>');
          });
      });
    });

    describe('Q2: Backspace at caption start goes to end of last text line', function () {
      it('caret lands after Second line, not First line', function () {
        cy.createEditor({
          tools: {
            severalInputs: ToolWithSeveralInputs,
          },
          data: {
            blocks: [
              {
                type: 'severalInputs',
                data: {
                  text: 'First line<br>Second line',
                  caption: 'Caption',
                },
              },
            ],
          },
        });

        cy.get('[data-cy=editorjs]')
          .find('[data-cy=several-inputs-caption]')
          .click()
          .then(($el) => {
            const el = $el[0];
            const doc = el.ownerDocument;
            const range = doc.createRange();

            range.setStart(el.firstChild ?? el, 0);
            range.collapse(true);
            doc.getSelection()?.removeAllRanges();
            doc.getSelection()?.addRange(range);
          })
          .trigger('keydown', {
            keyCode: KEYS.Backspace,
            key: 'Backspace',
            code: 'Backspace',
            which: KEYS.Backspace,
            bubbles: true,
            cancelable: true,
          });

        cy.window()
          .then((win) => {
            const selection = win.getSelection();
            const range = selection.getRangeAt(0);
            const text = range.startContainer.textContent ?? '';
            const beforeCaret = text.slice(0, range.startOffset);

            expect(beforeCaret.endsWith('Second line'), `caret after Second line, got "${beforeCaret}"`).to.be.true;

            win.document.execCommand('insertText', false, 'X');
          });

        cy.get('[data-cy=editorjs]')
          .find('[data-cy=several-inputs-text]')
          .should(($el) => {
            expect(cleanHtml($el)).to.equal('First line<br>Second lineX');
          });
      });
    });

    describe('Quote-like Backspace/Delete asymmetry via conversionConfig', function () {
      /**
       * For now we allow Delete in the previous block to merge a non-mergeable next block
       * (no merge()) through conversionConfig, because that is the more expected behaviour
       * for the user and the conversion config makes it technically possible. Alternatively,
       * Delete could skip the merge when the next block has no merge() and just move the
       * caret, mirroring Backspace.
       */
      it('Backspace at start of paragraph after quote-like only moves the caret', function () {
        cy.createEditor({
          tools: {
            severalInputs: ToolWithSeveralInputs,
          },
          data: {
            blocks: [
              {
                type: 'severalInputs',
                data: { text: 'Quote text',
                  caption: 'Caption' },
              },
              {
                type: 'paragraph',
                data: { text: 'After' },
              },
            ],
          },
        });

        press(inText('After', 0), 'Backspace', 1);

        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 2);
        cy.get('[data-cy=editorjs]')
          .find('[data-cy=several-inputs-caption]')
          .should(($el) => {
            expect(cleanHtml($el)).to.equal('Caption');
          });
        cy.window()
          .then((win) => {
            const selection = win.getSelection();
            const range = selection.getRangeAt(0);
            const text = range.startContainer.textContent ?? '';
            const beforeCaret = text.slice(0, range.startOffset);

            expect(beforeCaret.endsWith('Caption')).to.be.true;
          });
      });

      it('Delete at end of paragraph before quote-like merges via conversionConfig', function () {
        cy.createEditor({
          tools: {
            severalInputs: ToolWithSeveralInputs,
          },
          data: {
            blocks: [
              {
                type: 'paragraph',
                data: { text: 'Before' },
              },
              {
                type: 'severalInputs',
                data: { text: 'Quote text',
                  caption: 'Caption' },
              },
            ],
          },
        });

        press(inText('Before', 'end'), 'Delete', 0);

        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .should('have.length', 1);
        cy.get('[data-cy=editorjs]')
          .find('.ce-paragraph')
          .should(($para) => {
            const html = cleanHtml($para);

            expect(html).to.include('Before');
            expect(html).to.include('Quote text');
          });
      });
    });
  });
});
