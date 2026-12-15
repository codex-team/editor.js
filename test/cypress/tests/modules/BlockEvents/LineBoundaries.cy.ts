import ToolWithLineBreaks from '../../../fixtures/tools/ToolWithLineBreaks';
import ToolWithSeveralInputs from '../../../fixtures/tools/ToolWithSeveralInputs';
import MergeableToolWithSeveralInputs from '../../../fixtures/tools/MergeableToolWithSeveralInputs';
import ToolWithOwnElementSave, {
  ToolWithOwnElementSaveNoConversion,
} from '../../../fixtures/tools/ToolWithOwnElementSave';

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
 * Narrow a possibly-null DOM node for caret fixtures
 * @param node - candidate node
 * @param label - error label when missing
 */
function requireNode(node: Node | null | undefined, label: string): Node {
  if (node === null || node === undefined) {
    throw new Error(`Expected ${label}`);
  }

  return node;
}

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
 * Point at the passed offset inside a text node that equals or contains `text`.
 * Exact node text wins; otherwise the first substring match is used (for nodes like " abc").
 * @param text - exact text, or a substring of the text node
 * @param offset - offset inside `text` ('end' for its length); added to the substring start when matched
 */
function inText(text: string, offset: number | 'end'): CaretPoint {
  return (contenteditable) => {
    const walker = contenteditable.ownerDocument.createTreeWalker(contenteditable, NodeFilter.SHOW_TEXT);
    let substringMatch: [Node, number] | null = null;

    while (walker.nextNode()) {
      const content = walker.currentNode.textContent ?? '';

      if (content === text) {
        return [walker.currentNode, offset === 'end' ? text.length : offset];
      }

      /**
       * Adjacent spaces often live in the same text node (" abc", "abc ", "abc  def").
       * Prefer an exact node match above; otherwise place relative to the substring.
       */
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
 * Point between child nodes of an element
 * @param selector - selector of the element inside the contenteditable, empty for the contenteditable itself
 * @param offset - child index
 */
function inElement(selector: string, offset: number): CaretPoint {
  return (contenteditable) => {
    if (selector === '') {
      return [contenteditable, offset];
    }

    const element = contenteditable.querySelector(selector);

    if (element === null) {
      throw new Error(`No element "${selector}"`);
    }

    return [element, offset];
  };
}

/**
 * Caret at an offset inside the contenteditable's first child
 * @param offset - offset inside the first child
 */
function inFirstChild(offset: number): CaretPoint {
  return (contenteditable) => [requireNode(contenteditable.firstChild, 'firstChild'), offset];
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
      const selection = requireSelection(doc);
      const view = doc.defaultView;

      if (view === null) {
        throw new Error('Expected a defaultView');
      }

      range.setStart(node, offset);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);

      /**
       * The window gets the event after the Editor's listeners
       */
      view.addEventListener('keydown', (event) => {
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
      const selection = requireSelection($contenteditable[0].ownerDocument);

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
      const selection = requireSelection($block[0].ownerDocument);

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
      const selection = requireSelection(win);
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
 * Assert each block's first contenteditable HTML equals the expected list (by block index).
 * @param expectedHtml - clean innerHTML per block, in order
 */
function expectBlocks(expectedHtml: string[]): void {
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
        expect(cleanHtml($el)).to.equal(html);
      });
  });
}

/**
 * Assert the caret is in the given block immediately after the given text
 * (start of the text node ends with that prefix), by typing a marker.
 * Use when the merged content starts in a following node (e.g. after a soft break).
 * @param text - text that should end at the caret
 * @param blockIndex - block that holds the caret
 */
function expectCaretAfter(text: string, blockIndex: number): void {
  cy.window()
    .then((win) => {
      const selection = requireSelection(win);
      const range = selection.getRangeAt(0);
      const beforeCaret = (range.startContainer.textContent ?? '').slice(0, range.startOffset);

      expect(beforeCaret.endsWith(text), `caret should sit after "${text}", got "${beforeCaret}"`).to.be.true;

      win.document.execCommand('insertText', false, 'X');
    });

  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(blockIndex)
    .find('[contenteditable=true]')
    .should(($el) => {
      expect(cleanHtml($el)).to.include(`${text}X`);
    });
}

describe('Caret at the boundaries of an input with line breaks', function () {
  describe('Delete at the end of the line', function () {
    describe('paragraph', function () {
      /**
       * <p>abc|<br><br></p>
       * Keep the native behaviour (remove a trailing soft break).
       */
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        it('should keep the native behaviour (remove a trailing soft break)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P6: <p>abc|<br>def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P7: <p>abc|<br><b>de</b>f</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P8: <p>abc|<span contenteditable="false">X</span>def</p>
       * Keep the native behaviour (let the browser remove the span).
       */
      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        it('should keep the native behaviour (let the browser remove the span)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P9: <div>abc|</div><div>def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P10: abc|<div>def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('bare first line followed by a div line', function () {
        const html = 'abc<div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P11: <div><div>abc|</div><div>def</div></div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P12: <div>abc|</div><div><br></div><div>def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('empty div line between two text lines', function () {
        const html = '<div>abc</div><div><br></div><div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P14: <div>abc|</div>
      <div>def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P16: <p>abc|□</p>
       * Collapsed trailing space is absent — Delete merges with Next on the first press.
       */
      describe('trailing space after text', function () {
        const html = 'abc ';

        it('should merge with the next block when the trailing space is collapsed', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectBlocks(['Previous', 'abc Next']);
          expectCaretAtMergeGlue('abc ');
        });
      });

      /**
       * P17: <p>□abc|□</p>
       * Collapsed trailing space is absent — Delete merges with Next on the first press.
       */
      describe('leading and trailing spaces around text', function () {
        const html = ' abc ';

        it('should merge with the next block when the trailing space is collapsed', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectBlocks(['Previous', ' abc Next']);
          expectCaretAtMergeGlue(' abc ');
        });
      });

      /**
       * P18: <p>abc| <br>def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('space before a soft break between lines', function () {
        const html = 'abc <br>def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P19: <p>abc|<br> def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('space after a soft break between lines', function () {
        const html = 'abc<br> def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * P20: <p>abc| <br> def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('spaces around a soft break between lines', function () {
        const html = 'abc <br> def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * L2: <p>abc|<br><br></p>
       * Keep the native behaviour (remove a trailing soft break).
       */
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        it('should keep the native behaviour (remove a trailing soft break)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * L6: <p>abc|<br>def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * L7: <p>abc|<br><b>de</b>f</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * L8: <p>abc|<span contenteditable="false">X</span>def</p>
       * Keep the native behaviour (let the browser remove the span).
       */
      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        it('should keep the native behaviour (let the browser remove the span)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * <div>abc|<br></div><div>def<br></div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('div lines with trailing soft breaks (Firefox)', function () {
        const html = '<div>abc<br></div><div>def<br></div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * L11: <div><div>abc|</div><div>def</div></div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * L15: <div>abc|</div>
      <div>def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * L21: <p>abc| <br>def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('space before a soft break in a line-breaks tool', function () {
        const html = 'abc <br>def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });

      /**
       * L22: <p>abc|<br> def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('space after a soft break in a line-breaks tool', function () {
        const html = 'abc<br> def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });
      });
    });
  });

  describe('Delete at the end of the block', function () {
    describe('paragraph', function () {
      /**
       * <p>abc|<br></p>
       * Merge the next block into the current block.
       */
      describe('trailing soft break with no visible line after it', function () {
        const html = 'abc<br>';

        it('should merge the next block into the current block', function () {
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

      /**
       * P5: <p><br><br>|</p>
       * Merge the next block into the current block.
       */
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'Delete');
          expectBlocks(['Previous', 'Next']);
          expectCaretAtMergeGlue('', 'Next', 1);
        });
      });

      /**
       * P6: <p>abc<br>def|</p>
       * Merge the next block into the current block.
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectBlocks(['Previous', 'abc<br>defNext']);
          expectCaretAtMergeGlue('def');
        });
      });

      /**
       * P8: <p>abc<span contenteditable="false">X</span>def|</p>
       * Merge the next block into the current block.
       */
      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectBlocks(['Previous', 'abc<span contenteditable="false">X</span>defNext']);
          expectCaretAtMergeGlue('def');
        });
      });

      /**
       * P9: <div>abc</div><div>def|</div>
       * Merge the next block into the current block.
       */
      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectBlocks(['Previous', '<div>abc</div><div>defNext</div>']);
          expectCaretAtMergeGlue('def');
        });
      });

      /**
       * P10: abc<div>def|</div>
       * Merge the next block into the current block.
       */
      describe('bare first line followed by a div line', function () {
        const html = 'abc<div>def</div>';

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectBlocks(['Previous', 'abc<div>defNext</div>']);
          expectCaretAtMergeGlue('def');
        });
      });

      /**
       * P11: <div><div>abc</div><div>def|</div></div>
       * Merge the next block into the current block.
       */
      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inText('def', 'end'), 'Delete');
          expectBlocks(['Previous', '<div><div>abc</div><div>defNext</div></div>']);
          expectCaretAtMergeGlue('def');
        });
      });

      /**
       * first visual line of the next block
       */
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
            title: 'should remove a visually empty spaced soft-break next block entirely',
            first: 'xyz',
            second: ' <br> ',
            expectedFirst: 'xyz',
            expectedSecond: null,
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
            /**
             * Merged "ab" sits in a nested <b> text node, not in the same node as "xyz".
             */
            sameLine: false,
          },
        ];

        cases.forEach(({ title, first, second, expectedFirst, expectedSecond, before, after, sameLine }) => {
          it(`${title}`, function () {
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
                  const selection = requireSelection(win);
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

        /**
         * First-line merge must not call Tool.save() on a temporary wrapper.
         * ConversionConfig.import builds the fragment data instead.
         */
        describe('tool whose save() rejects a foreign element', function () {
          /**
           * Soft-break next block: pull the first line via conversion, leave the rest.
           */
          it('should merge the first soft-break line through conversion without calling save on a wrapper', function () {
            cy.createEditor({
              tools: {
                ownSave: ToolWithOwnElementSave,
              },
              data: {
                blocks: [
                  {
                    type: 'ownSave',
                    data: { text: 'xyz' },
                  },
                  {
                    type: 'ownSave',
                    data: { text: 'abc<br>def' },
                  },
                ],
              },
            });

            press(inText('xyz', 'end'), 'Delete', 0);

            cy.get('[data-cy=editorjs]')
              .find('.ce-block')
              .should('have.length', 2);
            cy.get('[data-cy=editorjs]')
              .find('[data-cy=own-element-save-tool]')
              .eq(0)
              .should(($el) => {
                expect(cleanHtml($el)).to.equal('xyzabc');
              });
            cy.get('[data-cy=editorjs]')
              .find('[data-cy=own-element-save-tool]')
              .eq(1)
              .should(($el) => {
                expect(cleanHtml($el)).to.equal('def');
              });
          });

          /**
           * Div-line next block: same conversion path; sanitize may strip the line div.
           */
          it('should merge the first div line through conversion without calling save on a wrapper', function () {
            cy.createEditor({
              tools: {
                ownSave: ToolWithOwnElementSave,
              },
              data: {
                blocks: [
                  {
                    type: 'ownSave',
                    data: { text: 'xyz' },
                  },
                  {
                    type: 'ownSave',
                    data: { text: '<div>abc</div><div>def</div>' },
                  },
                ],
              },
            });

            press(inText('xyz', 'end'), 'Delete', 0);

            cy.get('[data-cy=editorjs]')
              .find('.ce-block')
              .should('have.length', 2);
            cy.get('[data-cy=editorjs]')
              .find('[data-cy=own-element-save-tool]')
              .eq(0)
              .should(($el) => {
                expect(cleanHtml($el)).to.equal('xyzabc');
              });
            cy.get('[data-cy=editorjs]')
              .find('[data-cy=own-element-save-tool]')
              .eq(1)
              .should(($el) => {
                expect(cleanHtml($el)).to.equal('<div>def</div>');
              });
          });

          /**
           * Without import conversion, multi-line Delete falls back to a whole-block merge;
           * save() still runs only on the tool's own render() element.
           */
          it('should fall back to a whole-block merge when the tool has no import conversion', function () {
            cy.createEditor({
              tools: {
                ownSaveNoConv: ToolWithOwnElementSaveNoConversion,
              },
              data: {
                blocks: [
                  {
                    type: 'ownSaveNoConv',
                    data: { text: 'xyz' },
                  },
                  {
                    type: 'ownSaveNoConv',
                    data: { text: 'abc<br>def' },
                  },
                ],
              },
            });

            press(inText('xyz', 'end'), 'Delete', 0);

            cy.get('[data-cy=editorjs]')
              .find('.ce-block')
              .should('have.length', 1);
            cy.get('[data-cy=editorjs]')
              .find('[data-cy=own-element-save-tool]')
              .should(($el) => {
                expect(cleanHtml($el)).to.equal('xyzabc<br>def');
              });
          });
        });
      });

      /**
       * single-line next block
       * Fully merge a single-line next block.
       */
      describe('single-line next block', function () {
        it('should fully merge a single-line next block', function () {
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

      /**
       * P15: <p> abc|</p>
       * Merge the next block into the current block.
       */
      describe('leading space before text', function () {
        const html = ' abc';

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inText(' abc', 'end'), 'Delete');
          expectBlocks(['Previous', ' abcNext']);
          expectCaretAtMergeGlue(' abc');
        });
      });

      /**
       * P16: <p>abc </p>
       * Merge the next block into the current block.
       */
      describe('trailing space after text', function () {
        const html = 'abc ';

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inFirstChild(4), 'Delete');
          expectBlocks(['Previous', 'abc Next']);
          expectCaretAtMergeGlue('abc ');
        });
      });

      /**
       * P17: <p> abc </p>
       * Merge the next block into the current block.
       */
      describe('leading and trailing spaces around text', function () {
        const html = ' abc ';

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inFirstChild(5), 'Delete');
          expectBlocks(['Previous', ' abc Next']);
          expectCaretAtMergeGlue(' abc ');
        });
      });

      /**
       * P21: <p>   </p>
       * Visually empty spaces-only block: Delete removes it entirely.
       */
      describe('space-only content', function () {
        const html = '   ';

        it('should remove the visually empty spaces-only block', function () {
          createEditor('paragraph', html);
          press(inFirstChild(3), 'Delete');
          expectBlocks(['Previous', 'Next']);
          cy.window()
            .then((win) => {
              const selection = requireSelection(win);

              expect(selection.anchorNode?.textContent).to.equal('Next');
              expect(selection.anchorOffset).to.equal(0);
            });
        });
      });

      /**
       * P22: <p>□<br>□</p>
       * Visually empty single-line block: Delete at its end removes it entirely.
       */
      describe('spaces with only a soft break between them', function () {
        const html = ' <br> ';

        it('should remove the visually empty spaced soft-break block', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => {
            const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
            const secondText = textNodes[1];

            return [secondText, 1];
          };

          press(point, 'Delete');
          expectBlocks(['Previous', 'Next']);
          cy.window()
            .then((win) => {
              const selection = requireSelection(win);

              expect(selection.anchorNode?.textContent).to.equal('Next');
              expect(selection.anchorOffset).to.equal(0);
            });
        });
      });

      /**
       * P22: <p>Previous|</p><p>□<br>□</p>
       * Delete at the end of Previous removes the visually empty next block entirely.
       */
      describe('previous block facing spaced soft-break empty lines', function () {
        const html = ' <br> ';

        it('should remove the visually empty next block', function () {
          createEditor('paragraph', html);
          press(inText('Previous', 'end'), 'Delete', 0);
          expectBlocks(['Previous', 'Next']);
          cy.window()
            .then((win) => {
              const selection = requireSelection(win);

              expect(selection.anchorNode?.textContent).to.equal('Previous');
              expect(selection.anchorOffset).to.equal('Previous'.length);
            });
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * L1: <p>abc|<br></p>
       * Move the caret to the next block.
       */
      describe('trailing soft break with no visible line after it', function () {
        const html = 'abc<br>';

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      /**
       * L6: <p>abc<br>def|</p>
       * Move the caret to the next block.
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      /**
       * <div>abc<br></div><div>def|<br></div>
       * Move the caret to the next block.
       */
      describe('div lines with trailing soft breaks (Firefox)', function () {
        const html = '<div>abc<br></div><div>def<br></div>';

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      /**
       * div first line with bare text last line (Firefox)
       * Move the caret to the next block.
       */
      describe('div first line with bare text last line (Firefox)', function () {
        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', '<div>abc</div>def');
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      /**
       * L11: <div><div>abc</div><div>def|</div></div>
       * Move the caret to the next block.
       */
      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      /**
       * L19: <p> abc|</p>
       * Move the caret to the next block.
       */
      describe('leading space before text in a line-breaks tool', function () {
        const html = ' abc';

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });

      /**
       * L20: <p>abc </p>
       * Move the caret to the next block.
       */
      describe('trailing space after text in a line-breaks tool', function () {
        const html = 'abc ';

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', html);
          press(inFirstChild(4), 'Delete');
          expectCaretInBlock(2);
        });
      });

      /**
       * L23: <p>   </p>
       * Visually empty spaces-only block: Delete removes it and lands on Next.
       */
      describe('space-only content in a line-breaks tool', function () {
        const html = '   ';

        it('should remove the visually empty block and land on Next', function () {
          createEditor('lineBreaksTool', html);
          press(inFirstChild(3), 'Delete');
          expectBlocks(['Previous', 'Next']);
          cy.window()
            .then((win) => {
              const selection = requireSelection(win);

              expect(selection.anchorNode?.textContent).to.equal('Next');
              expect(selection.anchorOffset).to.equal(0);
            });
        });
      });

      /**
       * L24: <p>abc  def|</p>
       * Move the caret to the next block.
       */
      describe('multiple spaces between words in a line-breaks tool', function () {
        const html = 'abc  def';

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 'end'), 'Delete');
          expectCaretInBlock(2);
        });
      });
    });

    describe('multi-input block', function () {
      /**
       * next multi-input block whose first input has several empty lines
       * Not remove a next block whose first input has several empty lines.
       */
      describe('next multi-input block whose first input has several empty lines', function () {
        it('should not remove a next block whose first input has several empty lines', function () {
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

      /**
       * non-mergeable multi-input next block with conversionConfig
       * Merge a non-mergeable next block through conversionConfig.
       */
      describe('non-mergeable multi-input next block with conversionConfig', function () {
        it('should merge a non-mergeable next block through conversionConfig', function () {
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
      /**
       * P5: <p>|<br><br></p>
       * Keep the native behaviour (join the two empty lines).
       */
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        it('should keep the native behaviour (join the two empty lines)', function () {
          createEditor('paragraph', html);
          press(inElement('', 0), 'Delete');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * L5: <p>|<br><br></p>
       * Keep the native behaviour (join the two empty lines).
       */
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        it('should keep the native behaviour (join the two empty lines)', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), 'Delete');
          expectNative();
        });
      });
    });

    describe('last empty line', function () {
      /**
       * P13: <div><br></div><div>abc|</div><div><br></div>
       * Keep the native behaviour (join with the trailing empty line).
       */
      describe('empty div lines at the start and end around a text line', function () {
        const html = '<div><br></div><div>abc</div><div><br></div>';

        it('should keep the native behaviour (join with the trailing empty line)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'Delete');
          expectNative();
        });

        it('should merge the next block into the current block', function () {
          createEditor('paragraph', html);
          press(inElement('div:nth-child(3)', 0), 'Delete');
          expectBlocks(['Previous', '<div><br></div><div>abc</div><div>Next</div>']);
          expectCaretAtMergeGlue('', 'Next', 1);
        });

        it('should merge the next block into the last empty line', function () {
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

        it('should merge the next block when the last empty line was clicked first', function () {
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

      /**
       * trailing empty line facing a next block that starts with an empty line
       * Pull only the leading empty line from the next block.
       */
      describe('trailing empty line facing a next block that starts with an empty line', function () {
        it('should pull only the leading empty line from the next block', function () {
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
  });

  describe('Backspace at the start of the block', function () {
    describe('paragraph', function () {
      /**
       * <p><br>abc</p>
       * Merge with the previous block.
       */
      describe('leading soft break with a visible empty first line', function () {
        const html = '<br>abc';

        it('should merge with the previous block', function () {
          createEditor('paragraph', html);
          press(inElement('', 0), 'Backspace');
          expectBlocks(['Previous<br>abc', 'Next']);
          expectCaretAfter('Previous', 0);
        });
      });

      /**
       * P5: <p>|<br><br></p>
       * Remove the block.
       */
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        it('should remove the block', function () {
          createEditor('paragraph', html);
          press(inElement('', 0), 'Backspace');
          expectBlocks(['Previous', 'Next']);
          expectCaretAfter('Previous', 0);
        });
      });

      /**
       * P6: <p>|abc<br>def</p>
       * Merge with the previous block.
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should merge with the previous block', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectBlocks(['Previousabc<br>def', 'Next']);
          expectCaretAtMergeGlue('Previous', 'abc', 0);
        });
      });

      /**
       * P8: <p>|abc<span contenteditable="false">X</span>def</p>
       * Merge with the previous block.
       */
      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        it('should merge with the previous block', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectBlocks(['PreviousabcXdef', 'Next']);
          expectCaretAtMergeGlue('Previous', 'abcXdef', 0);
        });
      });

      /**
       * P9: <div>|abc</div><div>def</div>
       * Merge with the previous block.
       */
      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        it('should merge with the previous block', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectBlocks(['Previousabc<br>def', 'Next']);
          expectCaretAtMergeGlue('Previous', 'abc', 0);
        });
      });

      /**
       * P11: <div><div>|abc</div><div>def</div></div>
       * Merge with the previous block.
       */
      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        it('should merge with the previous block', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectBlocks(['Previousabc<br>def', 'Next']);
          expectCaretAtMergeGlue('Previous', 'abc', 0);
        });
      });

      /**
       * P12: <div>abc</div><div><br></div><div>def</div>
       * Keep the native behaviour (remove the empty middle line).
       */
      describe('empty div line between two text lines', function () {
        const html = '<div>abc</div><div><br></div><div>def</div>';

        it('should keep the native behaviour (remove the empty middle line)', function () {
          createEditor('paragraph', html);
          press(inElement('div:nth-child(2)', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P13: <div><br></div><div>abc</div><div><br></div>
       * Merge with the previous block.
       */
      describe('empty div lines at the start and end around a text line', function () {
        const html = '<div><br></div><div>abc</div><div><br></div>';

        it('should merge with the previous block', function () {
          createEditor('paragraph', html);
          press(inElement('div:nth-child(1)', 0), 'Backspace');
          expectBlocks(['Previous<br>abc<br><br>', 'Next']);
          expectCaretAfter('Previous', 0);
        });
      });

      /**
       * P15: <p>| abc</p>
       * Merge with the previous block.
       */
      describe('leading space before text', function () {
        const html = ' abc';

        it('should merge with the previous block', function () {
          createEditor('paragraph', html);
          press(inText(' abc', 0), 'Backspace');
          expectBlocks(['Previousabc', 'Next']);
          expectCaretAtMergeGlue('Previous', 'abc', 0);
        });
      });

      /**
       * P16: <p>|abc </p>
       * Merge with the previous block.
       */
      describe('trailing space after text', function () {
        const html = 'abc ';

        it('should merge with the previous block', function () {
          createEditor('paragraph', html);
          press(inText('abc ', 0), 'Backspace');
          expectBlocks(['Previousabc', 'Next']);
          expectCaretAtMergeGlue('Previous', 'abc', 0);
        });
      });

      /**
       * P17: <p> abc </p>
       * Merge with the previous block.
       */
      describe('leading and trailing spaces around text', function () {
        const html = ' abc ';

        it('should merge with the previous block', function () {
          createEditor('paragraph', html);
          press(inFirstChild(0), 'Backspace');
          expectBlocks(['Previousabc', 'Next']);
          expectCaretAtMergeGlue('Previous', 'abc', 0);
        });
      });

      /**
       * P21: <p>   </p>
       * Visually empty spaces-only block: Backspace removes it entirely.
       */
      describe('space-only content', function () {
        const html = '   ';

        it('should remove the visually empty spaces-only block', function () {
          createEditor('paragraph', html);
          press(inFirstChild(0), 'Backspace');
          expectBlocks(['Previous', 'Next']);
          expectCaretAfter('Previous', 0);
        });
      });

      /**
       * P22: <p> <br> </p>
       * Visually empty single-line block: Backspace removes it entirely.
       */
      describe('spaces with only a soft break between them', function () {
        const html = ' <br> ';

        it('should remove the visually empty spaced soft-break block', function () {
          createEditor('paragraph', html);
          press(inFirstChild(0), 'Backspace');
          expectBlocks(['Previous', 'Next']);
          expectCaretAfter('Previous', 0);
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * L6: <p>|abc<br>def</p>
       * Move the caret to the previous block.
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should move the caret to the previous block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), 'Backspace');
          expectCaretInBlock(0);
        });
      });

      /**
       * empty line between two text lines
       * Keep the native behaviour (remove the empty middle line).
       */
      describe('empty line between two text lines', function () {
        it('should keep the native behaviour (remove the empty middle line)', function () {
          createEditor('lineBreaksTool', '<div>abc</div><div><br></div><div>def</div>');
          press(inElement('div:nth-child(2)', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * div line followed by a soft-break empty line (Firefox)
       * Keep the native behaviour (remove the empty last line).
       */
      describe('div line followed by a soft-break empty line (Firefox)', function () {
        it('should keep the native behaviour (remove the empty last line)', function () {
          createEditor('lineBreaksTool', '<div>abc</div><br>');
          press(inElement('', 1), 'Backspace');
          expectNative();
        });
      });

      /**
       * L11: <div><div>|abc</div><div>def</div></div>
       * Move the caret to the previous block.
       */
      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        it('should move the caret to the previous block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), 'Backspace');
          expectCaretInBlock(0);
        });
      });

      /**
       * L19: <p> abc</p>
       * Move the caret to the previous block.
       */
      describe('leading space before text in a line-breaks tool', function () {
        const html = ' abc';

        it('should move the caret to the previous block', function () {
          createEditor('lineBreaksTool', html);
          press(inFirstChild(0), 'Backspace');
          expectCaretInBlock(0);
        });
      });

      /**
       * L20: <p>|abc </p>
       * Move the caret to the previous block.
       */
      describe('trailing space after text in a line-breaks tool', function () {
        const html = 'abc ';

        it('should move the caret to the previous block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), 'Backspace');
          expectCaretInBlock(0);
        });
      });

      /**
       * L23: <p>   </p>
       * Visually empty spaces-only block: Backspace removes it and lands on Previous.
       */
      describe('space-only content in a line-breaks tool', function () {
        const html = '   ';

        it('should remove the visually empty block and land on Previous', function () {
          createEditor('lineBreaksTool', html);
          press(inFirstChild(0), 'Backspace');
          expectBlocks(['Previous', 'Next']);
          expectCaretAfter('Previous', 0);
        });
      });

      /**
       * L24: <p>|abc  def</p>
       * Move the caret to the previous block.
       */
      describe('multiple spaces between words in a line-breaks tool', function () {
        const html = 'abc  def';

        it('should move the caret to the previous block', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 0), 'Backspace');
          expectCaretInBlock(0);
        });
      });
    });
  });

  describe('Backspace at the start of the line', function () {
    describe('paragraph', function () {
      /**
       * <p><br>|abc</p>
       * Keep the native behaviour (remove the leading soft break).
       */
      describe('leading soft break with a visible empty first line', function () {
        const html = '<br>abc';

        it('should keep the native behaviour (remove the leading soft break)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P6: <p>abc<br>|def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P7: <p>abc<br><b>|de</b>f</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('de', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P8: <p>abc<span contenteditable="false">X</span>|def</p>
       * Keep the native behaviour (let the browser remove the span).
       */
      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        it('should keep the native behaviour (let the browser remove the span)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P9: <div>abc</div><div>|def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P10: abc<div>|def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('bare first line followed by a div line', function () {
        const html = 'abc<div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P12: <div>abc</div><div><br></div><div>|def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('empty div line between two text lines', function () {
        const html = '<div>abc</div><div><br></div><div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P13: <div><br></div><div>|abc</div><div><br></div>
       * Keep the native behaviour (join with the leading empty line).
       */
      describe('empty div lines at the start and end around a text line', function () {
        const html = '<div><br></div><div>abc</div><div><br></div>';

        it('should keep the native behaviour (join with the leading empty line)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P14: <div>abc</div>
      <div>|def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P15: <p>□|abc</p>
       * Collapsed leading space is absent — Backspace merges with Previous on the first press.
       */
      describe('leading space before text', function () {
        const html = ' abc';

        it('should merge with the previous block when the leading space is collapsed', function () {
          createEditor('paragraph', html);
          press(inText('abc', 0), 'Backspace');
          expectBlocks(['Previousabc', 'Next']);
          expectCaretAtMergeGlue('Previous', 'abc', 0);
        });
      });

      /**
       * P17: <p>□|abc□</p>
       * Collapsed leading space is absent — Backspace merges with Previous on the first press.
       */
      describe('leading and trailing spaces around text', function () {
        const html = ' abc ';

        it('should merge with the previous block when the leading space is collapsed', function () {
          createEditor('paragraph', html);
          press(inFirstChild(1), 'Backspace');
          expectBlocks(['Previousabc', 'Next']);
          expectCaretAtMergeGlue('Previous', 'abc', 0);
        });
      });

      /**
       * P18: <p>abc <br>|def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('space before a soft break between lines', function () {
        const html = 'abc <br>def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P19: <p>abc<br> |def</p>
       * Keep the native behaviour (remove the leading space or join lines).
       */
      describe('space after a soft break between lines', function () {
        const html = 'abc<br> def';

        it('should keep the native behaviour (remove the leading space or join lines)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P20: <p>abc <br> |def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('spaces around a soft break between lines', function () {
        const html = 'abc <br> def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * P21: <p>□|□□</p>
       * Space-only line is collapsed — Backspace removes the empty block on the first press.
       */
      describe('space-only content', function () {
        const html = '   ';

        it('should remove the empty block when spaces are collapsed', function () {
          createEditor('paragraph', html);
          press(inFirstChild(1), 'Backspace');
          expectBlocks(['Previous', 'Next']);
          expectCaretAfter('Previous', 0);
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * L6: <p>abc<br>|def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * L7: <p>abc<br><b>|de</b>f</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('de', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * L8: <p>abc<span contenteditable="false">X</span>|def</p>
       * Keep the native behaviour (let the browser remove the span).
       */
      describe('non-editable span between text segments', function () {
        const html = 'abc<span contenteditable="false">X</span>def';

        it('should keep the native behaviour (let the browser remove the span)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * empty first line followed by a text line
       * Keep the native behaviour (join with the empty line).
       */
      describe('empty first line followed by a text line', function () {
        it('should keep the native behaviour (join with the empty line)', function () {
          createEditor('lineBreaksTool', '<div><br></div><div>abc</div>');
          press(inText('abc', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * L15: <div>abc</div>
      <div>|def</div>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * L21: <p>abc <br>|def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('space before a soft break in a line-breaks tool', function () {
        const html = 'abc <br>def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * L22: <p>abc<br> |def</p>
       * Keep the native behaviour (join lines inside the block).
       */
      describe('space after a soft break in a line-breaks tool', function () {
        const html = 'abc<br> def';

        it('should keep the native behaviour (join lines inside the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * L24: <p>abc  def</p>
       * Keep the native behaviour (remove a space).
       */
      describe('multiple spaces between words in a line-breaks tool', function () {
        const html = 'abc  def';

        it('should keep the native behaviour (remove a space)', function () {
          createEditor('lineBreaksTool', html);
          press(inFirstChild(4), 'Backspace');
          expectNative();
        });
      });
    });
  });

  describe('Backspace on an empty line', function () {
    describe('paragraph', function () {
      /**
       * P5: <p><br><br>|</p>
       * Backspace joins the two empty lines inside the block.
       */
      describe('two empty lines only, caret on the second empty line', function () {
        const html = '<br><br>';

        it('should keep the native behaviour (join the two empty lines)', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'Backspace');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * <div><br></div><div>|<br></div>
       * Backspace joins the empty lines inside the block.
       */
      describe('empty div lines, caret on the last empty line', function () {
        it('should keep the native behaviour (join the empty lines)', function () {
          createEditor('lineBreaksTool', '<div><br></div><div><br></div>');
          press(inElement('div:last-child', 0), 'Backspace');
          expectNative();
        });
      });

      /**
       * L5: <p><br><br>|</p>
       * Backspace joins the two empty lines inside the block.
       */
      describe('two empty lines only, caret on the second empty line', function () {
        const html = '<br><br>';

        it('should keep the native behaviour (join the two empty lines)', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 2), 'Backspace');
          expectNative();
        });
      });
    });
  });

  describe('Backspace at the start of the next block', function () {
    describe('paragraph', function () {
      /**
       * P1: <p>abc<br></p><p>|Next</p>
       * Merge the next block into the current block and place the caret at the join.
       */
      describe('trailing soft break with no visible line after it', function () {
        const html = 'abc<br>';

        it('should merge the next block into the current block and place the caret at the join', function () {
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

        it('should merge the next block text into the current block', function () {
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

      /**
       * <p>abc<br><br></p><p>|Next</p>
       * Fill the trailing empty line of the current block.
       */
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        it('should fill the trailing empty line of the current block', function () {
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

      /**
       * P22: <p>□<br>□</p><p>|Next</p>
       * Visually empty single-line previous block: Backspace removes it entirely.
       */
      describe('spaces with br only (empty last line after soft break)', function () {
        const html = ' <br> ';

        it('should remove the visually empty spaced soft-break block', function () {
          createEditor('paragraph', html);
          press(inText('Next', 0), 'Backspace', 2);
          expectBlocks(['Previous', 'Next']);
          cy.window()
            .then((win) => {
              const selection = requireSelection(win);

              expect(selection.anchorNode?.textContent).to.equal('Next');
              expect(selection.anchorOffset).to.equal(0);
            });
        });
      });

      /**
       * P5: <p><br><br></p><p>|Next</p>
       * Leave one empty line after the merge.
       */
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        it('should leave one empty line after the merge', function () {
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

      /**
       * P9: <div>abc</div><div>def</div>  |Next
       * Merge into the last visual line of the current block.
       */
      describe('flat div visual lines', function () {
        const html = '<div>abc</div><div>def</div>';

        it('should merge into the last visual line of the current block', function () {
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

      /**
       * P10: abc<div>def</div>  |Next
       * Merge into the last visual line of the current block.
       */
      describe('bare first line followed by a div line', function () {
        const html = 'abc<div>def</div>';

        it('should merge into the last visual line of the current block', function () {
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

      /**
       * P11: <div><div>abc</div><div>def</div></div>  |Next
       * Merge into the deepest last visual line of the current block.
       */
      describe('nested wrapper with inner div lines', function () {
        const html = '<div><div>abc</div><div>def</div></div>';

        it('should merge into the deepest last visual line of the current block', function () {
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

      /**
       * P12: <div>abc</div><div><br></div><div>def</div>  |Next
       * Merge into the last visual line of the current block.
       */
      describe('empty div line between two text lines', function () {
        const html = '<div>abc</div><div><br></div><div>def</div>';

        it('should merge into the last visual line of the current block', function () {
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

      /**
       * P13: <div><br></div><div>abc</div><div><br></div>  |Next
       * Merge into the last empty line of the current block.
       */
      describe('empty div lines at the start and end around a text line', function () {
        const html = '<div><br></div><div>abc</div><div><br></div>';

        it('should merge into the last empty line of the current block', function () {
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

      /**
       * P14: <div>abc</div>
      <div>def</div>
       * Merge into the last visual line of the current block.
       */
      describe('whitespace text node between div lines', function () {
        const html = '<div>abc</div>\n<div>def</div>';

        it('should merge into the last visual line of the current block', function () {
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

      /**
       * trailing empty line fixtures
       */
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
          it(`${title}`, function () {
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

      /**
       * next block with div visual lines
       * Merge the whole next block into the current block.
       */
      describe('next block with div visual lines', function () {
        it('should merge the whole next block into the current block', function () {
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
      it('should only move the caret when the previous block is not mergeable', function () {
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
            const selection = requireSelection(win);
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
      it('should move the caret to the end of the last line of the previous input', function () {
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
            const selection = requireSelection(win);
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
      /**
       * L3: <p><br>abc</p>
       * Keep the native behaviour (move onto the empty first line).
       */
      describe('leading soft break with a visible empty first line', function () {
        const html = '<br>abc';

        (['Backspace', 'ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
          it('should keep the native behaviour (move onto the empty first line)', function () {
            createEditor('lineBreaksTool', html);
            press(inText('abc', 0), key);
            expectNative();
          });
        });

        (['Backspace', 'ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
          it('should move the caret to the previous block', function () {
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
      /**
       * P6: <p>abc|<br>def</p>
       * Keep the native behaviour (move down within the block).
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should keep the native behaviour (move down within the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      /**
       * P7: <p>abc|<br><b>de</b>f</p>
       * Keep the native behaviour (move down within the block).
       */
      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        it('should keep the native behaviour (move down within the block)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      /**
       * P18: <p>abc <br>def</p>
       * Keep the native behaviour (move down within the block).
       */
      describe('space before a soft break between lines', function () {
        const html = 'abc <br>def';

        it('should keep the native behaviour (move down within the block)', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => {
            const textNode = Array.from(el.childNodes).find((n) => n.textContent === 'abc ');

            return [requireNode(textNode, 'text node "abc "'), 4];
          };

          press(point, 'ArrowDown');
          expectNative();
        });
      });

      /**
       * P22: <p>□|<br>□</p>
       * Collapsed spaces make both sides empty after the trailing soft-break rule, so the
       * caret is at the end of the input — ArrowDown leaves to Next on the first press.
       */
      describe('spaces with only a soft break between them', function () {
        const html = ' <br> ';

        it('should move to the next block when collapsed spaces surround the soft break', function () {
          createEditor('paragraph', html);
          press(inFirstChild(1), 'ArrowDown');
          expectCaretInBlock(2);
          expectBlocks([
            'Previous',
            ' <br> ',
            'Next',
          ]);
          cy.window()
            .then((win) => {
              const selection = requireSelection(win);

              expect(selection.anchorNode?.textContent).to.equal('Next');
              expect(selection.anchorOffset).to.equal(0);
            });
        });
      });

      describe('last visual line', function () {
        /**
         * <p><br>abc|</p>
         * Move the caret to the next block.
         */
        describe('leading soft break with a visible empty first line', function () {
          const html = '<br>abc';

          it('should move the caret to the next block', function () {
            createEditor('paragraph', html);
            press(inText('abc', 'end'), 'ArrowDown');
            expectCaretInBlock(2);
          });
        });

        /**
         * P5: <p><br>|<br></p>
         * Move the caret to the next block.
         */
        describe('two soft breaks only (two visible empty lines)', function () {
          const html = '<br><br>';

          it('should move the caret to the next block', function () {
            createEditor('paragraph', html);
            press(inElement('', 1), 'ArrowDown');
            expectCaretInBlock(2);
          });

          it('should move the caret to the next block', function () {
            createEditor('paragraph', html);
            press(inElement('', 2), 'ArrowDown');
            expectCaretInBlock(2);
          });
        });

        /**
         * P21: <p>   </p>
         * Move the caret to the next block.
         */
        describe('space-only content', function () {
          const html = '   ';

          it('should move the caret to the next block', function () {
            createEditor('paragraph', html);
            press(inFirstChild(3), 'ArrowDown');
            expectCaretInBlock(2);
          });
        });
      });

      describe('ArrowDown or ArrowRight', function () {
        /**
         * <p>abc<br></p>
         * Move the caret to the next block.
         */
        describe('trailing soft break with no visible line after it', function () {
          const html = 'abc<br>';

          (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
            it('should move the caret to the next block', function () {
              createEditor('paragraph', html);
              press(inText('abc', 'end'), key);
              expectCaretInBlock(2);
            });
          });
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * L6: <p>abc|<br>def</p>
       * Keep the native behaviour (move down within the block).
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should keep the native behaviour (move down within the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      /**
       * L7: <p>abc|<br><b>de</b>f</p>
       * Keep the native behaviour (move down within the block).
       */
      describe('soft break before a formatted second line', function () {
        const html = 'abc<br><b>de</b>f';

        it('should keep the native behaviour (move down within the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      /**
       * <div>abc|<br></div><div>def<br></div>
       * Keep the native behaviour (move down within the block).
       */
      describe('div lines with trailing soft breaks (Firefox)', function () {
        const html = '<div>abc<br></div><div>def<br></div>';

        it('should keep the native behaviour (move down within the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      /**
       * div first line with bare text last line (Firefox)
       * Keep the native behaviour (move down within the block).
       */
      describe('div first line with bare text last line (Firefox)', function () {
        it('should keep the native behaviour (move down within the block)', function () {
          createEditor('lineBreaksTool', '<div>abc</div>def');
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      /**
       * abc|<div>def</div>
       * Keep the native behaviour (move down within the block).
       */
      describe('bare first line followed by a div line (Chrome)', function () {
        const html = 'abc<div>def</div>';

        it('should keep the native behaviour (move down within the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      describe('last visual line', function () {
        /**
         * <div>abc<br></div><div>def|<br></div>
         * Move the caret to the next block.
         */
        describe('div lines with trailing soft breaks (Firefox)', function () {
          const html = '<div>abc<br></div><div>def<br></div>';

          it('should move the caret to the next block', function () {
            createEditor('lineBreaksTool', html);
            press(inText('def', 'end'), 'ArrowDown');
            expectCaretInBlock(2);
          });
        });

        /**
         * div first line with bare text last line (Firefox)
         * Move the caret to the next block.
         */
        describe('div first line with bare text last line (Firefox)', function () {
          it('should move the caret to the next block', function () {
            createEditor('lineBreaksTool', '<div>abc</div>def');
            press(inText('def', 'end'), 'ArrowDown');
            expectCaretInBlock(2);
          });
        });

        /**
         * abc<div>def|</div>
         * Move the caret to the next block.
         */
        describe('bare first line followed by a div line (Chrome)', function () {
          const html = 'abc<div>def</div>';

          it('should move the caret to the next block', function () {
            createEditor('lineBreaksTool', html);
            press(inText('def', 'end'), 'ArrowDown');
            expectCaretInBlock(2);
          });
        });

        /**
         * L5: <p><br>|<br></p>
         * Move the caret to the next block.
         */
        describe('two soft breaks only (two visible empty lines)', function () {
          const html = '<br><br>';

          it('should move the caret to the next block', function () {
            createEditor('lineBreaksTool', html);
            press(inElement('', 1), 'ArrowDown');
            expectCaretInBlock(2);
          });
        });
      });

      describe('ArrowDown or ArrowRight on a non-last line', function () {
        /**
         * <div>abc</div><div>def</div>
         * Keep the native behaviour (move within the block).
         */
        describe('div visual lines without soft breaks', function () {
          const html = '<div>abc</div><div>def</div>';

          (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
            it('should keep the native behaviour (move within the block)', function () {
              createEditor('lineBreaksTool', html);
              press(inText('abc', 'end'), key);
              expectNative();
            });
          });
        });
      });

      describe('ArrowDown or ArrowRight on the last line', function () {
        /**
         * <div>abc</div><div>def</div>
         * Move the caret to the next block.
         */
        describe('div visual lines without soft breaks', function () {
          const html = '<div>abc</div><div>def</div>';

          (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
            it('should move the caret to the next block', function () {
              createEditor('lineBreaksTool', html);
              press(inText('def', 'end'), key);
              expectCaretInBlock(2);
            });
          });
        });
      });

      describe('ArrowDown or ArrowRight', function () {
        /**
         * L1: <p>abc<br></p>
         * Move the caret to the next block.
         */
        describe('trailing soft break with no visible line after it', function () {
          const html = 'abc<br>';

          (['ArrowDown', 'ArrowRight'] as const).forEach((key) => {
            it('should move the caret to the next block', function () {
              createEditor('lineBreaksTool', html);
              press(inText('abc', 'end'), key);
              expectCaretInBlock(2);
            });
          });
        });
      });
    });
  });

  describe('ArrowDown on an empty line', function () {
    describe('paragraph', function () {
      /**
       * <p>abc|<br><br></p>
       * Keep the native behaviour (move down onto the empty last line).
       */
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        it('should keep the native behaviour (move down onto the empty last line)', function () {
          createEditor('paragraph', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });

        it('should move the caret to the next block', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      /**
       * soft-break placeholder of an empty block
       * Move the caret to the next block.
       */
      describe('soft-break placeholder of an empty block', function () {
        it('should move the caret to the next block', function () {
          createEditor('paragraph', '<br>');
          press(inElement('', 0), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      /**
       * P5: <p>|<br><br></p>
       * Keep the native behaviour (move down within the empty lines).
       */
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        it('should keep the native behaviour (move down within the empty lines)', function () {
          createEditor('paragraph', html);
          press(inElement('', 0), 'ArrowDown');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * L2: <p>abc|<br><br></p>
       * Keep the native behaviour (move down onto the empty last line).
       */
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        it('should keep the native behaviour (move down onto the empty last line)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 2), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      /**
       * L4: <p><br></p>
       * Move the caret to the next block.
       */
      describe('soft-break placeholder of an empty block', function () {
        const html = '<br>';

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      /**
       * text line followed by an empty last line
       * Keep the native behaviour (move onto the empty line).
       */
      describe('text line followed by an empty last line', function () {
        it('should keep the native behaviour (move onto the empty line)', function () {
          createEditor('lineBreaksTool', '<div>abc</div><div><br></div>');
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });

        it('should move the caret to the next block', function () {
          createEditor('lineBreaksTool', '<div>abc</div><div><br></div>');
          press(inElement('div:last-child', 0), 'ArrowDown');
          expectCaretInBlock(2);
        });
      });

      /**
       * div line followed by a soft-break empty line (Firefox)
       * Keep the native behaviour (move onto the empty line rendered by the soft break).
       */
      describe('div line followed by a soft-break empty line (Firefox)', function () {
        it('should keep the native behaviour (move onto the empty line rendered by the soft break)', function () {
          createEditor('lineBreaksTool', '<div>abc</div><br>');
          press(inText('abc', 'end'), 'ArrowDown');
          expectNative();
        });
      });

      /**
       * L5: <p>|<br><br></p>
       * Keep the native behaviour (move down within the empty lines).
       */
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        it('should keep the native behaviour (move down within the empty lines)', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), 'ArrowDown');
          expectNative();
        });
      });
    });
  });

  describe('ArrowUp at the start of the line', function () {
    describe('paragraph', function () {
      /**
       * P6: <p>abc<br>|def</p>
       * Keep the native behaviour (move up within the block).
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should keep the native behaviour (move up within the block)', function () {
          createEditor('paragraph', html);
          press(inText('def', 0), 'ArrowUp');
          expectNative();
        });
      });

      /**
       * P19: <p>abc<br> def</p>
       * Keep the native behaviour (move up within the block).
       */
      describe('space after a soft break between lines', function () {
        const html = 'abc<br> def';

        it('should keep the native behaviour (move up within the block)', function () {
          createEditor('paragraph', html);
          const point = (el: HTMLElement): [Node, number] => {
            const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
            const secondText = textNodes.find((n) => n.textContent === ' def');

            return [requireNode(secondText, 'text node " def"'), 0];
          };

          press(point, 'ArrowUp');
          expectNative();
        });
      });

      /**
       * P22: <p> <br> </p>
       * Keep the native behaviour (move up within the block).
       */
      describe('spaces with only a soft break between them', function () {
        const html = ' <br> ';

        it('should keep the native behaviour (move up within the block)', function () {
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

      describe('first visual line', function () {
        /**
         * P5: <p>|<br><br></p>
         * Move the caret to the previous block.
         */
        describe('two soft breaks only (two visible empty lines)', function () {
          const html = '<br><br>';

          it('should move the caret to the previous block', function () {
            createEditor('paragraph', html);
            press(inElement('', 0), 'ArrowUp');
            expectCaretInBlock(0);
          });
        });

        /**
         * P15: <p>| abc</p>
         * Move the caret to the previous block.
         */
        describe('leading space before text', function () {
          const html = ' abc';

          it('should move the caret to the previous block', function () {
            createEditor('paragraph', html);
            press(inText(' abc', 0), 'ArrowUp');
            expectCaretInBlock(0);
          });
        });

        /**
         * P21: <p>   </p>
         * Move the caret to the previous block.
         */
        describe('space-only content', function () {
          const html = '   ';

          it('should move the caret to the previous block', function () {
            createEditor('paragraph', html);
            press(inFirstChild(0), 'ArrowUp');
            expectCaretInBlock(0);
          });
        });
      });

      describe('ArrowUp or ArrowLeft on the first line', function () {
        /**
         * <p><br>abc</p>
         * Keep the native behaviour (move onto the empty first line).
         */
        describe('leading soft break with a visible empty first line', function () {
          const html = '<br>abc';

          (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
            it('should keep the native behaviour (move onto the empty first line)', function () {
              createEditor('paragraph', html);
              press(inText('abc', 0), key);
              expectNative();
            });
          });

          (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
            it('should move the caret to the previous block', function () {
              createEditor('paragraph', html);
              press(inElement('', 0), key);
              expectCaretInBlock(0);
            });
          });
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * L6: <p>abc<br>|def</p>
       * Keep the native behaviour (move up within the block).
       */
      describe('soft break between two text lines', function () {
        const html = 'abc<br>def';

        it('should keep the native behaviour (move up within the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'ArrowUp');
          expectNative();
        });
      });

      /**
       * abc<div>|def</div>
       * Keep the native behaviour (move up within the block).
       */
      describe('bare first line followed by a div line (Chrome)', function () {
        const html = 'abc<div>def</div>';

        it('should keep the native behaviour (move up within the block)', function () {
          createEditor('lineBreaksTool', html);
          press(inText('def', 0), 'ArrowUp');
          expectNative();
        });
      });

      describe('first visual line', function () {
        /**
         * L5: <p>|<br><br></p>
         * Move the caret to the previous block.
         */
        describe('two soft breaks only (two visible empty lines)', function () {
          const html = '<br><br>';

          it('should move the caret to the previous block', function () {
            createEditor('lineBreaksTool', html);
            press(inElement('', 0), 'ArrowUp');
            expectCaretInBlock(0);
          });
        });
      });

      describe('ArrowUp or ArrowLeft on a non-first line', function () {
        /**
         * <div>abc</div><div>def</div>
         * Keep the native behaviour (move within the block).
         */
        describe('div visual lines without soft breaks', function () {
          const html = '<div>abc</div><div>def</div>';

          (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
            it('should keep the native behaviour (move within the block)', function () {
              createEditor('lineBreaksTool', html);
              press(inText('def', 0), key);
              expectNative();
            });
          });
        });
      });

      describe('ArrowUp or ArrowLeft on the first line', function () {
        /**
         * <div>abc</div><div>def</div>
         * Move the caret to the previous block.
         */
        describe('div visual lines without soft breaks', function () {
          const html = '<div>abc</div><div>def</div>';

          (['ArrowUp', 'ArrowLeft'] as const).forEach((key) => {
            it('should move the caret to the previous block', function () {
              createEditor('lineBreaksTool', html);
              press(inText('abc', 0), key);
              expectCaretInBlock(0);
            });
          });
        });
      });
    });
  });

  describe('ArrowUp on an empty line', function () {
    describe('paragraph', function () {
      /**
       * <p>abc<br><br></p>
       * Keep the native behaviour (move up within the block).
       */
      describe('double trailing soft break with a visible empty last line', function () {
        const html = 'abc<br><br>';

        it('should keep the native behaviour (move up within the block)', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'ArrowUp');
          expectNative();
        });
      });

      /**
       * soft-break placeholder of an empty block
       * Move the caret to the previous block.
       */
      describe('soft-break placeholder of an empty block', function () {
        it('should move the caret to the previous block', function () {
          createEditor('paragraph', '<br>');
          press(inElement('', 0), 'ArrowUp');
          expectCaretInBlock(0);
        });
      });

      /**
       * P5: <p><br>|<br></p>
       * Keep the native behaviour (move up within the empty lines).
       */
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        it('should keep the native behaviour (move up within the empty lines)', function () {
          createEditor('paragraph', html);
          press(inElement('', 1), 'ArrowUp');
          expectNative();
        });

        it('should keep the native behaviour (move up within the empty lines)', function () {
          createEditor('paragraph', html);
          press(inElement('', 2), 'ArrowUp');
          expectNative();
        });
      });
    });

    describe('tool with line breaks', function () {
      /**
       * L4: <p><br></p>
       * Move the caret to the previous block.
       */
      describe('soft-break placeholder of an empty block', function () {
        const html = '<br>';

        it('should move the caret to the previous block', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 0), 'ArrowUp');
          expectCaretInBlock(0);
        });
      });

      /**
       * empty first line followed by a text line
       * Move the caret to the previous block.
       */
      describe('empty first line followed by a text line', function () {
        it('should move the caret to the previous block', function () {
          createEditor('lineBreaksTool', '<div><br></div><div>abc</div>');
          press(inElement('div:first-child', 0), 'ArrowUp');
          expectCaretInBlock(0);
        });
      });

      /**
       * L5: <p><br>|<br></p>
       * Keep the native behaviour (move up within the empty lines).
       */
      describe('two soft breaks only (two visible empty lines)', function () {
        const html = '<br><br>';

        it('should keep the native behaviour (move up within the empty lines)', function () {
          createEditor('lineBreaksTool', html);
          press(inElement('', 1), 'ArrowUp');
          expectNative();
        });
      });
    });
  });
});
