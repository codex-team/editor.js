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
  describe('Delete at the end of the line', function () {
    describe('paragraph', function () {
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        /**
         * 'abc<br><br>'
         */
        it('should keep the native behaviour (remove a trailing soft break) when Delete is pressed at the end of the text', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * P6: 'abc<br>def'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        /**
         * P7: 'abc<br><b>de</b>f'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        /**
         * P8: 'abc<span contenteditable="false">X</span>def'
         */
        it('should keep the native behaviour (let the browser remove the span) when Delete is pressed before a non-editable span', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        /**
         * P9: '<div>abc</div><div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first div line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('bare first line followed by a div line', function () {
        const html = 'abc<div>def</div>';

        /**
         * P10: 'abc<div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the bare first line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        /**
         * P11: '<div><div>abc</div><div>def</div></div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first inner line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('empty div line between two text lines', function () {
        const html = '<div>abc</div><div><br></div><div>def</div>';

        /**
         * P12: '<div>abc</div><div><br></div><div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        /**
         * P14: '<div>abc</div>\n<div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('trailing space after text', function () {
        const html = 'abc ';

        /**
         * P16: 'abc '
         */
        it('should keep the native behaviour (remove the trailing space) when Delete is pressed before a trailing space', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('leading and trailing spaces around text', function () {
        const html = ' abc ';

        /**
         * P17: ' abc '
         */
        it('should keep the native behaviour (remove the trailing space) when Delete is pressed before a trailing space', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('space before a soft break between lines', function () {
        const html = 'abc <br>def';

        /**
         * P18: 'abc <br>def'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed before a space and soft break', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('space after a soft break between lines', function () {
        const html = 'abc<br> def';

        /**
         * P19: 'abc<br> def'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('spaces around a soft break between lines', function () {
        const html = 'abc <br> def';

        /**
         * P20: 'abc <br> def'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed before a space and soft break', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        /**
         * L2: 'abc<br><br>'
         */
        it('should keep the native behaviour (remove a trailing soft break) when Delete is pressed at the end of the text', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * L6: 'abc<br>def'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        /**
         * L7: 'abc<br><b>de</b>f'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        /**
         * L8: 'abc<span contenteditable="false">X</span>def'
         */
        it('should keep the native behaviour (let the browser remove the span) when Delete is pressed before a non-editable span', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('div lines with trailing soft breaks (Firefox)', function () {
        const html = '<div>abc<br></div><div>def<br></div>';

        /**
         * '<div>abc<br></div><div>def<br></div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        /**
         * L11: '<div><div>abc</div><div>def</div></div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first inner line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        /**
         * L15: '<div>abc</div>\n<div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('space before a soft break in a line-breaks tool', function () {
        const html = 'abc <br>def';

        /**
         * L21: 'abc <br>def'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      describe('space after a soft break in a line-breaks tool', function () {
        const html = 'abc<br> def';

        /**
         * L22: 'abc<br> def'
         */
        it('should keep the native behaviour (join lines inside the block) when Delete is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });
    });
  });

  describe('Delete at the end of the block', function () {
    describe('paragraph', function () {
      describe('trailing soft break with no visible line after it', function () {
        const html = 'abc<br>';

        /**
         * 'abc<br>'
         */
        it('should merge the next block into the current block when Delete is pressed at the end after a trailing soft break', function () {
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
      });

      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * P5: '<br><br>'
         */
        it('should merge the next block into the current block when Delete is pressed at the end of the empty lines', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'Delete');
          expectHandledByEditor();
        });
      });

      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * P6: 'abc<br>def'
         */
        it('should merge the next block into the current block when Delete is pressed at the end of the second line', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectHandledByEditor();
        });
      });

      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        /**
         * P8: 'abc<span contenteditable="false">X</span>def'
         */
        it('should merge the next block into the current block when Delete is pressed at the end of the block', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectHandledByEditor();
        });
      });

      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        /**
         * P9: '<div>abc</div><div>def</div>'
         */
        it('should merge the next block into the current block when Delete is pressed at the end of the last div line', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectHandledByEditor();
        });
      });

      describe('bare first line followed by a div line', function () {
        const html = 'abc<div>def</div>';

        /**
         * P10: 'abc<div>def</div>'
         */
        it('should merge the next block into the current block when Delete is pressed at the end of the last div line', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectHandledByEditor();
        });
      });

      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        /**
         * P11: '<div><div>abc</div><div>def</div></div>'
         */
        it('should merge the next block into the current block when Delete is pressed at the end of the last inner line', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectHandledByEditor();
        });
      });

      describe('first visual line of the next block', function () {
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
            title: 'should pull only a leading empty line from the next block',
            first: 'xyz',
            second: '<br>abc',
            expectedFirst: 'xyz',
            expectedSecond: 'abc',
            before: 'xyz',
            after: '',
            sameLine: false,
          },
          {
            title: 'should consume one empty line when the next block starts with two',
            first: 'xyz',
            second: '<br><br>abc',
            expectedFirst: 'xyz',
            expectedSecond: '<br>abc',
            before: 'xyz',
            after: '',
            sameLine: false,
          },
          {
            title: 'should append the first soft-break line and leave the rest in the next block',
            first: 'xyz',
            second: 'abc<br>def',
            expectedFirst: 'xyzabc',
            expectedSecond: 'def',
            before: 'xyz',
            after: 'abc',
            sameLine: true,
          },
          {
            title: 'should append the first soft-break line with inline markup and leave the rest',
            first: 'xyz',
            second: 'abc<br><b>de</b>f',
            expectedFirst: 'xyzabc',
            expectedSecond: '<b>de</b>f',
            before: 'xyz',
            after: 'abc',
            sameLine: true,
          },
          {
            title: 'should pull only a leading empty div line from the next block',
            first: 'xyz',
            second: '<div><br></div><div>abc</div>',
            expectedFirst: 'xyz',
            expectedSecond: '<div>abc</div>',
            before: 'xyz',
            after: '',
            sameLine: false,
          },
          {
            title: 'should append the first div line and keep later div lines in the next block',
            first: 'xyz',
            second: '<div>abc</div><div>def</div>',
            expectedFirst: 'xyzabc',
            expectedSecond: '<div>def</div>',
            before: 'xyz',
            after: 'abc',
            sameLine: true,
          },
          {
            title: 'should append the first div line into a div-line current block',
            first: '<div>xyz</div>',
            second: '<div>abc</div><div>def</div>',
            expectedFirst: '<div>xyzabc</div>',
            expectedSecond: '<div>def</div>',
            before: 'xyz',
            after: 'abc',
            sameLine: true,
          },
          {
            title: 'should ignore whitespace between the next block\'s div lines',
            first: 'xyz',
            second: '<div>abc</div>\n<div>def</div>',
            expectedFirst: 'xyzabc',
            expectedSecond: '<div>def</div>',
            before: 'xyz',
            after: 'abc',
            sameLine: true,
          },
          {
            title: 'should append the first nested line and leave the remaining nested lines',
            first: 'xyz',
            second: '<div><div>abc</div><div>def</div></div>',
            expectedFirst: 'xyzabc',
            expectedSecond: '<div><div>def</div></div>',
            before: 'xyz',
            after: 'abc',
            sameLine: true,
          },
          {
            title: 'should cut before a soft-break terminator inside a shared div',
            first: 'xyz',
            second: '<div>a<br>b</div>',
            expectedFirst: 'xyza',
            expectedSecond: '<div>b</div>',
            before: 'xyz',
            after: 'a',
            sameLine: true,
          },
          {
            title: 'should cut the first soft-break line inside a div before a following div',
            first: 'xyz',
            second: '<div>a<br>b</div><div>c</div>',
            expectedFirst: 'xyza',
            expectedSecond: '<div>b</div><div>c</div>',
            before: 'xyz',
            after: 'a',
            sameLine: true,
          },
          {
            title: 'should drop a soft-break terminator nested inside an inline tag',
            first: 'xyz',
            second: '<b>ab<br>c</b>d',
            expectedFirst: 'xyz<b>ab</b>',
            expectedSecond: '<b>c</b>d',
            before: 'xyz',
            after: 'ab',
            sameLine: true,
          },
        ];

        cases.forEach(({ title, first, second, expectedFirst, expectedSecond, before, after, sameLine }) => {
          it(`${title} when the next block has multiple visual lines`, function () {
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
      });

      describe('single-line next block', function () {
        it('should fully merge a single-line next block when Delete is pressed at the end of the current block', function () {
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
      });

      describe('leading space before text', function () {
        const html = ' abc';

        /**
         * P15: ' abc'
         */
        it('should merge the next block into the current block when Delete is pressed at the end of the text', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectHandledByEditor();
        });
      });

      describe('trailing space after text', function () {
        const html = 'abc ';

        /**
         * P16: 'abc '
         */
        it('should merge the next block into the current block when Delete is pressed after a trailing space', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 4];

          press(point, 'Delete');
          expectHandledByEditor();
        });
      });

      describe('leading and trailing spaces around text', function () {
        const html = ' abc ';

        /**
         * P17: ' abc '
         */
        it('should merge the next block into the current block when Delete is pressed after a trailing space', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 5];

          press(point, 'Delete');
          expectHandledByEditor();
        });
      });

      describe('space-only content', function () {
        const html = '   ';

        /**
         * P21: '   '
         */
        it('should merge the next block into the current block when Delete is pressed at the end of space-only content', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 3];

          press(point, 'Delete');
          expectHandledByEditor();
        });
      });

      describe('spaces with only a soft break between them', function () {
        const html = ' <br> ';

        /**
         * P22: ' <br> '
         */
        it('should merge the next block into the current block when Delete is pressed at the end after a trailing space', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => {
            const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
            const secondText = textNodes[1];

            return [secondText, 1];
          };

          press(point, 'Delete');
          expectHandledByEditor();
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('trailing soft break with no visible line after it', function () {
        const html = 'abc<br>';

        /**
         * L1: 'abc<br>'
         */
        it('should move the caret to the next block when Delete is pressed at the end of text with a trailing soft break', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * L6: 'abc<br>def'
         */
        it('should move the caret to the next block when Delete is pressed at the end of the second line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      describe('div lines with trailing soft breaks (Firefox)', function () {
        const html = '<div>abc<br></div><div>def<br></div>';

        /**
         * '<div>abc<br></div><div>def<br></div>'
         */
        it('should move the caret to the next block when Delete is pressed at the end of the last line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      describe('div first line with bare text last line (Firefox)', function () {
        it('should move the caret to the next block when Delete is pressed at the end of the bare last line', function () {
          createEditor('lineBreaksTool', '<div>abc</div>def');
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        /**
         * L11: '<div><div>abc</div><div>def</div></div>'
         */
        it('should move the caret to the next block when Delete is pressed at the end of the last inner line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      describe('leading space before text in a line-breaks tool', function () {
        const html = ' abc';

        /**
         * L19: ' abc'
         */
        it('should move the caret to the next block when Delete is pressed at the end of the text', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      describe('trailing space after text in a line-breaks tool', function () {
        const html = 'abc ';

        /**
         * L20: 'abc '
         */
        it('should move the caret to the next block when Delete is pressed after a trailing space', function () {
          createEditor('lineBreaksTool', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 4];

          press(point, 'Delete');
          expectCaretInBlock(2);
        });
      });

      describe('space-only content in a line-breaks tool', function () {
        const html = '   ';

        /**
         * L23: '   '
         */
        it('should move the caret to the next block when Delete is pressed at the end of space-only content', function () {
          createEditor('lineBreaksTool', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 3];

          press(point, 'Delete');
          expectCaretInBlock(2);
        });
      });

      describe('multiple spaces between words in a line-breaks tool', function () {
        const html = 'abc  def';

        /**
         * L24: 'abc  def'
         */
        it('should move the caret to the next block when Delete is pressed at the end of the text', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });
    });

    describe('multi-input block', function () {
      describe('next multi-input block whose first input has several empty lines', function () {
        it('should not remove a next block whose first input has several empty lines when Delete is pressed at the end of the current block', function () {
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

      describe('non-mergeable multi-input next block with conversionConfig', function () {
        it('should merge a non-mergeable next block through conversionConfig when Delete is pressed at the end of the current block', function () {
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

  describe('Delete on an empty line', function () {
    describe('paragraph', function () {
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * P5: '<br><br>'
         */
        it('should keep the native behaviour (join the two empty lines) when Delete is pressed at the start', function () {
          createEditor('paragraph', html);
          press(inElement('', 0), 'Delete');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * L5: '<br><br>'
         */
        it('should keep the native behaviour (join the two empty lines) when Delete is pressed at the start', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), 'Delete');
          expectNative();
        });
      });
    });
  });

  describe('Delete on the last empty line', function () {
    describe('empty div lines at the start and end around a text line', function () {
      const html = '<div><br></div><div>abc</div><div><br></div>';

      /**
       * P13: '<div><br></div><div>abc</div><div><br></div>'
       */
      it('should keep the native behaviour (join with the trailing empty line) when Delete is pressed at the end of the text line', function () {
        createEditor('paragraph', html);
        press(inText('abc', 'end'), 'Delete');
        expectNative();
      });

      /**
       * P13: '<div><br></div><div>abc</div><div><br></div>'
       */
      it('should merge the next block into the current block when Delete is pressed on the last empty line', function () {
        createEditor('paragraph', html);
        press(inElement('div:nth-child(3)', 0), 'Delete');
        expectHandledByEditor();
      });

      /**
       * P13: '<div><br></div><div>abc</div><div><br></div>'
       */
      /**
       * Playground P13.
       */
      it('should merge the next block into the last empty line when Delete is pressed on that empty line', function () {
        /**
         * Paragraph tip appends into the deepest last visually-empty line.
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

      /**
       * P13: '<div><br></div><div>abc</div><div><br></div>'
       */
      /**
       * Playground P13 (currentInput / click).
       */
      it('should merge the next block when Delete is pressed after clicking the last empty line', function () {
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
    });

    describe('trailing empty line facing a next block that starts with an empty line', function () {
      it('should pull only the leading empty line from the next block when Delete is pressed at the end of a trailing empty line', function () {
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

  describe('Backspace at the start of the block', function () {
    describe('paragraph', function () {
      describe('leading soft break with a visible empty first line', function () {
        const html = '<br>abc';

        /**
         * '<br>abc'
         */
        it('should merge with the previous block when Backspace is pressed on the empty first line', function () {
          createEditor('paragraph', html);
          press(inElement('', 0), 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * P5: '<br><br>'
         */
        it('should remove the block when Backspace is pressed at the start of the empty lines', function () {
          createEditor('paragraph', html);
          press(inElement('', 0), 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * P6: 'abc<br>def'
         */
        it('should merge with the previous block when Backspace is pressed at the start of the first line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        /**
         * P8: 'abc<span contenteditable="false">X</span>def'
         */
        it('should merge with the previous block when Backspace is pressed at the start of the block', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        /**
         * P9: '<div>abc</div><div>def</div>'
         */
        it('should merge with the previous block when Backspace is pressed at the start of the first div line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        /**
         * P11: '<div><div>abc</div><div>def</div></div>'
         */
        it('should merge with the previous block when Backspace is pressed at the start of the first inner line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('empty div line between two text lines', function () {
        const html = '<div>abc</div><div><br></div><div>def</div>';

        /**
         * P12: '<div>abc</div><div><br></div><div>def</div>'
         */
        it('should keep the native behaviour (remove the empty middle line) when Backspace is pressed on the empty middle line', function () {
          createEditor('paragraph', html);
          press(inElement('div:nth-child(2)', 0), 'Backspace');
          expectNative();
        });
      });

      describe('empty div lines at the start and end around a text line', function () {
        const html = '<div><br></div><div>abc</div><div><br></div>';

        /**
         * P13: '<div><br></div><div>abc</div><div><br></div>'
         */
        it('should merge with the previous block when Backspace is pressed on the first empty line', function () {
          createEditor('paragraph', html);
          press(inElement('div:nth-child(1)', 0), 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('leading space before text', function () {
        const html = ' abc';

        /**
         * P15: ' abc'
         */
        it('should merge with the previous block when Backspace is pressed at the start before a leading space', function () {
          createEditor('paragraph', html);
          press(inText(' abc', 0), 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('trailing space after text', function () {
        const html = 'abc ';

        /**
         * P16: 'abc '
         */
        it('should merge with the previous block when Backspace is pressed at the start of the text', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('leading and trailing spaces around text', function () {
        const html = ' abc ';

        /**
         * P17: ' abc '
         */
        it('should merge with the previous block when Backspace is pressed at the start before a leading space', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

          press(point, 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('space-only content', function () {
        const html = '   ';

        /**
         * P21: '   '
         */
        it('should merge with the previous block when Backspace is pressed at the start of space-only content', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

          press(point, 'Backspace');
          expectHandledByEditor();
        });
      });

      describe('spaces with only a soft break between them', function () {
        const html = ' <br> ';

        /**
         * P22: ' <br> '
         */
        it('should merge with the previous block when Backspace is pressed at the start before a leading space', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

          press(point, 'Backspace');
          expectHandledByEditor();
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * L6: 'abc<br>def'
         */
        it('should move the caret to the previous block when Backspace is pressed at the start of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), 'Backspace');
          expectCaretInBlock(0);
        });
      });

      describe('empty line between two text lines', function () {
        it('should keep the native behaviour (remove the empty middle line) when Backspace is pressed on an empty line between lines', function () {
          createEditor('lineBreaksTool', '<div>abc</div><div><br></div><div>def</div>');
          press(inElement('div:nth-child(2)', 0), 'Backspace');
          expectNative();
        });
      });

      describe('div line followed by a soft-break empty line (Firefox)', function () {
        it('should keep the native behaviour (remove the empty last line) when Backspace is pressed on the soft-break empty last line', function () {
          createEditor('lineBreaksTool', '<div>abc</div><br>');
          press(inElement('', 1), 'Backspace');
          expectNative();
        });
      });

      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        /**
         * L11: '<div><div>abc</div><div>def</div></div>'
         */
        it('should move the caret to the previous block when Backspace is pressed at the start of the first inner line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), 'Backspace');
          expectCaretInBlock(0);
        });
      });

      describe('leading space before text in a line-breaks tool', function () {
        const html = ' abc';

        /**
         * L19: ' abc'
         */
        it('should move the caret to the previous block when Backspace is pressed at the start before a leading space', function () {
          createEditor('lineBreaksTool', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

          press(point, 'Backspace');
          expectCaretInBlock(0);
        });
      });

      describe('trailing space after text in a line-breaks tool', function () {
        const html = 'abc ';

        /**
         * L20: 'abc '
         */
        it('should move the caret to the previous block when Backspace is pressed at the start of the text', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), 'Backspace');
          expectCaretInBlock(0);
        });
      });

      describe('space-only content in a line-breaks tool', function () {
        const html = '   ';

        /**
         * L23: '   '
         */
        it('should move the caret to the previous block when Backspace is pressed at the start of space-only content', function () {
          createEditor('lineBreaksTool', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

          press(point, 'Backspace');
          expectCaretInBlock(0);
        });
      });

      describe('multiple spaces between words in a line-breaks tool', function () {
        const html = 'abc  def';

        /**
         * L24: 'abc  def'
         */
        it('should move the caret to the previous block when Backspace is pressed at the start of the text', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), 'Backspace');
          expectCaretInBlock(0);
        });
      });
    });
  });

  describe('Backspace at the start of the line', function () {
    describe('paragraph', function () {
      describe('leading soft break with a visible empty first line', function () {
        const html = '<br>abc';

        /**
         * '<br>abc'
         */
        it('should keep the native behaviour (remove the leading soft break) when Backspace is pressed at the start of the text', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectNative();
        });
      });

      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * P6: 'abc<br>def'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the second line', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        /**
         * P7: 'abc<br><b>de</b>f'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the bold text', function () {
          createEditor('paragraph', html);
          press(inText('de', 0), 'Backspace');
          expectNative();
        });
      });

      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        /**
         * P8: 'abc<span contenteditable="false">X</span>def'
         */
        it('should keep the native behaviour (let the browser remove the span) when Backspace is pressed after a non-editable span', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        /**
         * P9: '<div>abc</div><div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the second div line', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('bare first line followed by a div line', function () {
        const html = 'abc<div>def</div>';

        /**
         * P10: 'abc<div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the second div line', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('empty div line between two text lines', function () {
        const html = '<div>abc</div><div><br></div><div>def</div>';

        /**
         * P12: '<div>abc</div><div><br></div><div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the last line', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('empty div lines at the start and end around a text line', function () {
        const html = '<div><br></div><div>abc</div><div><br></div>';

        /**
         * P13: '<div><br></div><div>abc</div><div><br></div>'
         */
        it('should keep the native behaviour (join with the leading empty line) when Backspace is pressed at the start of the text line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectNative();
        });
      });

      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        /**
         * P14: '<div>abc</div>\n<div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the second line', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('leading space before text', function () {
        const html = ' abc';

        /**
         * P15: ' abc'
         */
        it('should keep the native behaviour (remove the leading space) when Backspace is pressed after a leading space', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectNative();
        });
      });

      describe('leading and trailing spaces around text', function () {
        const html = ' abc ';

        /**
         * P17: ' abc '
         */
        it('should keep the native behaviour (remove the leading space) when Backspace is pressed after a leading space', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 1];

          press(point, 'Backspace');
          expectNative();
        });
      });

      describe('space before a soft break between lines', function () {
        const html = 'abc <br>def';

        /**
         * P18: 'abc <br>def'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the second line', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('space after a soft break between lines', function () {
        const html = 'abc<br> def';

        /**
         * P19: 'abc<br> def'
         */
        it('should keep the native behaviour (remove the leading space or join lines) when Backspace is pressed after a space on the second line', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('spaces around a soft break between lines', function () {
        const html = 'abc <br> def';

        /**
         * P20: 'abc <br> def'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed after a space on the second line', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('space-only content', function () {
        const html = '   ';

        /**
         * P21: '   '
         */
        it('should keep the native behaviour (remove a space) when Backspace is pressed in the middle of space-only content', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 1];

          press(point, 'Backspace');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * L6: 'abc<br>def'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the second line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        /**
         * L7: 'abc<br><b>de</b>f'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the bold text', function () {
          createEditor('lineBreaksTool', html);
          press(inText('de', 0), 'Backspace');
          expectNative();
        });
      });

      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        /**
         * L8: 'abc<span contenteditable="false">X</span>def'
         */
        it('should keep the native behaviour (let the browser remove the span) when Backspace is pressed after a non-editable span', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('empty first line followed by a text line', function () {
        it('should keep the native behaviour (join with the empty line) when Backspace is pressed at the start of a line after an empty line', function () {
          createEditor('lineBreaksTool', '<div><br></div><div>abc</div>');
          press(inText('abc', 0), 'Backspace');
          expectNative();
        });
      });

      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        /**
         * L15: '<div>abc</div>\n<div>def</div>'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the second line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('space before a soft break in a line-breaks tool', function () {
        const html = 'abc <br>def';

        /**
         * L21: 'abc <br>def'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed at the start of the second line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('space after a soft break in a line-breaks tool', function () {
        const html = 'abc<br> def';

        /**
         * L22: 'abc<br> def'
         */
        it('should keep the native behaviour (join lines inside the block) when Backspace is pressed after a space on the second line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      describe('multiple spaces between words in a line-breaks tool', function () {
        const html = 'abc  def';

        /**
         * L24: 'abc  def'
         */
        it('should keep the native behaviour (remove a space) when Backspace is pressed between two spaces', function () {
          createEditor('lineBreaksTool', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 4];

          press(point, 'Backspace');
          expectNative();
        });
      });
    });
  });

  describe('Backspace on an empty line', function () {
    describe('tool with line breaks', function () {
      it('should keep the native behaviour (join the empty lines) when Backspace is pressed on an empty line after an empty line', function () {
        createEditor('lineBreaksTool', '<div><br></div><div><br></div>');
        press(inElement('div:last-child', 0), 'Backspace');
        expectNative();
      });
    });
  });

  describe('Backspace at the end of the block', function () {
    describe('paragraph', function () {
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * P5: '<br><br>'
         */
        it('should keep the native behaviour (join the two empty lines) when Backspace is pressed at the end', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'Backspace');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * L5: '<br><br>'
         */
        it('should keep the native behaviour (join the two empty lines) when Backspace is pressed at the end', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 2), 'Backspace');
          expectNative();
        });
      });
    });
  });

  describe('Backspace at the start of the next block', function () {
    describe('paragraph', function () {
      describe('trailing soft break with no visible line after it', function () {
        const html = 'abc<br>';

        /**
         * 'abc<br>'
         */
        it('should merge the next block into the current block and place the caret at the join when Backspace is pressed at the start of the next block', function () {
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

        /**
         * 'abc<br>'
         */
        /**
         * Playground P1.
         */
        it('should merge the next block text into the current block when Backspace is pressed at the start of the next block', function () {
          /**
           * Sandwich labels match the playground Previous / Next wording.
           */
          cy.createEditor({
            data: {
              blocks: [
                { type: 'paragraph',
                  data: { text: 'Previous block' } },
                { type: 'paragraph',
                  data: { text: 'abc<br>' } },
                { type: 'paragraph',
                  data: { text: 'Next block' } },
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

      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        /**
         * 'abc<br><br>'
         */
        it('should fill the trailing empty line of the current block when Backspace is pressed at the start of the next block', function () {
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

      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * P5: '<br><br>'
         */
        it('should leave one empty line when Backspace merges the next block into a block that had two empty lines', function () {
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
      });

      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        /**
         * P9: '<div>abc</div><div>def</div>'
         */
        it('should merge into the last visual line of the current block when Backspace is pressed at the start of the next block', function () {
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

      describe('bare first line followed by a div line', function () {
        const html = 'abc<div>def</div>';

        /**
         * P10: 'abc<div>def</div>'
         */
        it('should merge into the last visual line of the current block when Backspace is pressed at the start of the next block', function () {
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

      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        /**
         * P11: '<div><div>abc</div><div>def</div></div>'
         */
        it('should merge into the deepest last visual line of the current block when Backspace is pressed at the start of the next block', function () {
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

      describe('empty div line between two text lines', function () {
        const html = '<div>abc</div><div><br></div><div>def</div>';

        /**
         * P12: '<div>abc</div><div><br></div><div>def</div>'
         */
        it('should merge into the last visual line of the current block when Backspace is pressed at the start of the next block', function () {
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

      describe('empty div lines at the start and end around a text line', function () {
        const html = '<div><br></div><div>abc</div><div><br></div>';

        /**
         * P13: '<div><br></div><div>abc</div><div><br></div>'
         */
        /**
         * Playground P13.
         */
        it('should merge into the last empty line of the current block when Backspace is pressed at the start of the next block', function () {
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

      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        /**
         * P14: '<div>abc</div>\n<div>def</div>'
         */
        it('should merge into the last visual line of the current block when Backspace is pressed at the start of the next block', function () {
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

      describe('trailing empty line fixtures', function () {
        /**
         * Paragraph tip clears the deepest last visually-empty line and appends into it.
         */
        const cases: Array<{ title: string; html: string; expected: string }> = [
          {
            title: 'should fill a flat trailing empty line',
            html: '<div>abc</div><div><br></div>',
            expected: '<div>abc</div><div>Next</div>',
          },
          {
            title: 'should fill a trailing empty line after a bare first line',
            html: 'abc<div><br></div>',
            expected: 'abc<div>Next</div>',
          },
          {
            title: 'should fill a trailing empty line inside a nested wrapper',
            html: '<div><div>abc</div><div><br></div></div>',
            expected: '<div><div>abc</div><div>Next</div></div>',
          },
          {
            title: 'should fill a trailing empty line after a whitespace text node',
            html: '<div>abc</div>\n<div><br></div>',
            expected: '<div>abc</div>\n<div>Next</div>',
          },
          {
            title: 'should fill only the last of two trailing empty lines',
            html: '<div>abc</div><div><br></div><div><br></div>',
            expected: '<div>abc</div><div><br></div><div>Next</div>',
          },
        ];

        cases.forEach(({ title, html, expected }) => {
          it(`${title} when the previous block ends with an empty line`, function () {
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

      describe('next block with div visual lines', function () {
        it('should merge the whole next block into the current block when Backspace is pressed at the start of a next block with div lines', function () {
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
      });
    });

    describe('multi-input block', function () {
      /**
       * For now we allow Delete in the previous block to merge a non-mergeable next block
       * (no merge()) through conversionConfig, because that is the more expected behaviour
       * for the user and the conversion config makes it technically possible. Alternatively,
       * Delete could skip the merge when the next block has no merge() and just move the
       * caret, mirroring Backspace.
       */
      it('should only move the caret when Backspace is pressed at the start of the next block and the previous block is not mergeable', function () {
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
    });
  });

  describe('Backspace at the start of the caption input', function () {
    describe('multi-input block', function () {
      it('should move the caret to the end of the last line of the previous input when Backspace is pressed at the start of the caption', function () {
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
  });

  describe('Backspace, ArrowUp or ArrowLeft at the start of an empty first line', function () {
    describe('tool with line breaks', function () {
      describe('leading soft break with a visible empty first line', function () {
        const html = '<br>abc';

        /**
         * L3: '<br>abc'
         */
        (['Backspace', 'ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
          it('should keep the native behaviour (move onto the empty first line) when pressed at the start of the text', function () {
            createEditor('lineBreaksTool', html);
            press(inText('abc', 0), key);
            expectNative();
          });
        });

        /**
         * L3: '<br>abc'
         */
        (['Backspace', 'ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
          it('should move the caret to the previous block when pressed on the empty first line', function () {
            createEditor('lineBreaksTool', html);
            press(inElement('', 0), key);
            expectCaretInBlock(0);
          });
        });
      });
    });
  });

  describe('ArrowDown at the end of the line', function () {
    describe('paragraph', function () {
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * P6: 'abc<br>def'
         */
        it('should keep the native behaviour (move down within the block) when ArrowDown is pressed at the end of the first line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        /**
         * P7: 'abc<br><b>de</b>f'
         */
        it('should keep the native behaviour (move down within the block) when ArrowDown is pressed at the end of the first line', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      describe('space before a soft break between lines', function () {
        const html = 'abc <br>def';

        /**
         * P18: 'abc <br>def'
         */
        it('should keep the native behaviour (move down within the block) when ArrowDown is pressed after a space before a soft break', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => {
            const textNode = Array.from(el.childNodes).find((n) => n.textContent === 'abc ');

            return [textNode, 4];
          };

          press(point, 'ArrowDown');
          expectNative();
        });
      });

      describe('spaces with only a soft break between them', function () {
        const html = ' <br> ';

        /**
         * P22: ' <br> '
         */
        it('should keep the native behaviour (move down within the block) when ArrowDown is pressed before a soft break between spaces', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 1];

          press(point, 'ArrowDown');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * L6: 'abc<br>def'
         */
        it('should keep the native behaviour (move down within the block) when ArrowDown is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        /**
         * L7: 'abc<br><b>de</b>f'
         */
        it('should keep the native behaviour (move down within the block) when ArrowDown is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      describe('div lines with trailing soft breaks (Firefox)', function () {
        const html = '<div>abc<br></div><div>def<br></div>';

        /**
         * '<div>abc<br></div><div>def<br></div>'
         */
        it('should keep the native behaviour (move down within the block) when ArrowDown is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      describe('div first line with bare text last line (Firefox)', function () {
        it('should keep the native behaviour (move down within the block) when ArrowDown is pressed at the end of the first line and the last line is bare text', function () {
          createEditor('lineBreaksTool', '<div>abc</div>def');
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      describe('bare first line followed by a div line (Chrome)', function () {
        const html = 'abc<div>def</div>';

        /**
         * 'abc<div>def</div>'
         */
        it('should keep the native behaviour (move down within the block) when ArrowDown is pressed at the end of the bare first line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });
    });
  });

  describe('ArrowDown at the end of the last line', function () {
    describe('paragraph', function () {
      describe('leading soft break with a visible empty first line', function () {
        const html = '<br>abc';

        /**
         * '<br>abc'
         */
        it('should move the caret to the next block when ArrowDown is pressed at the end of the text', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * P5: '<br><br>'
         */
        it('should move the caret to the next block when ArrowDown is pressed between the soft breaks', function () {
          createEditor('paragraph', html);
          press(inElement('', 1), 'ArrowDown');
          expectCaretInBlock(2);
        });

        /**
         * P5: '<br><br>'
         */
        it('should move the caret to the next block when ArrowDown is pressed at the end after the second soft break', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('space-only content', function () {
        const html = '   ';

        /**
         * P21: '   '
         */
        it('should move the caret to the next block when ArrowDown is pressed at the end of space-only content', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 3];

          press(point, 'ArrowDown');
          expectCaretInBlock(2);
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('div lines with trailing soft breaks (Firefox)', function () {
        const html = '<div>abc<br></div><div>def<br></div>';

        /**
         * '<div>abc<br></div><div>def<br></div>'
         */
        it('should move the caret to the next block when ArrowDown is pressed at the end of the last line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('div first line with bare text last line (Firefox)', function () {
        it('should move the caret to the next block when ArrowDown is pressed at the end of the bare last line', function () {
          createEditor('lineBreaksTool', '<div>abc</div>def');
          press(inText('def', 'end'), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('bare first line followed by a div line (Chrome)', function () {
        const html = 'abc<div>def</div>';

        /**
         * 'abc<div>def</div>'
         */
        it('should move the caret to the next block when ArrowDown is pressed at the end of the last line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * L5: '<br><br>'
         */
        it('should move the caret to the next block when ArrowDown is pressed between the soft breaks', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 1), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });
    });
  });

  describe('ArrowDown on an empty line', function () {
    describe('paragraph', function () {
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        /**
         * 'abc<br><br>'
         */
        it('should keep the native behaviour (move down onto the empty last line) when ArrowDown is pressed at the end of the text', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });

        /**
         * 'abc<br><br>'
         */
        it('should move the caret to the next block when ArrowDown is pressed on the empty last line', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('soft-break placeholder of an empty block', function () {
        it('should move the caret to the next block when ArrowDown is pressed in an empty block', function () {
          createEditor('paragraph', '<br>');
          press(inElement('', 0), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * P5: '<br><br>'
         */
        it('should keep the native behaviour (move down within the empty lines) when ArrowDown is pressed at the start before the first soft break', function () {
          createEditor('paragraph', html);
          press(inElement('', 0), 'ArrowDown');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        /**
         * L2: 'abc<br><br>'
         */
        it('should keep the native behaviour (move down onto the empty last line) when ArrowDown is pressed at the end of the text', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });

        /**
         * L2: 'abc<br><br>'
         */
        it('should move the caret to the next block when ArrowDown is pressed on the empty last line', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 2), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('soft-break placeholder of an empty block', function () {
        const html = '<br>';

        /**
         * L4: '<br>'
         */
        it('should move the caret to the next block when ArrowDown is pressed in an empty block', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('text line followed by an empty last line', function () {
        it('should keep the native behaviour (move onto the empty line) when ArrowDown is pressed at the end of a line followed by an empty line', function () {
          createEditor('lineBreaksTool', '<div>abc</div><div><br></div>');
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });

        it('should move the caret to the next block when ArrowDown is pressed on the empty last line', function () {
          createEditor('lineBreaksTool', '<div>abc</div><div><br></div>');
          press(inElement('div:last-child', 0), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      describe('div line followed by a soft-break empty line (Firefox)', function () {
        it('should keep the native behaviour (move onto the empty line rendered by the soft break) when ArrowDown is pressed at the end of the first line', function () {
          createEditor('lineBreaksTool', '<div>abc</div><br>');
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * L5: '<br><br>'
         */
        it('should keep the native behaviour (move down within the empty lines) when ArrowDown is pressed at the start before the first soft break', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), 'ArrowDown');
          expectNative();
        });
      });
    });
  });

  describe('ArrowDown or ArrowRight at the end of a non-last line', function () {
    describe('tool with line breaks', function () {
      describe('div visual lines without soft breaks', function () {
        const html = '<div>abc</div><div>def</div>';

        /**
         * '<div>abc</div><div>def</div>'
         */
        (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
          it('should keep the native behaviour (move within the block) when pressed at the end of a non-last line', function () {
            createEditor('lineBreaksTool', html);
            press(inText('abc', 'end'), key);
            expectNative();
          });
        });
      });
    });
  });

  describe('ArrowDown or ArrowRight at the end of the last line', function () {
    describe('tool with line breaks', function () {
      describe('div visual lines without soft breaks', function () {
        const html = '<div>abc</div><div>def</div>';

        /**
         * '<div>abc</div><div>def</div>'
         */
        (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
          it('should move the caret to the next block when pressed at the end of the last line', function () {
            createEditor('lineBreaksTool', html);
            press(inText('def', 'end'), key);
            expectCaretInBlock(2);
          });
        });
      });
    });
  });

  describe('ArrowDown or ArrowRight at the end of the line', function () {
    describe('paragraph', function () {
      describe('trailing soft break with no visible line after it', function () {
        const html = 'abc<br>';

        /**
         * 'abc<br>'
         */
        (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
          it('should move the caret to the next block when pressed at the end of text with a trailing soft break', function () {
            createEditor('paragraph', html);
            press(inText('abc', 'end'), key);
            expectCaretInBlock(2);
          });
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('trailing soft break with no visible line after it', function () {
        const html = 'abc<br>';

        /**
         * L1: 'abc<br>'
         */
        (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
          it('should move the caret to the next block when pressed at the end of text with a trailing soft break', function () {
            createEditor('lineBreaksTool', html);
            press(inText('abc', 'end'), key);
            expectCaretInBlock(2);
          });
        });
      });
    });
  });

  describe('ArrowUp at the start of the line', function () {
    describe('paragraph', function () {
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * P6: 'abc<br>def'
         */
        it('should keep the native behaviour (move up within the block) when ArrowUp is pressed at the start of the second line', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'ArrowUp');
          expectNative();
        });
      });

      describe('space after a soft break between lines', function () {
        const html = 'abc<br> def';

        /**
         * P19: 'abc<br> def'
         */
        it('should keep the native behaviour (move up within the block) when ArrowUp is pressed at the start of a spaced second line', function () {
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

      describe('spaces with only a soft break between them', function () {
        const html = ' <br> ';

        /**
         * P22: ' <br> '
         */
        it('should keep the native behaviour (move up within the block) when ArrowUp is pressed after a soft break between spaces', function () {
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
    });

    describe('tool with line breaks', function () {
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        /**
         * L6: 'abc<br>def'
         */
        it('should keep the native behaviour (move up within the block) when ArrowUp is pressed at the start of the second line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'ArrowUp');
          expectNative();
        });
      });

      describe('bare first line followed by a div line (Chrome)', function () {
        const html = 'abc<div>def</div>';

        /**
         * 'abc<div>def</div>'
         */
        it('should keep the native behaviour (move up within the block) when ArrowUp is pressed at the start of the second line', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'ArrowUp');
          expectNative();
        });
      });
    });
  });

  describe('ArrowUp at the start of the first line', function () {
    describe('paragraph', function () {
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * P5: '<br><br>'
         */
        it('should move the caret to the previous block when ArrowUp is pressed at the start before the first soft break', function () {
          createEditor('paragraph', html);
          press(inElement('', 0), 'ArrowUp');
          expectCaretInBlock(0);
        });
      });

      describe('leading space before text', function () {
        const html = ' abc';

        /**
         * P15: ' abc'
         */
        it('should move the caret to the previous block when ArrowUp is pressed at the start before a leading space', function () {
          createEditor('paragraph', html);
          press(inText(' abc', 0), 'ArrowUp');
          expectCaretInBlock(0);
        });
      });

      describe('space-only content', function () {
        const html = '   ';

        /**
         * P21: '   '
         */
        it('should move the caret to the previous block when ArrowUp is pressed at the start of space-only content', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => [el.firstChild, 0];

          press(point, 'ArrowUp');
          expectCaretInBlock(0);
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * L5: '<br><br>'
         */
        it('should move the caret to the previous block when ArrowUp is pressed at the start before the first soft break', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), 'ArrowUp');
          expectCaretInBlock(0);
        });
      });
    });
  });

  describe('ArrowUp on an empty line', function () {
    describe('paragraph', function () {
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        /**
         * 'abc<br><br>'
         */
        it('should keep the native behaviour (move up within the block) when ArrowUp is pressed on the empty last line', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'ArrowUp');
          expectNative();
        });
      });

      describe('soft-break placeholder of an empty block', function () {
        it('should move the caret to the previous block when ArrowUp is pressed in an empty block', function () {
          createEditor('paragraph', '<br>');
          press(inElement('', 0), 'ArrowUp');
          expectCaretInBlock(0);
        });
      });

      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * P5: '<br><br>'
         */
        it('should keep the native behaviour (move up within the empty lines) when ArrowUp is pressed between the soft breaks', function () {
          createEditor('paragraph', html);
          press(inElement('', 1), 'ArrowUp');
          expectNative();
        });

        /**
         * P5: '<br><br>'
         */
        it('should keep the native behaviour (move up within the empty lines) when ArrowUp is pressed at the end after the second soft break', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'ArrowUp');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('soft-break placeholder of an empty block', function () {
        const html = '<br>';

        /**
         * L4: '<br>'
         */
        it('should move the caret to the previous block when ArrowUp is pressed in an empty block', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), 'ArrowUp');
          expectCaretInBlock(0);
        });
      });

      describe('empty first line followed by a text line', function () {
        it('should move the caret to the previous block when ArrowUp is pressed on the empty first line', function () {
          createEditor('lineBreaksTool', '<div><br></div><div>abc</div>');
          press(inElement('div:first-child', 0), 'ArrowUp');
          expectCaretInBlock(0);
        });
      });

      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        /**
         * L5: '<br><br>'
         */
        it('should keep the native behaviour (move up within the empty lines) when ArrowUp is pressed between the soft breaks', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 1), 'ArrowUp');
          expectNative();
        });
      });
    });
  });

  describe('ArrowUp or ArrowLeft at the start of a non-first line', function () {
    describe('tool with line breaks', function () {
      describe('div visual lines without soft breaks', function () {
        const html = '<div>abc</div><div>def</div>';

        /**
         * '<div>abc</div><div>def</div>'
         */
        (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
          it('should keep the native behaviour (move within the block) when pressed at the start of a non-first line', function () {
            createEditor('lineBreaksTool', html);
            press(inText('def', 0), key);
            expectNative();
          });
        });
      });
    });
  });

  describe('ArrowUp or ArrowLeft at the start of the first line', function () {
    describe('paragraph', function () {
      describe('leading soft break with a visible empty first line', function () {
        const html = '<br>abc';

        /**
         * '<br>abc'
         */
        (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
          it('should keep the native behaviour (move onto the empty first line) when pressed at the start of the text', function () {
            createEditor('paragraph', html);
            press(inText('abc', 0), key);
            expectNative();
          });
        });

        /**
         * '<br>abc'
         */
        (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
          it('should move the caret to the previous block when pressed on the empty first line', function () {
            createEditor('paragraph', html);
            press(inElement('', 0), key);
            expectCaretInBlock(0);
          });
        });
      });
    });

    describe('tool with line breaks', function () {
      describe('div visual lines without soft breaks', function () {
        const html = '<div>abc</div><div>def</div>';

        /**
         * '<div>abc</div><div>def</div>'
         */
        (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
          it('should move the caret to the previous block when pressed at the start of the first line', function () {
            createEditor('lineBreaksTool', html);
            press(inText('abc', 0), key);
            expectCaretInBlock(0);
          });
        });
      });
    });
  });
});
