import Header from '@editorjs/header';
import NestedEditor, { NESTED_EDITOR_ID } from '../../support/utils/nestedEditorInstance';
import type { MenuConfig } from '@/types/tools';
import type EditorJS from '../../../../types/index';
import { createEditorWithTextBlocks } from '../../support/utils/createEditorWithTextBlocks';

describe('Inline Toolbar', () => {
  (['ltr', 'rtl'] as const).forEach((direction) => {
    [ [700, 350], [350, 700] ].forEach(([initialWidth, resizedWidth]) => {
      it(`should use the current content edge when reopening after a ${direction} holder resizes from ${initialWidth} to ${resizedWidth}`, {
        viewportWidth: 1000,
        viewportHeight: 800,
      }, () => {
        createEditorWithTextBlocks([ 'target' ], {
          i18n: { direction },
        });

        // Open before resizing to exercise geometry cached by an earlier selection.
        [initialWidth, resizedWidth].forEach((width) => {
          cy.document().then((document) => {
            document.getSelection().removeAllRanges();
          });
          cy.get('[data-cy=inline-toolbar] .ce-popover__container')
            .should('not.exist');

          cy.get('[data-cy=editorjs]')
            .invoke('css', 'width', `${width}px`)
            .find('.ce-paragraph')
            .invoke('css', 'text-align', 'right')
            .selectText('target');

          cy.get('[data-cy=inline-toolbar] .ce-popover__container')
            .should('be.visible')
            .should(($toolbar) => {
              const document = $toolbar[0].ownerDocument;
              const contentRect = document.querySelector('.ce-block__content').getBoundingClientRect();
              const toolbarRect = $toolbar[0].getBoundingClientRect();
              const selectionRect = document.getSelection().getRangeAt(0)
                .getBoundingClientRect();

              expect(document.defaultView.innerWidth).to.equal(1000);
              expect(selectionRect.left + toolbarRect.width).to.be.greaterThan(contentRect.right);
              expect(toolbarRect.right).to.be.closeTo(contentRect.right, 1);
            });
        });
      });
    });
  });

  it('should appear aligned with left coord of selection rect', () => {
    cy.createEditor({
      data: {
        blocks: [
          {
            type: 'paragraph',
            data: {
              text: 'First block text',
            },
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .selectText('block');

    cy.get('[data-cy="inline-toolbar"] .ce-popover__container')
      .should('be.visible')
      .then(($toolbar) => {
        const editorWindow = $toolbar.get(0).ownerDocument.defaultView;
        const selection = editorWindow.getSelection();

        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();

        expect($toolbar.offset().left).to.be.closeTo(rect.left, 1);
      });
  });

  it('should appear aligned with right side of text column when toolbar\'s width is not fit at right', () => {
    cy.createEditor({
      data: {
        blocks: [
          {
            type: 'paragraph',
            data: {
              text: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Donec a diam lectus. Sed sit amet ipsum mauris. Maecenas congue ligula ac quam viverra nec consectetur ante hendrerit. Donec et mollis dolor.',
            },
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .as('blockWrapper')
      .getLineWrapPositions()
      .then((lineWrapIndexes) => {
        const firstLineWrapIndex = lineWrapIndexes[0];

        /**
         * Select last 5 chars of the first line
         */
        cy.get('[data-cy=editorjs]')
          .find('.ce-paragraph')
          .selectTextByOffset([firstLineWrapIndex - 5, firstLineWrapIndex - 1]);
      });

    cy.get('[data-cy="inline-toolbar"] .ce-popover__container')
      .should('be.visible')
      .then(($toolbar) => {
        cy.get('@blockWrapper')
          .then(($blockWrapper) => {
            const blockWrapperRect = $blockWrapper.get(0).getBoundingClientRect();

            /**
             * Toolbar should be aligned with right side of text column
             */
            expect($toolbar.offset().left + $toolbar.width()).to.closeTo(blockWrapperRect.right, 10);
          });
      });
  });

  it('should be displayed in read-only mode if at least one inline tool of block supports it', () => {
    cy.createEditor({
      tools: {
        header: {
          class: Header,
          inlineToolbar: ['bold', 'testTool'],
        },
        testTool: {
          class: class {
            public static isInline = true;
            public static isReadOnlySupported = true;
            // eslint-disable-next-line jsdoc/require-jsdoc
            public render(): MenuConfig {
              return {
                title: 'Test Tool',
                name: 'test-tool',
                // eslint-disable-next-line @typescript-eslint/no-empty-function
                onActivate: () => {},
              };
            }
          },
        },
      },
      readOnly: true,
      data: {
        blocks: [
          {
            type: 'header',
            data: {
              text: 'First block text',
            },
          },
        ],
      },
    });

    /** Open Inline Toolbar */
    cy.get('[data-cy=editorjs]')
      .find('.ce-header')
      .selectText('block');

    cy.get('[data-cy=editorjs]')
      .get('[data-cy=inline-toolbar]')
      .get('.ce-popover--opened')
      .as('toolbar')
      .should('exist');

    cy.get('@toolbar')
      .get('.ce-popover-item')
      .should('have.length', 1)
      .should('have.attr', 'data-item-name', 'test-tool');
  });

  it('should not submit form nesting editor when inline tool clicked', () => {
    cy.createEditor({
      data: {
        blocks: [
          {
            type: 'paragraph',
            data: {
              text: 'Some text',
            },
          },
        ],
      },
    });

    const onSubmit = cy.stub();

    cy.document().then(doc => {
      const form = doc.createElement('form');

      form.onsubmit = onSubmit;
      doc.body.appendChild(form);

      /* Move editor to form */
      form.appendChild(doc.getElementById('editorjs'));

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .selectText('Some text');

      cy.get('[data-item-name=bold]')
        .click();

      expect(onSubmit).to.be.not.called;
    });
  });

  describe('Conversion toolbar', () => {
    it('should restore caret after converting of a block', () => {
      cy.createEditor({
        tools: {
          header: {
            class: Header,
          },
        },
        data: {
          blocks: [
            {
              type: 'paragraph',
              data: {
                text: 'Some text',
              },
            },
          ],
        },
      });

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .selectText('Some text');

      cy.get('[data-item-name=convert-to]')
        .click();

      cy.get('[data-cy=editorjs]')
        .get('.ce-inline-toolbar')
        .find('.ce-popover-item[data-item-name=header]')
        .click();

      cy.get('[data-cy=editorjs]')
        .find('.ce-header')
        .should('have.text', 'Some text');

      cy.window()
        .then((window) => {
          const selection = window.getSelection();

          expect(selection.rangeCount).to.be.equal(1);

          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-header')
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
            });
        });
    });

    it('should not show the convert-to item when it is not in the tool inlineToolbar list', () => {
      cy.createEditor({
        tools: {
          header: {
            class: Header,
            inlineToolbar: ['bold', 'link'],
          },
        },
        data: {
          blocks: [
            {
              type: 'header',
              data: {
                text: 'Some text',
              },
            },
          ],
        },
      });

      cy.get('[data-cy=editorjs]')
        .find('.ce-header')
        .selectText('Some text');

      cy.get('[data-cy="inline-toolbar"] .ce-popover__container')
        .should('be.visible');

      cy.get('[data-item-name=bold]')
        .should('exist');

      cy.get('[data-item-name=link]')
        .should('exist');

      cy.get('[data-cy=editorjs]')
        .get('[data-item-name=convert-to]')
        .should('not.exist');
    });

    it('should show the convert-to item when it is in the tool inlineToolbar list', () => {
      cy.createEditor({
        tools: {
          header: {
            class: Header,
            inlineToolbar: ['convertTo', 'bold'],
          },
        },
        data: {
          blocks: [
            {
              type: 'header',
              data: {
                text: 'Some text',
              },
            },
          ],
        },
      });

      cy.get('[data-cy=editorjs]')
        .find('.ce-header')
        .selectText('Some text');

      cy.get('[data-cy=editorjs]')
        .get('[data-item-name=convert-to]')
        .should('exist');
    });
  });

  describe('Conversion toolbar without convertible tools', () => {
    it('should not show the convert-to item when there are no tools to convert to', () => {
      /**
       * Only the default paragraph tool is available,
       * so the current block cannot be converted to anything
       */
      cy.createEditor({
        data: {
          blocks: [
            {
              type: 'paragraph',
              data: {
                text: 'Some text',
              },
            },
          ],
        },
      });

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .selectText('Some text');

      /** Inline Toolbar should be opened with the usual inline tools */
      cy.get('[data-cy="inline-toolbar"] .ce-popover__container')
        .should('be.visible');

      cy.get('[data-cy=editorjs]')
        .get('[data-item-name=convert-to]')
        .should('not.exist');
    });
  });

  describe('Nested Editor instance inline toolbar', () => {
    it('should not close inline toolbar of the nested Editor instance when clicking within that toolbar', () => {
      cy.createEditor({
        tools: {
          nestedEditor: {
            class: NestedEditor,
          },
        },
        data: {
          blocks: [
            {
              type: 'paragraph',
              data: {
                text: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
              },
            },
            {
              type: 'nestedEditor',
              data: {
                text: 'Nunc pellentesque, tortor nec luctus venenatis',
              },
            },
          ],
        },
      });

      cy.get(`[data-cy=${NESTED_EDITOR_ID}]`)
        .find('.ce-paragraph')
        .selectText('tortor nec luctus');

      cy.get(`[data-cy=${NESTED_EDITOR_ID}]`)
        .find('[data-item-name=link]')
        .click();

      // `wait()` function below is required. without it the test will always pass
      // because cypress types the text in the field without delay, while we need some delay (just like user)
      // to test the actual case that nested editor inline toolbar is still visible and not closed

      cy.get(`[data-cy=${NESTED_EDITOR_ID}]`)
        .find('.ce-inline-tool-input')
        .click()
        .wait(100)
        .type('https://editorjs.io');

      cy.get(`[data-cy=${NESTED_EDITOR_ID}]`)
        .find('.ce-popover__container')
        .then(($toolbar) => {
          expect($toolbar).to.be.visible;
        });
    });
  });

  describe('Shortcuts', () => {
    const paragraph = (text: string): { blocks: { type: string; data: { text: string } }[] } => ({
      blocks: [
        {
          type: 'paragraph',
          data: { text },
        },
      ],
    });

    /**
     * Creates one more Editor on the page, in its own holder
     *
     * @param text - text of the only paragraph
     */
    const createSecondEditor = (text: string): void => {
      cy.window().then((window) => {
        const holder = window.document.createElement('div');

        holder.dataset.cy = 'second-editorjs';
        window.document.body.appendChild(holder);

        const editor = new window.EditorJS({
          holder,
          data: paragraph(text),
        });

        return editor.isReady;
      });
    };

    it('should apply an inline tool by shortcut in each Editor on the page', () => {
      cy.createEditor({ data: paragraph('First editor text') });
      createSecondEditor('Second editor text');

      /** Select the text and wait for the Inline Toolbar of the first Editor, so it registers its shortcuts first */
      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .click()
        .type('{selectall}')
        .wait(200)
        .type('{cmd}b');

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph b')
        .should('have.text', 'First editor text');

      cy.get('[data-cy=second-editorjs]')
        .find('.ce-paragraph')
        .click()
        .type('{selectall}')
        .wait(200)
        .type('{cmd}b');

      cy.get('[data-cy=second-editorjs]')
        .find('.ce-paragraph b')
        .should('have.text', 'Second editor text');

      /** The shortcut pressed in the second Editor must not format the first one again */
      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph b')
        .should('have.length', 1);
    });

    it('should apply an inline tool by shortcut in an Editor created after another one was destroyed', () => {
      cy.createEditor({ data: paragraph('First editor text') })
        .as('firstEditor');

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .click()
        .type('{selectall}')
        .wait(200)
        .type('{cmd}b');

      cy.get('@firstEditor').then((editor) => {
        (editor as unknown as EditorJS).destroy();
      });

      createSecondEditor('Second editor text');

      cy.get('[data-cy=second-editorjs]')
        .find('.ce-paragraph')
        .click()
        .type('{selectall}')
        .wait(200)
        .type('{cmd}b');

      cy.get('[data-cy=second-editorjs]')
        .find('.ce-paragraph b')
        .should('have.text', 'Second editor text');
    });

    it('should remove shortcut listeners from the document when the Editor is destroyed', () => {
      /**
       * Keydown listeners that are bound to the document at the moment
       */
      const keydownListeners = new Set<EventListenerOrEventListenerObject>();

      cy.window().then((window) => {
        const { document } = window;
        const addEventListener = document.addEventListener.bind(document);
        const removeEventListener = document.removeEventListener.bind(document);

        cy.stub(document, 'addEventListener').callsFake((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
          if (type === 'keydown') {
            keydownListeners.add(listener);
          }

          addEventListener(type, listener, options);
        });

        cy.stub(document, 'removeEventListener').callsFake((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
          if (type === 'keydown') {
            keydownListeners.delete(listener);
          }

          removeEventListener(type, listener, options);
        });
      });

      cy.createEditor({ data: paragraph('First editor text') })
        .as('firstEditor');

      let listenersBeforeShortcuts = 0;

      cy.get('@firstEditor').then(() => {
        listenersBeforeShortcuts = keydownListeners.size;
      });

      /** Inline Tools shortcuts are registered when the Inline Toolbar opens */
      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .click()
        .type('{selectall}')
        .wait(200)
        .type('{cmd}b');

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph b')
        .should('have.text', 'First editor text');

      cy.get('@firstEditor').then((editor) => {
        expect(keydownListeners.size).to.be.greaterThan(listenersBeforeShortcuts);

        (editor as unknown as EditorJS).destroy();

        expect(keydownListeners.size).to.eq(0);
      });
    });
  });
});
