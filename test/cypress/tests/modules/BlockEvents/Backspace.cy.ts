import type EditorJS from '../../../../../types/index';
import { SimpleHeader } from '../../../fixtures/tools/SimpleHeader';
import type { ConversionConfig, SanitizerConfig } from '../../../../../types/index';
import ToolMock, { type MockToolData } from '../../../fixtures/tools/ToolMock';
import { createEditorWithTextBlocks } from '../../../support/utils/createEditorWithTextBlocks';
import ToolWithLineBreaks from '../../../fixtures/tools/ToolWithLineBreaks';
import {
  createPlaygroundCase,
  expectBlocks,
  expectCaret,
  inFirstChild,
  inText,
  press
} from '../../../support/utils/playgroundWhitespacePress';

describe('Backspace keydown', function () {
  describe('starting whitespaces handling', function () {
    it('&nbsp;| — should delete visible space', function () {
      createEditorWithTextBlocks([
        '1',
        '&nbsp;2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '2');
    });
    it(' | — should ignore a collapsed leading space and merge with previous', function () {
      createEditorWithTextBlocks([
        '1',
        ' 2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .should('have.length', 1)
        .first()
        .find('[contenteditable=true]')
        .should(($el) => {
          expect($el[0].innerHTML.replace(/ data-empty="(true|false)"/g, '')).to.equal('12');
        });
    });
    it('<b></b>| — should ignore empty tags before caret and handle it like regular backspace case (merge with previous)', function () {
      createEditorWithTextBlocks([
        '1',
        '<b></b>2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '12');
    });
    it('<b></b>&nbsp;| — should remove visible space and ignore empty tag', function () {
      createEditorWithTextBlocks([
        '1',
        '<b></b>&nbsp;2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{backspace}') // remove nbsp
        .type('{backspace}'); // ignore empty tag and merge

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '12');
    });

    it('&nbsp;<b></b>| — should remove visible space and ignore empty tag', function () {
      createEditorWithTextBlocks([
        '1',
        '<b></b>&nbsp;2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{backspace}') // remove nbsp
        .type('{backspace}'); // ignore empty tag and merge

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '12');
    });

    it(' &nbsp;| — should remove leading whitespace then merge', function () {
      createEditorWithTextBlocks([
        '1',
        ' &nbsp;2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{backspace}') // remove nbsp (adjacent regular space collapses with it)
        .type('{backspace}'); // merge

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '12');
    });

    it('&nbsp; &nbsp;| — should delete visible and invisble whitespaces in the abscence of any non whitespace characters', function () {
      createEditorWithTextBlocks([
        '1',
        '&nbsp; &nbsp;',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{downArrow}')
        .type('{backspace}')
        .type('{backspace}')
        .type('{backspace}')
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .last()
        .should('have.text', '1');
    });
  });

  it('should just delete chars (native behaviour) when some fragment is selected', function () {
    createEditorWithTextBlocks([
      'The first block',
      'The second block',
    ]);

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .last()
      .click()
      .selectText('The ')
      .type('{backspace}');

    cy.get('[data-cy=editorjs]')
      .find('div.ce-block')
      .last()
      .should('have.text', 'second block');
  });

  it('should just delete chars (native behaviour) when Caret is not at the start of the Block', function () {
    createEditorWithTextBlocks([
      'The first block',
      'The second block',
    ]);

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .last()
      .click() // caret will be at the end of the block
      .type('{backspace}');

    cy.get('[data-cy=editorjs]')
      .find('div.ce-block')
      .last()
      .should('have.text', 'The second bloc'); // last char is removed
  });

  describe('in a Tool with line breaks enabled', function () {
    /**
     * Creates editor with a paragraph and a Tool with line breaks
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
              type: 'paragraph',
              data: {
                text: 'First block',
              },
            },
            {
              type: 'lineBreaksTool',
              data: {
                text: html,
              },
            },
          ],
        },
      });
    }

    it('should remove an empty line instead of moving the caret to the previous line', function () {
      /**
       * Seed div lines explicitly: Firefox Enter does not wrap lines the same way as Chrome,
       * so typing Enter here made the empty-line setup browser-dependent.
       */
      createEditorWithLines('<div>abc</div><div><br></div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 2)
        .last()
        .click()
        .then(($line) => placeCaretAtLineStart($line[0]))
        .trigger('mousedown')
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 1);

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .should('have.length', 2);
    });

    it('should join a line with the previous one when Caret is at the start of the line', function () {
      createEditorWithLines('abc');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool]')
        .click()
        .type('{moveToEnd}{enter}def{leftArrow}{leftArrow}{leftArrow}')
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 0);

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool]')
        .should('have.text', 'abcdef');
    });

    it('should keep the Block behaviour when Caret is at the start of the first line', function () {
      createEditorWithLines('<div>abc</div><div>def</div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .first()
        .click()
        .type('{home}')
        .type('{backspace}');

      /**
       * The Tool has no merge(), so Caret is moved to the end of the previous Block
       */
      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .as('firstBlock');

      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('@firstBlock').should(($div) => {
            expect($div[0].contains(range.startContainer)).to.be.true;
          });
        });

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 2);
    });

    /**
     * Puts the Caret at the start of the passed line and lets the Editor pick up the input it is in,
     * as a click at that place would
     * @param line - line to put the Caret in
     */
    function placeCaretAtLineStart(line: HTMLElement): void {
      const doc = line.ownerDocument;
      const firstText = doc.createTreeWalker(line, NodeFilter.SHOW_TEXT).nextNode();
      const range = doc.createRange();
      const selection = doc.getSelection();

      range.setStart(firstText ?? line, 0);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }

    it('should join a line with a bare first text line', function () {
      /**
       * Chrome leaves the first line as a text node and wraps only the next ones
       */
      createEditorWithLines('abc<div>def</div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .click()
        .then(($line) => placeCaretAtLineStart($line[0]))
        .trigger('mousedown')
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 0);

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool]')
        .should('have.text', 'abcdef');

      cy.get('[data-cy=editorjs]')
        .find('div.ce-block')
        .should('have.length', 2);
    });

    it('should join a formatted line with the previous one', function () {
      createEditorWithLines('<div>abc</div><div><b>de</b>f</div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .last()
        .click()
        .then(($line) => placeCaretAtLineStart($line[0]))
        .trigger('mousedown')
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 1)
        .should('have.text', 'abcdef')
        .find('b')
        .should('have.text', 'de');
    });

    it('should join lines separated by a whitespace text node', function () {
      createEditorWithLines('<div>abc</div>\n<div>def</div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .last()
        .click()
        .then(($line) => placeCaretAtLineStart($line[0]))
        .trigger('mousedown')
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div')
        .should('have.length', 1)
        .invoke('text')
        .should('match', /^\s*abcdef\s*$/);
    });

    it('should keep the Block behaviour at the start of the first line when lines are in a wrapper', function () {
      createEditorWithLines('<div><div>abc</div><div>def</div></div>');

      cy.get('[data-cy=editorjs]')
        .find('[data-cy=line-breaks-tool] div div')
        .first()
        .click()
        .then(($line) => placeCaretAtLineStart($line[0]))
        .trigger('mousedown')
        .type('{backspace}');

      /**
       * The Tool has no merge(), so Caret is moved to the end of the previous Block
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

  it('should leave Backspace at the start of a non-first line to the browser in a Tool without line breaks too', function () {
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
      .last()
      .click()
      .then(($line) => {
        /**
         * Put the Caret at the start of the second line explicitly
         */
        const doc = $line[0].ownerDocument;
        const range = doc.createRange();
        const selection = doc.getSelection();

        range.setStart($line[0].firstChild, 0);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);

        /**
         * Record whether the Editor handled the key: the window gets the event after the Editor's listeners
         */
        doc.defaultView.addEventListener('keydown', (event) => {
          $line[0].dataset.backspacePrevented = String(event.defaultPrevented);
        }, { once: true });
      })
      /**
       * Let the Editor update the current input from the new Caret position
       */
      .trigger('mousedown')
      .trigger('keydown', {
        key: 'Backspace',
        keyCode: 8,
      });

    /**
     * Caret is not at the start of the contenteditable, so the browser removes the line break
     */
    cy.get('[data-cy=editorjs]')
      .find('.ce-block [contenteditable=true] div')
      .last()
      .should('have.attr', 'data-backspace-prevented', 'false');
  });

  it('should navigate previous input when Caret is not at the first input', function () {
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
      public save(): void { }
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
      .last()
      .click()
      .type('{backspace}');

    cy.get('[data-cy=editorjs]')
      .find('[data-cy=quote-tool]')
      .find('div[contenteditable]')
      .first()
      .as('firstInput');

    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('@firstInput').should(($div) => {
          expect($div[0].contains(range.startContainer)).to.be.true;
        });
      });
  });

  it('should keep the current input after clicking between inputs and pressing Backspace', function () {
    /**
     * Mock tool with two editable inputs for testing cursor behavior.
     */
    class ExampleOfToolWithSeveralInputs {
      /**
       * Renders the tool with two editable inputs.
       */
      public render(): HTMLElement {
        const container = document.createElement('div');
        const input = document.createElement('div');
        const input2 = document.createElement('div');

        container.setAttribute('data-cy', 'quote-tool');

        input.setAttribute('contenteditable', 'true');
        input2.setAttribute('contenteditable', 'true');

        input.textContent = 'First input';
        input2.textContent = 'Second input';

        container.append(input, input2);

        return container;
      }
      /**
       * Saves the tool data.
       */
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      public save(): void { }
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

    cy.get('[data-cy=quote-tool]')
      .find('div[contenteditable]')
      .last()
      .click()
      .type('{end}');

    cy.get('[data-cy=quote-tool]')
      .find('div[contenteditable]')
      .first()
      .click()
      .type('{end}{backspace}')
      .should('have.text', 'First inpu');

    cy.window().then((window) => {
      const selection = window.getSelection();
      const range = selection.getRangeAt(0);

      cy.get('[data-cy=quote-tool]')
        .find('div[contenteditable]')
        .first()
        .should(($div) => {
          expect($div[0].contains(range.startContainer)).to.be.true;
        });
    });
  });

  it('should remove previous Block if Caret at the start of the Block and previous Block is empty. Also, should close the Toolbox', function () {
    cy.createEditor({
      data: {
        blocks: [
          {
            id: 'block1',
            type: 'paragraph',
            data: {
              text: '', // empty block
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
      .last()
      .click()
      .type('{home}') // move caret to the beginning
      .type('{backspace}');

    cy.get<EditorJS>('@editorInstance')
      .then(async (editor) => {
        const { blocks } = await editor.save();

        expect(blocks.length).to.eq(1); // one block has been removed
        expect(blocks[0].id).to.eq('block2'); // second block is still here
      });
  });

  it('should remove current Block if it is empty, but previous is not. Also, should close the Toolbox and set Caret to the end of the prev Block', function () {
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
              text: '',  // empty block
            },
          },
        ],
      },
    }).as('editorInstance');

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .last()
      .click()
      .type('{backspace}');

    /**
     * Current Block has been removed
     */
    cy.get<EditorJS>('@editorInstance')
      .then(async (editor) => {
        const { blocks } = await editor.save();

        expect(blocks.length).to.eq(1); // one block has been removed
        expect(blocks[0].id).to.eq('block1'); // second block is still here
      });

    /**
     * Caret is set to the end of the previous Block
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('[data-cy=editorjs]')
          .find('.ce-paragraph')
          .should(($block) => {
            expect($block[0].contains(range.startContainer)).to.be.true;
            expect(range.startOffset).to.be.eq($block[0].textContent.length);
          });
      });

    /**
     * Toolbox has been closed
     */
    cy.get('[data-cy=editorjs]')
      .find('.ce-toolbar')
      .should('not.have.class', 'ce-toolbar--opened');
  });

  it('should merge current Block with the previous one if Caret at the start of the Block and both Blocks are mergeable. Also, should close the Toolbox. Caret should be places in a place of glue', function () {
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
      .last()
      .click()
      .type('{home}') // move caret to the beginning
      .type('{backspace}');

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

  it('should sanitize merged data with the Tool sanitize config when merging blocks of the same tool', function () {
    /**
     * Mock of Tool whose sanitize config describes its data fields and supports merging
     */
    class MergeableSanitizeTool extends ToolMock {
      /**
       * Rendered block element
       */
      private element: HTMLElement | undefined;

      /**
       * Rules for the "text" field: only bold is allowed
       */
      public static get sanitize(): SanitizerConfig {
        return {
          text: {
            b: true,
          },
        };
      }

      /**
       * Render element and keep a reference for merge()
       */
      public render(): HTMLElement {
        this.element = super.render();

        return this.element;
      }

      /**
       * Append merged data to the block element
       *
       * @param data - sanitized data of the Block being merged
       */
      public merge(data: MockToolData): void {
        if (this.element) {
          this.element.innerHTML += data.text;
        }
      }
    }

    cy.createEditor({
      tools: {
        mergeableTool: {
          class: MergeableSanitizeTool,
          inlineToolbar: false,
        },
      },
      data: {
        blocks: [
          {
            id: 'block1',
            type: 'mergeableTool',
            data: {
              text: 'Start ',
            },
          },
          {
            id: 'block2',
            type: 'mergeableTool',
            data: {
              /**
               * Initial data is rendered as is, so the disallowed <u> gets into the Block
               */
              text: '<b>bold</b> and <u>underlined</u>',
            },
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('[data-cy="block-wrapper"][data-id="block2"] [contenteditable]')
      .click()
      .type('{home}')
      .type('{backspace}');

    /**
     * Check the rendered Block: saving sanitizes the data once more and would hide the data passed to merge()
     */
    cy.get('[data-cy=editorjs]')
      .find('[data-cy="block-wrapper"]')
      .should('have.length', 1)
      .find('[contenteditable]')
      .should('have.html', 'Start <b>bold</b> and underlined');
  });

  it('should merge blocks of different types (Paragraph -> Header) if they have a valid conversion config. Also, should close the Toolbox. Caret should be places in a place of glue', function () {
    cy.createEditor({
      tools: {
        header: SimpleHeader,
      },
      data: {
        blocks: [
          {
            id: 'block1',
            type: 'header',
            data: {
              text: 'First block heading',
            },
          },
          {
            id: 'block2',
            type: 'paragraph',
            data: {
              text: 'Second block paragraph',
            },
          },
        ],
      },
    }).as('editorInstance');

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .last()
      .click()
      .type('{home}') // move caret to the beginning
      .type('{backspace}');

    cy.get<EditorJS>('@editorInstance')
      .then(async (editor) => {
        const { blocks } = await editor.save();

        expect(blocks.length).to.eq(1); // one block has been removed
        expect(blocks[0].id).to.eq('block1'); // second block is still here
        expect(blocks[0].data.text).to.eq('First block headingSecond block paragraph'); // text has been merged
      });

    /**
     * Caret is set to the place of merging
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('[data-cy=editorjs]')
          .find('[data-cy=block-wrapper]')
          .should(($block) => {
            expect($block[0].contains(range.startContainer)).to.be.true;
            range.startContainer.normalize(); // glue merged text nodes
            expect(range.startOffset).to.be.eq('First block heading'.length);
          });
      });

    /**
     * Toolbox has been closed
     */
    cy.get('[data-cy=editorjs]')
      .find('.ce-toolbar')
      .should('not.have.class', 'ce-toolbar--opened');
  });

  it('should merge blocks of different types (Header -> Paragraph) if they have a valid conversion config. Also, should close the Toolbox. Caret should be places in a place of glue', function () {
    cy.createEditor({
      tools: {
        header: SimpleHeader,
      },
      data: {
        blocks: [
          {
            id: 'block1',
            type: 'paragraph',
            data: {
              text: 'First block paragraph',
            },
          },
          {
            id: 'block2',
            type: 'header',
            data: {
              text: 'Second block heading',
            },
          },
        ],
      },
    }).as('editorInstance');

    cy.get('[data-cy=editorjs]')
      .find('[data-cy="block-wrapper"][data-id="block2"]')
      .click()
      .type('{home}') // move caret to the beginning
      .type('{backspace}');

    cy.get<EditorJS>('@editorInstance')
      .then(async (editor) => {
        const { blocks } = await editor.save();

        expect(blocks.length).to.eq(1); // one block has been removed
        expect(blocks[0].id).to.eq('block1'); // second block is still here
        expect(blocks[0].data.text).to.eq('First block paragraphSecond block heading'); // text has been merged
      });

    /**
     * Caret is set to the place of merging
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('[data-cy=editorjs]')
          .find('[data-cy=block-wrapper]')
          .should(($block) => {
            expect($block[0].contains(range.startContainer)).to.be.true;
            range.startContainer.normalize(); // glue merged text nodes
            expect(range.startOffset).to.be.eq('First block paragraph'.length);
          });
      });

    /**
     * Toolbox has been closed
     */
    cy.get('[data-cy=editorjs]')
      .find('.ce-toolbar')
      .should('not.have.class', 'ce-toolbar--opened');
  });

  it('should keep inline formatting allowed by per-field sanitize when merging blocks of different tools', function () {
    /**
     * Mock of Tool whose sanitize config describes its data fields and supports merging
     */
    class MergeableSanitizeTool extends ToolMock {
      /**
       * Rendered block element
       */
      private element: HTMLElement | undefined;

      /**
       * Specify how to import string data to this Tool
       */
      public static get conversionConfig(): ConversionConfig {
        return {
          import: 'text',
        };
      }

      /**
       * Rules for the "text" field: only bold is allowed
       */
      public static get sanitize(): SanitizerConfig {
        return {
          text: {
            b: true,
          },
        };
      }

      /**
       * Render element and keep a reference for merge()
       */
      public render(): HTMLElement {
        this.element = super.render();

        return this.element;
      }

      /**
       * Append merged data to the block element
       *
       * @param data - imported and sanitized block data
       */
      public merge(data: MockToolData): void {
        if (this.element) {
          this.element.innerHTML += data.text;
        }
      }
    }

    cy.createEditor({
      tools: {
        mergeableTool: {
          class: MergeableSanitizeTool,
          inlineToolbar: false,
        },
      },
      data: {
        blocks: [
          {
            id: 'block1',
            type: 'mergeableTool',
            data: {
              text: 'Start ',
            },
          },
          {
            id: 'block2',
            type: 'paragraph',
            data: {
              text: '<b>bold</b> and <u>underlined</u>',
            },
          },
        ],
      },
    }).as('editorInstance');

    cy.get('[data-cy=editorjs]')
      .find('[data-cy="block-wrapper"][data-id="block2"] .ce-paragraph')
      .click()
      .type('{home}')
      .type('{backspace}');

    cy.get('[data-cy=editorjs]')
      .find('.ce-block__content [contenteditable]')
      .should('have.html', 'Start <b>bold</b> and underlined');

    cy.get<EditorJS>('@editorInstance')
      .then(async (editor) => {
        const { blocks } = await editor.save();

        expect(blocks.length).to.eq(1);
        expect(blocks[0].id).to.eq('block1');
        expect(blocks[0].data.text).to.eq('Start <b>bold</b> and underlined');
      });
  });

  it('should simply set Caret to the end of the previous Block if Caret at the start of the Block but Blocks are not mergeable (target Bock is lack of merge() and conversionConfig). Also, should close the Toolbox.', function () {
    /**
     * Mock of tool without merge() method
     */
    class UnmergeableToolWithoutConversionConfig {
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
      public save(): void { }
    }

    cy.createEditor({
      tools: {
        code: UnmergeableToolWithoutConversionConfig,
      },
      data: {
        blocks: [
          {
            type: 'code',
            data: {},
          },
          {
            type: 'paragraph',
            data: {
              text: 'Second block',
            },
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .last()
      .click()
      .type('{home}')
      .type('{backspace}');

    cy.get('[data-cy=editorjs]')
      .find('[data-cy=unmergeable-tool]')
      .as('firstBlock');

    /**
     * Caret is set to the previous Block
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('@firstBlock').should(($div) => {
          expect($div[0].contains(range.startContainer)).to.be.true;
        });
      });
  });

  it('should simply set Caret to the end of the previous Block if Caret at the start of the Block but Blocks are not mergeable (target Bock is lack of merge() but has the conversionConfig). Also, should close the Toolbox.', function () {
    /**
     * Mock of tool without merge() method
     */
    class UnmergeableToolWithConversionConfig {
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
      public save(): { key: string } {
        return {
          key: 'value',
        };
      }

      /**
       * Mock of the conversionConfig
       */
      public static get conversionConfig(): ConversionConfig {
        return {
          export: 'key',
          import: 'key',
        };
      }
    }

    cy.createEditor({
      tools: {
        code: UnmergeableToolWithConversionConfig,
      },
      data: {
        blocks: [
          {
            type: 'code',
            data: {},
          },
          {
            type: 'paragraph',
            data: {
              text: 'Second block',
            },
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .last()
      .click()
      .type('{home}')
      .type('{backspace}');

    cy.get('[data-cy=editorjs]')
      .find('[data-cy=unmergeable-tool]')
      .as('firstBlock');

    /**
     * Caret is set to the previous Block
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('@firstBlock').should(($div) => {
          expect($div[0].contains(range.startContainer)).to.be.true;
        });
      });
  });

  describe('at the start of the first Block', function () {
    it('should do nothing if Block is not empty', function () {
      createEditorWithTextBlocks(['The only block. Not empty']);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .click()
        .type('{home}')
        .type('{backspace}');

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .should('have.length', 1)
        .should('have.text', 'The only block. Not empty');
    });
  });

  describe('Backspace □|abc', function () {
    /**
     * □|abc
     * Collapsed leading space is absent — first Backspace merges with Previous.
     */
    it('should merge with the previous block when the leading space is collapsed', function () {
      createPlaygroundCase(' abc');
      press(inText('abc', 0), 'Backspace');
      expectBlocks([
        'Previousabc',
        'Next',
      ]);
      expectCaret(0, 'Previousabc', 'Previous'.length);
    });
  });

  describe('Backspace □|abc□', function () {
    /**
     * □|abc□
     * Collapsed leading space is absent — first Backspace merges with Previous.
     */
    it('should merge with the previous block when the leading space is collapsed', function () {
      createPlaygroundCase(' abc ');
      press(inFirstChild(1), 'Backspace');
      expectBlocks([
        'Previousabc',
        'Next',
      ]);
      expectCaret(0, 'Previousabc', 'Previous'.length);
    });
  });

  describe('Backspace □|<br>□', function () {
    /**
     * □|<br>□
     * Visually empty single-line block — Backspace removes it entirely.
     */
    it('should remove the visually empty spaced soft-break block', function () {
      createPlaygroundCase(' <br> ');
      press(inFirstChild(0), 'Backspace');
      expectBlocks([
        'Previous',
        'Next',
      ]);
      expectCaret(0, 'Previous', 'Previous'.length);
    });
  });

  describe('Backspace |Next after □<br>□', function () {
    /**
     * □<br>□ / |Next
     * The middle block is visually empty — Backspace removes it entirely (like an empty block).
     */
    it('should remove the visually empty spaced soft-break block when Backspace is pressed at the start of Next', function () {
      createPlaygroundCase(' <br> ');

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .eq(2)
        .find('[contenteditable=true]')
        .click()
        .type('{moveToStart}{backspace}');

      expectBlocks([
        'Previous',
        'Next',
      ]);
      expectCaret(1, 'Next', 0);
    });
  });
});
