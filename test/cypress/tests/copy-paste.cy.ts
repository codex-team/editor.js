import Header from '@editorjs/header';
import Image from '@editorjs/simple-image';
import * as _ from '../../../src/components/utils';
import type { BlockTool, BlockToolData, OutputData, PasteEvent } from '../../../types';
import $ from '../../../src/components/dom';
import type EditorJS from '../../../types/index';


describe('Copy pasting from Editor', function () {
  context('pasting', function () {
    it('should place the caret at the end after delayed multi-block paste', function () {
      const callbacks: IdleRequestCallback[] = [];
      let pasteCallCount = 0;

      /** Tool fixture that applies pasted text in an animation frame */
      class AsyncPasteParagraph implements BlockTool {
        private element: HTMLElement | null = null;

        /**
         * Render an editable paragraph
         */
        public render(): HTMLElement {
          this.element = $.make('div', 'ce-paragraph');
          this.element.classList.add('cdx-block');
          this.element.contentEditable = 'true';

          return this.element;
        }

        /**
         * Apply pasted text asynchronously, as tools can do
         *
         * @param event - pasted content event
         */
        public onPaste(event: PasteEvent): Promise<void> {
          pasteCallCount++;

          if (!('data' in event.detail) || typeof event.detail.data === 'string') {
            return Promise.resolve();
          }

          const { data } = event.detail;

          return new Promise((resolve) => {
            window.requestAnimationFrame(() => {
              expect(pasteCallCount).to.eq(2);

              if (this.element) {
                this.element.textContent = data.textContent ?? '';
              }

              resolve();
            });
          });
        }

        /**
         * Save paragraph text
         *
         * @param blockContent - rendered paragraph content
         */
        public save(blockContent: HTMLElement): BlockToolData {
          return { text: blockContent.textContent ?? '' };
        }
      }

      cy.createEditor({
        tools: {
          paragraph: AsyncPasteParagraph,
        },
      });
      cy.window().then((window) => {
        cy.stub(window, 'requestIdleCallback').callsFake((callback: IdleRequestCallback) => {
          callbacks.push(callback);

          return callbacks.length;
        });
      });

      cy.get('[data-cy=editorjs] div.ce-block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/plain': 'First block\n\nSecond block',
        });

      cy.then(() => {
        callbacks.forEach(callback => callback({
          didTimeout: false,
          timeRemaining: () => 50,
        }));

        expect(pasteCallCount).to.eq(2);
      });

      cy.get('[data-cy=editorjs] div.ce-paragraph')
        .last()
        .should('have.text', 'Second block');
      cy.window().should((window) => {
        const selection = window.getSelection();

        expect(selection.anchorNode.textContent).to.eq('Second block');
        expect(selection.anchorOffset).to.eq('Second block'.length);
      });
    });

    it('should place the caret at the end after single-block paste', function () {
      cy.createEditor({
        data: {
          blocks: [
            {
              type: 'paragraph',
              data: {
                text: 'abc',
              },
            },
          ],
        },
        tools: {
          header: Header,
        },
      });

      cy.get('[data-cy=editorjs] div.ce-block')
        .first()
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/html': '<h2>Title</h2>',
        });

      cy.get('[data-cy=editorjs] h2.ce-header')
        .should('have.text', 'Title');

      cy.window().should((window) => {
        const selection = window.getSelection();

        expect(selection?.anchorNode?.textContent).to.eq('Title');
        expect(selection?.anchorOffset).to.eq('Title'.length);
      });
    });

    it('should place the caret at the end after inline paste with nested formatting', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .type('Text ')
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/html': '<p>Some <b>bold <i>and italic</i></b></p>',
        });

      cy.get('[data-cy=editorjs] div.ce-paragraph')
        .should('contain.html', 'Some <b>bold <i>and italic</i></b>');

      cy.window().should((window) => {
        const selection = window.getSelection();

        expect(selection?.anchorNode?.textContent).to.eq('and italic');
        expect(selection?.anchorOffset).to.eq('and italic'.length);
      });
    });

    it('should place the caret at the end after inline paste that ends with an empty tag', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .type('Text ')
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/html': '<p>Some text<b></b></p>',
        });

      cy.get('[data-cy=editorjs] div.ce-paragraph')
        .should('contain.html', 'Some text<b></b>')
        .then(($paragraph) => {
          const paragraph = $paragraph[0];
          const selection = paragraph.ownerDocument.getSelection();

          expect(selection?.anchorNode).to.eq(paragraph);
          /** The caret is right after the empty tag, a browser can leave an empty text node behind it */
          expect(paragraph.childNodes[(selection?.anchorOffset ?? 0) - 1]?.nodeName).to.eq('B');
        });
    });

    [
      '<span contenteditable="false">@user</span>',
      '<textarea>text</textarea>',
    ].forEach((element) => {
      it(`should place the caret after ${element} at the end of inline paste`, function () {
        /** Minimal Inline Tool that keeps non-editable elements and textareas */
        class Mention {
          public static isInline = true;

          /**
           * Sanitize rules of the tool
           */
          public static get sanitize(): Record<string, Record<string, boolean>> {
            return {
              span: { contenteditable: true },
              textarea: {},
            };
          }

          /** render is required for correct implementation of the InlineTool class */
          public render(): HTMLElement {
            return document.createElement('button');
          }

          /** surround is required for correct implementation of the InlineTool class */
          // eslint-disable-next-line @typescript-eslint/no-empty-function
          public surround(): void { }

          /** checkState is required for correct implementation of the InlineTool class */
          public checkState(): boolean {
            return false;
          }
        }

        cy.createEditor({
          tools: {
            mention: Mention,
          },
        });

        cy.get('[data-cy=editorjs]')
          .get('div.ce-block')
          .click()
          .type('Text ')
          .paste({
            // eslint-disable-next-line @typescript-eslint/naming-convention
            'text/html': `<p><b>Hello ${element}</b></p>`,
          });

        cy.get('[data-cy=editorjs] div.ce-paragraph b')
          .should('contain.text', 'Hello')
          .then(($bold) => {
            const bold = $bold[0];
            const selection = bold.ownerDocument.getSelection();

            expect(selection?.anchorNode).to.eq(bold);
            expect(selection?.anchorOffset).to.eq(bold.childNodes.length);
          });
      });
    });

    it('should paste plain text', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .as('block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/plain': 'Some plain text',
        });

      cy.get('@block').should('contain', 'Some plain text');
    });

    it('should paste inline html data', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .as('block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/html': '<p><b>Some text</b></p>',
        });

      cy.get('@block').should('contain.html', '<b>Some text</b>');
    });

    it('should paste several blocks if plain text contains new lines', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/plain': 'First block\n\nSecond block',
        });

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .then(blocks => {
          expect(blocks[0].textContent).to.eq('First block');
          expect(blocks[1].textContent).to.eq('Second block');
        });
    });

    it('should paste several blocks if html contains several paragraphs', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/html': '<p>First block</p><p>Second block</p>',
        });

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .then(blocks => {
          expect(blocks[0].textContent).to.eq('First block');
          expect(blocks[1].textContent).to.eq('Second block');
        });
    });

    it('should paste using custom data type', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'application/x-editor-js': JSON.stringify([
            {
              tool: 'paragraph',
              data: {
                text: 'First block',
              },
            },
            {
              tool: 'paragraph',
              data: {
                text: 'Second block',
              },
            },
          ]),
        });

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .then(blocks => {
          expect(blocks[0].textContent).to.eq('First block');
          expect(blocks[1].textContent).to.eq('Second block');
        });
    });

    it('should parse block tags', function () {
      cy.createEditor({
        tools: {
          header: Header,
        },
      }).as('editorInstance');

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/html': '<h2>First block</h2><p>Second block</p>',
        });

      /**
       * Check inserted blocks
       */
      cy.get('[data-cy=editorjs]')
        .get('h2.ce-header')
        .should('contain', 'First block');

      cy.get('[data-cy=editorjs]')
        .get('div.ce-paragraph')
        .should('contain', 'Second block');

      /**
       * Check saved data as well
       */
      cy.get<EditorJS>('@editorInstance')
        .then(async (editor) => {
          cy.wrap<OutputData>(await editor.save())
            .then((data) => {
              /**
               * <h2> has been correctly saved
               */
              expect(data.blocks[0].type).to.eq('header');
              expect(data.blocks[0].data.text).to.eq('First block');
              expect(data.blocks[0].data.level).to.eq(2);

              /**
               * <p> has been correctly saved
               */
              expect(data.blocks[1].type).to.eq('paragraph');
              expect(data.blocks[1].data.text).to.eq('Second block');
            });
        });
    });

    it('should respect filter function in tag-based paste config', function () {
      /**
       * Tool that handles only DIVs marked with a specific class
       * via a filter function in its pasteConfig.tags entry.
       */
      class FilteredDivTool implements BlockTool {
        public static pasteConfig = {
          tags: [
            // eslint-disable-next-line @typescript-eslint/naming-convention
            { DIV: (el: Element): boolean => el.classList.contains('accept') },
          ],
        };

        private data: BlockToolData = { text: '' };
        private element: HTMLElement | null = null;

        /**
         * Receive matched element on paste. Update both data and the
         * rendered element so the text shows up after the asynchronous
         * onPaste callback fires (render runs once at block creation).
         */
        public onPaste(event: CustomEvent<{ data: HTMLElement }>): void {
          this.data = { text: event.detail.data.textContent || '' };
          if (this.element) {
            this.element.textContent = this.data.text as string;
          }
        }

        /**
         * Render block
         */
        public render(): HTMLElement {
          this.element = $.make('div', 'ce-filtered-div');

          this.element.textContent = (this.data.text as string) || '';

          return this.element;
        }

        /**
         * Save block content
         */
        public save(blockContent: HTMLElement): BlockToolData {
          return { text: blockContent.textContent || '' };
        }
      }

      cy.createEditor({
        tools: {
          filteredDiv: FilteredDivTool,
        },
      }).as('editorInstance');

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/html': '<div class="accept">Accepted</div><div class="reject">Rejected</div>',
        });

      /**
       * Accepted div is rendered with FilteredDivTool's class
       */
      cy.get('[data-cy=editorjs]')
        .get('div.ce-filtered-div')
        .should('contain', 'Accepted');

      /**
       * Rejected div falls back to the default paragraph
       */
      cy.get('[data-cy=editorjs]')
        .get('div.ce-paragraph')
        .should('contain', 'Rejected');

      /**
       * Saved data reflects the same split
       */
      cy.get<EditorJS>('@editorInstance')
        .then(async (editor) => {
          cy.wrap<OutputData>(await editor.save())
            .then((data) => {
              expect(data.blocks[0].type).to.eq('filteredDiv');
              expect(data.blocks[1].type).to.eq('paragraph');
            });
        });
    });

    /**
     * @see https://github.com/codex-team/editor.js/issues/2501
     */
    it('should keep attributes allowed by every inline tool on paste when several tools use the same tag', function () {
      /**
       * Creates a minimal Inline Tool allowing the passed attributes on <span>
       * @param attributes - attributes the tool allows on <span>
       */
      const createSpanTool = (attributes: string[]): unknown => {
        return class {
          public static isInline = true;

          /**
           * Sanitize rules of the tool
           */
          public static get sanitize(): Record<string, Record<string, boolean>> {
            return {
              span: Object.fromEntries(attributes.map((attribute) => [attribute, true])),
            };
          }

          /** render is required for correct implementation of the InlineTool class */
          public render(): HTMLElement {
            return document.createElement('button');
          }

          /** surround is required for correct implementation of the InlineTool class */
          // eslint-disable-next-line @typescript-eslint/no-empty-function
          public surround(): void { }

          /** checkState is required for correct implementation of the InlineTool class */
          public checkState(): boolean {
            return false;
          }
        };
      };

      cy.createEditor({
        tools: {
          font: createSpanTool(['class', 'data-font-setting']),
          fontSize: createSpanTool(['class', 'data-font-size-setting']),
        },
      }).as('editorInstance');

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/html': '<p><span class="font" data-font-setting="serif">font</span> and <span class="size" data-font-size-setting="12">size</span></p>',
        });

      cy.get<EditorJS>('@editorInstance')
        .then(async (editor) => {
          cy.wrap<OutputData>(await editor.save())
            .then((data) => {
              expect(data.blocks[0].data.text).to.eq('<span class="font" data-font-setting="serif">font</span> and <span class="size" data-font-size-setting="12">size</span>');
            });
        });
    });

    it('should parse pattern', function () {
      cy.createEditor({
        tools: {
          image: Image,
        },
      });

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/plain': 'https://codex.so/public/app/img/external/codex2x.png',
        });

      cy.get('[data-cy=editorjs]')
        // In Edge test are performed slower, so we need to increase timeout to wait until image is loaded on the page
        .get('img', { timeout: 10000 })
        .should('have.attr', 'src', 'https://codex.so/public/app/img/external/codex2x.png');
    });

    it('should not prevent default behaviour if block\'s paste config equals false', function () {
      const onPasteStub = cy.stub().as('onPaste');

      /**
       * Tool with disabled preventing default behavior of onPaste event
       */
      class BlockToolWithPasteHandler implements BlockTool {
        public static pasteConfig = false;

        /**
         * Render block
         */
        public render(): HTMLElement {
          const block = $.make('div', 'ce-block-with-disabled-prevent-default', {
            contentEditable: 'true',
          });

          block.addEventListener('paste', onPasteStub);

          return block;
        }

        /**
         * Save data method
         */
        public save(): BlockToolData {
          return {};
        }
      }

      cy.createEditor({
        tools: {
          blockToolWithPasteHandler: BlockToolWithPasteHandler,
        },
      })
        .as('editorInstanceWithBlockToolWithPasteHandler');

      cy.get('@editorInstanceWithBlockToolWithPasteHandler')
        .render({
          blocks: [
            {
              type: 'blockToolWithPasteHandler',
              data: {},
            },
          ],
        })
        .wait(100);

      cy.get('@editorInstanceWithBlockToolWithPasteHandler')
        .get('div.ce-block-with-disabled-prevent-default')
        .click()
        .paste({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          'text/plain': 'Hello',
        });

      cy.get('@onPaste')
        .should('have.been.calledWithMatch', {
          defaultPrevented: false,
        });
    });
  });

  context('copying', function () {
    it('should copy inline fragment', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .type('Some text{selectall}')
        .copy()
        .then(clipboardData => {
          /**
           * As no blocks selected, clipboard data will be empty as will be handled by browser
           */
          expect(clipboardData).to.be.empty;
        });
    });

    it('should copy several blocks', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .type('First block{enter}');

      cy.get('[data-cy=editorjs')
        .get('div.ce-block')
        .next()
        .type('Second block')
        .type('{movetostart}')
        .trigger('keydown', {
          shiftKey: true,
          keyCode: _.keyCodes.UP,
        })
        .copy()
        .then(clipboardData => {
          expect(clipboardData['text/html']).to.match(/<p>First block(<br>)?<\/p><p>Second block(<br>)?<\/p>/);
          expect(clipboardData['text/plain']).to.eq(`First block\n\nSecond block`);

          /**
           * Need to wait for custom data as it is set asynchronously
           */
          cy.wait(0).then(function () {
            expect(clipboardData['application/x-editor-js']).not.to.be.undefined;

            const data = JSON.parse(clipboardData['application/x-editor-js']);

            expect(data[0].tool).to.eq('paragraph');
            expect(data[0].data.text).to.match(/First block(<br>)?/);
            expect(data[1].tool).to.eq('paragraph');
            expect(data[1].data.text).to.match(/Second block(<br>)?/);
          });
        });
    });
  });

  context('cutting', function () {
    it('should cut inline fragment', function () {
      cy.createEditor({});

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .click()
        .type('Some text{selectall}')
        .cut()
        .then(clipboardData => {
          /**
           * As no blocks selected, clipboard data will be empty as will be handled by browser
           */
          expect(clipboardData).to.be.empty;
        });
    });

    it('should cut several blocks', function () {
      cy.createEditor({
        data: {
          blocks: [
            {
              type: 'paragraph',
              data: { text: 'First block' },
            },
            {
              type: 'paragraph',
              data: { text: 'Second block' },
            },
          ],
        },
      });

      cy.get('[data-cy=editorjs')
        .get('div.ce-block')
        .last()
        .click()
        .type('{movetostart}')
        .trigger('keydown', {
          shiftKey: true,
          keyCode: _.keyCodes.UP,
        })
        .cut()
        .then(clipboardData => {
          expect(clipboardData['text/html']).to.match(/<p>First block(<br>)?<\/p><p>Second block(<br>)?<\/p>/);
          expect(clipboardData['text/plain']).to.eq(`First block\n\nSecond block`);

          /**
           * Need to wait for custom data as it is set asynchronously
           */
          cy.wait(0).then(function () {
            expect(clipboardData['application/x-editor-js']).not.to.be.undefined;

            const data = JSON.parse(clipboardData['application/x-editor-js']);

            expect(data[0].tool).to.eq('paragraph');
            expect(data[0].data.text).to.match(/First block(<br>)?/);
            expect(data[1].tool).to.eq('paragraph');
            expect(data[1].data.text).to.match(/Second block(<br>)?/);
          });
        });

      cy.get('[data-cy=editorjs]')
        .should('not.contain', 'First block')
        .should('not.contain', 'Second block');
    });

    it('should cut lots of blocks', function () {
      const numberOfBlocks = 50;
      const blocks = [];

      for (let i = 0; i < numberOfBlocks; i++) {
        blocks.push({
          type: 'paragraph',
          data: {
            text: `Block ${i}`,
          },
        });
      }

      cy.createEditor({
        data: {
          blocks,
        },
      });

      cy.get('[data-cy=editorjs]')
        .get('div.ce-block')
        .first()
        .click()
        .type('{ctrl+A}')
        .type('{ctrl+A}')
        .cut()
        .then((clipboardData) => {
          /**
           * Need to wait for custom data as it is set asynchronously
           */
          cy.wait(0).then(function () {
            expect(clipboardData['application/x-editor-js']).not.to.be.undefined;

            const data = JSON.parse(clipboardData['application/x-editor-js']);

            expect(data.length).to.eq(numberOfBlocks);
          });
        });
    });
  });
});
