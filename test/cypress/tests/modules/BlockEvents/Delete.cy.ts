import type EditorJS from '../../../../../types/index';
import { createEditorWithTextBlocks } from '../../../support/utils/createEditorWithTextBlocks';
import ToolWithLineBreaks from '../../../fixtures/tools/ToolWithLineBreaks';
import ToolMock from '../../../fixtures/tools/ToolMock';
import {
  createPlaygroundCase,
  expectBlocks,
  expectCaret,
  inFirstChild,
  inText,
  press
} from '../../../support/utils/playgroundWhitespacePress';

describe('Delete keydown', function () {
  describe('ending whitespaces handling', function () {
    it('|&nbsp; — should delete visible space', function () {
      createEditorWithTextBlocks([
        '1&nbsp;',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1";
        .type('{del}') // delete visible space
        .type('{del}') // merge with next block

        .should('have.text', '12');
    });
    it('"| " — should ignore a collapsed trailing space and merge with next', function () {
      createEditorWithTextBlocks([
        '1 ',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1";
        .type('{del}');

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .should('have.length', 1)
        .first()
        .find('[contenteditable=true]')
        .should(($el) => {
          expect($el[0].innerHTML.replace(/ data-empty="(true|false)"/g, '')).to.equal('1 2');
        });
    });
    it('|<b></b> — should ignore empty tags after caret and handle it like regular delete case (merge)', function () {
      createEditorWithTextBlocks([
        '1<b></b>',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1";
        .type('{del}');

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '12');
    });
    it('|&nbsp;<b></b> — should remove visible space and ignore empty tag', function () {
      createEditorWithTextBlocks([
        '1&nbsp;<b></b>',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1";
        .type('{del}') // remove nbsp
        .type('{del}'); // ignore empty tag and merge

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '12');
    });

    it('|<b></b>&nbsp; — should remove visible space and ignore empty tag', function () {
      createEditorWithTextBlocks([
        '1<b></b>&nbsp;',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1";
        .type('{del}') // remove nbsp
        .type('{del}'); // ignore empty tag and merge

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '12');
    });

    it('"|&nbsp; " — should remove trailing whitespace then merge', function () {
      createEditorWithTextBlocks([
        '1&nbsp; ',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1";
        .type('{del}') // remove nbsp (adjacent regular space collapses with it)
        .type('{del}'); // merge

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '12');
    });
  });
  it('should just delete chars (native behaviour) when some fragment is selected', function () {
    createEditorWithTextBlocks([
      'The first block',
      'The second block',
    ]);

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .first()
      .click()
      .selectText('The ')
      .type('{del}');

    cy.get('[data-cy=editorjs]')
      .find('div.ce-block')
      .first()
      .should('have.text', 'first block');
  });

  it('should just delete chars (native behaviour) when Caret is not at the end of the Block', function () {
    createEditorWithTextBlocks([
      'The first block',
      'The second block',
    ]);

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .first()
      .click() // caret will be at the end of the block
      .type('{leftarrow}') // now caret is not at the end
      .type('{del}');

    cy.get('[data-cy=editorjs]')
      .find('div.ce-block')
      .first()
      .should('have.text', 'The first bloc'); // last char is removed
  });

  describe('in a Tool with line breaks enabled', function () {
    /**
     * Creates editor with a Tool with line breaks and a paragraph
     * @param html - content of the Tool with line breaks
     */
    function createEditorWithLines(html: string): void {
      cy.createEditor({
        tools: {
          lineBreaksTool: ToolWithLineBreaks,
        },
        data: {
          blocks: [
            {
              type: 'lineBreaksTool',
              data: {
                text: html,
              },
            },
            {
              type: 'paragraph',
              data: {
                text: 'Last block',
              },
            },
          ],
        },
      });
    }

    it('should remove an empty line instead of moving the caret to the next line', function () {
      createEditorWithLines('<div>abc</div><div><br></div><div>def</div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .first()
        .click()
        .type('{end}')
        .type('{del}');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 2);

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool]')
        .should('have.text', 'abcdef');
    });

    it('should join the next line when Caret is at the end of the line', function () {
      createEditorWithLines('<div>abc</div><div>def</div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .first()
        .click()
        .type('{end}')
        .type('{del}');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 1)
        .should('have.text', 'abcdef');

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .should('have.length', 2);
    });

    it('should keep the Block behaviour when Caret is at the end of the last line', function () {
      createEditorWithLines('<div>abc</div><div>def</div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .last()
        .click()
        .type('{moveToEnd}x')
        .type('{del}');

      /**
       * The paragraph has no conversion from this Tool, so Caret is moved to the start of the next Block
       */
      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .as('lastBlock');

      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('@lastBlock').should(($div) => {
            expect($div[0].contains(range.startContainer)).to.be.true;
          });
        });

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 2);
    });

    it('should keep the Block behaviour at the end of the last line when lines are in a wrapper', function () {
      createEditorWithLines('<div><div>abc</div><div>def</div></div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div div')
        .last()
        .click()
        .then(($line) => {
          /**
           * Put the Caret at the end of the last line and let the Editor pick up the input it is in
           */
          const doc = $line[0].ownerDocument;
          const range = doc.createRange();
          const selection = doc.getSelection();

          range.selectNodeContents($line[0]);
          range.collapse(false);
          selection.removeAllRanges();
          selection.addRange(range);
        })
        .trigger('mousedown')
        .type('{del}');

      /**
       * The paragraph has no conversion from this Tool, so Caret is moved to the start of the next Block
       */
      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .should(($paragraph) => {
          const selection = $paragraph[0].ownerDocument.getSelection();

          expect(selection.rangeCount).to.be.greaterThan(0);
          expect($paragraph[0].contains(selection.getRangeAt(0).startContainer)).to.be.true;
        });

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div div')
        .should('have.length', 2);
    });
  });

  it('should leave Delete at the end of a non-last line to the browser in a Tool without line breaks too', function () {
    cy.createEditor({
      tools: {
        mockTool: ToolMock,
      },
      data: {
        blocks: [
          {
            type: 'mockTool',
            data: {
              text: '<div>abc</div><div>def</div>',
            },
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('.ce-block [contenteditable=true] div')
      .first()
      .click()
      .type('{end}')
      .type('{del}');

    /**
     * Caret is not at the end of the contenteditable, so the browser joins the lines
     */
    cy.get('[data-cy=editorjs]')
      .find('.ce-block [contenteditable=true] div')
      .should('have.length', 1)
      .should('have.text', 'abcdef');
  });

  it('should navigate next input when Caret is not at the last input', function () {
    /**
     * Mock of tool with several inputs
     */
    class ExampleOfToolWithSeveralInputs {
      /**
       * Render method mock
       */
      public render(): HTMLElement {
        const container = document.createElement('div');
        const input = document.createElement('div');
        const input2 = document.createElement('div');

        container.setAttribute('data-cy', 'quote-tool');

        input.setAttribute('contenteditable', 'true');
        input2.setAttribute('contenteditable', 'true');

        container.append(input, input2);

        return container;
      }

      /**
       * Saving logic is not necessary for this test
       */
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      public save(): void {}
    }

    cy.createEditor({
      tools: {
        quote: ExampleOfToolWithSeveralInputs,
      },
      data: {
        blocks: [
          {
            type: 'quote',
            data: {},
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('[data-cy=quote-tool]')
      .find('div[contenteditable]')
      .first()
      .click()
      .type('{del}');

    cy.get('[data-cy=editorjs]')
      .find('[data-cy=quote-tool]')
      .find('div[contenteditable]')
      .last()
      .as('secondInput');

    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('@secondInput').should(($div) => {
          expect($div[0].contains(range.startContainer)).to.be.true;
        });
      });
  });

  it('should remove next Block if Caret at the end of the Block and next Block is empty. Also, should close the Toolbox', function () {
    cy.createEditor({
      data: {
        blocks: [
          {
            id: 'block1',
            type: 'paragraph',
            data: {
              text: 'Not empty block',
            },
          },
          {
            id: 'block2',
            type: 'paragraph',
            data: {
              text: '', // empty block
            },
          },
        ],
      },
    }).as('editorInstance');

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .first()
      .click()
      .type('{del}');

    cy.get<EditorJS>('@editorInstance')
      .then(async (editor) => {
        const { blocks } = await editor.save();

        expect(blocks.length).to.eq(1); // one block has been removed
        expect(blocks[0].id).to.eq('block1'); // first block is still here
      });
  });

  it('should remove current Block if it is empty, but next is not. Also, should close the Toolbox and set Caret to the start of the next Block', function () {
    cy.createEditor({
      data: {
        blocks: [
          {
            id: 'block1',
            type: 'paragraph',
            data: {
              text: '1',
            },
          },
          {
            id: 'block2',
            type: 'paragraph',
            data: {
              text: 'Not empty block',
            },
          },
        ],
      },
    }).as('editorInstance');

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .first()
      .click()
      .type('{backspace}') // remove '1' to make block empty
      .type('{del}');

    /**
     * Current Block has been removed
     */
    cy.get<EditorJS>('@editorInstance')
      .then(async (editor) => {
        const { blocks } = await editor.save();

        expect(blocks.length).to.eq(1); // one block has been removed
        expect(blocks[0].id).to.eq('block2'); // second block is still here
      });

    /**
     * Caret is set to the start of the next Block
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('[data-cy=editorjs]')
          .find('.ce-paragraph')
          .should(($block) => {
            expect($block[0].contains(range.startContainer)).to.be.true;
            expect(range.startOffset).to.be.eq(0);
          });
      });

    /**
     * Toolbox has been closed
     */
    cy.get('[data-cy=editorjs]')
      .find('.ce-toolbar')
      .should('not.have.class', 'ce-toolbar--opened');
  });

  it('should merge current Block with the next one if Caret at the end of the Block and both Blocks are mergeable. Also, should close the Toolbox.', function () {
    cy.createEditor({
      data: {
        blocks: [
          {
            id: 'block1',
            type: 'paragraph',
            data: {
              text: 'First block',
            },
          },
          {
            id: 'block2',
            type: 'paragraph',
            data: {
              text: 'Second block',
            },
          },
        ],
      },
    }).as('editorInstance');

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .first()
      .click()
      .type('{del}');

    /**
     * Current Block has been removed
     */
    cy.get<EditorJS>('@editorInstance')
      .then(async (editor) => {
        const { blocks } = await editor.save();

        expect(blocks.length).to.eq(1); // one block has been removed
        expect(blocks[0].id).to.eq('block1'); // second block is still here
        expect(blocks[0].data.text).to.eq('First blockSecond block'); // text has been merged
      });

    /**
     * Caret is set to the place of merging
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('[data-cy=editorjs]')
          .find('.ce-paragraph')
          .should(($block) => {
            expect($block[0].contains(range.startContainer)).to.be.true;
            range.startContainer.normalize(); // glue merged text nodes
            expect(range.startOffset).to.be.eq('First block'.length);
          });
      });

    /**
     * Toolbox has been closed
     */
    cy.get('[data-cy=editorjs]')
      .find('.ce-toolbar')
      .should('not.have.class', 'ce-toolbar--opened');
  });

  it('should simply set Caret to the start of the next Block if Caret at the end of the Block but Blocks are not mergeable. Also, should close the Toolbox.', function () {
    /**
     * Mock of tool without merge method
     */
    class ExampleOfUnmergeableTool {
      /**
       * Render method mock
       */
      public render(): HTMLElement {
        const container = document.createElement('div');

        container.dataset.cy = 'unmergeable-tool';
        container.contentEditable = 'true';
        container.innerHTML = 'Unmergeable not empty tool';

        return container;
      }

      /**
       * Saving logic is not necessary for this test
       */
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      public save(): void {}
    }

    cy.createEditor({
      tools: {
        code: ExampleOfUnmergeableTool,
      },
      data: {
        blocks: [
          {
            type: 'paragraph',
            data: {
              text: 'Second block',
            },
          },
          {
            type: 'code',
            data: {},
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .click()
      .type('{del}');

    cy.get('[data-cy=editorjs]')
      .find('[data-cy=unmergeable-tool]')
      .as('secondBlock');

    /**
     * Caret is set to the previous Block
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('@secondBlock').should(($div) => {
          expect($div[0].contains(range.startContainer)).to.be.true;
        });
      });
  });

  describe('at the end of the last Block', function () {
    it('should do nothing', function () {
      createEditorWithTextBlocks([ 'The only block. Not empty' ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .click()
        .type('{del}');

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .should('have.length', 1)
        .should('have.text', 'The only block. Not empty');
    });
  });

  describe('Delete abc|□', function () {
    /**
     * abc|□
     * Collapsed trailing space is absent — first Delete merges with Next.
     */
    it('should merge with the next block when the trailing space is collapsed', function () {
      createPlaygroundCase('abc ');
      press(inText('abc', 'end'), 'Delete');
      expectBlocks([
        'Previous',
        'abc Next',
      ]);
      expectCaret(1, 'abc Next', 'abc '.length);
    });
  });

  describe('Delete □abc|□', function () {
    /**
     * □abc|□
     * Collapsed trailing space is absent — first Delete merges with Next.
     */
    it('should merge with the next block when the trailing space is collapsed', function () {
      createPlaygroundCase(' abc ');
      press(inText('abc', 'end'), 'Delete');
      expectBlocks([
        'Previous',
        ' abc Next',
      ]);
      expectCaret(1, ' abc Next', ' abc '.length);
    });
  });

  describe('Delete □|□□', function () {
    /**
     * □|□□
     * Space-only content is visually empty — Delete removes the block (like an empty block).
     */
    it('should remove the visually empty spaces-only block', function () {
      createPlaygroundCase('   ');
      press(inFirstChild(1), 'Delete');
      expectBlocks([
        'Previous',
        'Next',
      ]);
      expectCaret(1, 'Next', 0);
    });
  });

  describe('Delete □<br>□|', function () {
    /**
     * □<br>□|
     * Visually empty single-line block — Delete removes it entirely.
     */
    it('should remove the visually empty spaced soft-break block', function () {
      createPlaygroundCase(' <br> ');
      press((el) => {
        const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);

        return [textNodes[1], 1];
      }, 'Delete');
      expectBlocks([
        'Previous',
        'Next',
      ]);
      expectCaret(1, 'Next', 0);
    });
  });

  describe('Delete Previous| before □<br>□', function () {
    /**
     * Previous| / □<br>□ / Next
     * The middle block is visually empty — Delete removes it entirely (like an empty block).
     */
    it('should remove the visually empty spaced soft-break block when Delete is pressed at the end of Previous', function () {
      createPlaygroundCase(' <br> ');

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .eq(0)
        .find('[contenteditable=true]')
        .click()
        .type('{end}{del}');

      expectBlocks([
        'Previous',
        'Next',
      ]);
      expectCaret(0, 'Previous', 'Previous'.length);
    });
  });

  describe('Delete X| before abc<br>□', function () {
    /**
     * Trailing collapsed space after a soft break must not leave a phantom empty
     * `<br>` block: Delete at the end of X merges into exactly one block whose
     * visible text is `Xabc` (a same-line trailing terminator `<br>` may remain).
     */
    it('should merge into one block without a phantom empty br block', function () {
      createEditorWithTextBlocks([
        'X',
        'abc<br> ',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .eq(0)
        .find('[contenteditable=true]')
        .click()
        .type('{end}{del}');

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .should('have.length', 1)
        .first()
        .find('[contenteditable=true]')
        .should(($el) => {
          const html = $el[0].innerHTML.replace(/ data-empty="(true|false)"/g, '');

          expect($el[0].textContent).to.equal('Xabc');
          expect(html === 'Xabc' || html === 'Xabc<br>').to.equal(true);
        });
    });
  });

  describe('contentless and missing current block handling', function () {
    it('should not throw when pressing Delete on a focusable contentless block with no editable inputs', function () {
      /**
       * Mock tool without editable inputs
       */
      class ContentlessFocusableTool {
        public static contentless = true;

        /**
         * Render focusable contentless block
         */
        public render(): HTMLElement {
          const wrapper = document.createElement('div');

          wrapper.tabIndex = 0;
          wrapper.textContent = '***';
          wrapper.setAttribute('data-cy', 'contentless-focusable');

          return wrapper;
        }

        /**
         * Saving logic is not necessary for this test
         */
        // eslint-disable-next-line @typescript-eslint/no-empty-function
        public save(): void {}
      }

      cy.createEditor({
        tools: {
          contentless: ContentlessFocusableTool,
        },
        data: {
          blocks: [
            {
              type: 'paragraph',
              data: {
                text: 'hello',
              },
            },
            {
              type: 'contentless',
              data: {},
            },
          ],
        },
      });

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .click();

      cy.get('[data-cy=contentless-focusable]')
        .trigger('mousedown')
        .focus()
        .type('{del}');

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .should('have.length', 2);
    });

    it('should not throw when pressing Delete while there is no current block', function () {
      const editorErrors: Error[] = [];

      cy.on('uncaught:exception', (err) => {
        editorErrors.push(err);

        return false;
      });

      cy.createEditor({
        data: {
          blocks: [
            {
              type: 'paragraph',
              data: {
                text: 'hello',
              },
            },
          ],
        },
      });

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .first()
        .then(($block) => {
          const blockHolder = $block[0];
          const win = blockHolder.ownerDocument.defaultView;

          if (win) {
            blockHolder.dispatchEvent(new win.KeyboardEvent('keydown', {
              keyCode: 46,
              bubbles: true,
              cancelable: true,
            }));
          }
        });

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .should('have.length', 1);

      cy.then(() => {
        expect(editorErrors).to.have.length(0);
      });
    });
  });
});
