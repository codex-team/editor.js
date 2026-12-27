import NativeInputTool from '../../../fixtures/tools/NativeInputTool';
import PasteConfigFalseTool from '../../../fixtures/tools/PasteConfigFalseTool';
import { createEditorWithBlock, expectBlocks } from '../../../support/utils/paste';

/**
 * Dispatch a paste event and check that the editor did not prevent the browser behaviour
 * @param $el - element to paste to
 */
function expectPasteLeftToBrowser($el: ArrayLike<HTMLElement>): void {
  const pasteEvent = Object.assign(new Event('paste', {
    bubbles: true,
    cancelable: true,
  }), {
    clipboardData: {
      types: [ 'text/plain' ],
      /**
       * @param type - clipboard MIME type
       */
      getData: (type: string): string => {
        return type === 'text/plain' ? 'from clipboard' : '';
      },
    },
  });

  $el[0].dispatchEvent(pasteEvent);

  expect(pasteEvent.defaultPrevented).to.eq(false);
}

describe('Paste: Editor does not handle paste', function () {
  context('Target is not inside a Block', function () {
    it('should leave paste on the editor holder to the browser', function () {
      createEditorWithBlock('paragraph', { text: 'Keep' });

      cy.get('[data-cy=editorjs]')
        .then(expectPasteLeftToBrowser);

      expectBlocks([ 'Keep' ]);
    });
  });

  context('Native input', function () {
    it('should leave paste in a native input to the browser', function () {
      createEditorWithBlock('nativeInput', {}, { nativeInput: NativeInputTool });

      cy.get('[data-cy=native-input-tool]')
        .click()
        .then(expectPasteLeftToBrowser);

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .should('have.length', 1);
    });
  });

  context('Drag-n-drop to a native input', function () {
    it('should leave text dropped to a native input to the browser', function () {
      /**
       * Create the textarea in the editor window. A Tool imported by the spec
       * would allocate it in another document, and Block lookup on dragover would fail
       */
      cy.window().then((win) => {
        const NativeInputInEditorWindow = class {
          /**
           * Render a textarea
           */
          public render(): HTMLElement {
            const input = win.document.createElement('textarea');

            input.dataset.cy = 'native-input-tool';

            return input;
          }

          /**
           * Save the textarea value
           * @param element - rendered textarea
           */
          public save(element: HTMLElement): { text: string } {
            return {
              text: (element as HTMLTextAreaElement).value,
            };
          }
        };

        cy.createEditor({
          tools: {
            nativeInput: NativeInputInEditorWindow,
          },
          data: {
            blocks: [ {
              type: 'nativeInput',
              data: {},
            } ],
          },
        });
      });

      /**
       * Browser inserts the dropped text only if none of these events is prevented
       */
      cy.get('[data-cy=native-input-tool]')
        .then(($input) => {
          const input = $input[0] as HTMLTextAreaElement;
          const view = input.ownerDocument.defaultView as Window;
          const dataTransfer = new view.DataTransfer();
          const rect = input.getBoundingClientRect();

          input.value = 'hello world from textarea';
          dataTransfer.setData('text/plain', 'dropped');
          dataTransfer.setData('text/html', '<b>dropped</b>');

          const dragOver = new view.DragEvent('dragover', {
            bubbles: true,
            cancelable: true,
            clientX: rect.left + 12,
            clientY: rect.top + 16,
            dataTransfer,
          });

          input.dispatchEvent(dragOver);

          return dragOver.defaultPrevented;
        })
        .should('eq', false);

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .should('not.have.class', 'ce-block--drop-target');

      cy.get('[data-cy=native-input-tool]')
        .should('be.focused')
        .should(($input) => {
          const input = $input[0] as HTMLTextAreaElement;

          expect(input.selectionStart).to.eq(input.selectionEnd);
          expect(input.selectionStart).to.be.lessThan(input.value.length);
        });

      cy.get('[data-cy=native-input-tool]')
        .then(($input) => {
          const view = $input[0].ownerDocument.defaultView as Window;
          const dataTransfer = new view.DataTransfer();

          dataTransfer.setData('text/plain', 'dropped');
          dataTransfer.setData('text/html', '<b>dropped</b>');

          const drop = new view.DragEvent('drop', {
            bubbles: true,
            cancelable: true,
            dataTransfer,
          });

          $input[0].dispatchEvent(drop);

          return drop.defaultPrevented;
        })
        .should('eq', false);

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .should('have.length', 1);
    });

    it('should not set selection on a native input that cannot select text', function () {
      cy.window().then((win) => {
        const NumberInputInEditorWindow = class {
          /**
           * Render a number input
           */
          public render(): HTMLElement {
            const input = win.document.createElement('input');

            input.type = 'number';
            input.dataset.cy = 'native-number-tool';

            return input;
          }

          /**
           * Save the number input value
           * @param element - rendered input
           */
          public save(element: HTMLElement): { text: string } {
            return {
              text: (element as HTMLInputElement).value,
            };
          }
        };

        cy.createEditor({
          tools: {
            nativeNumber: NumberInputInEditorWindow,
          },
          data: {
            blocks: [ {
              type: 'nativeNumber',
              data: {},
            } ],
          },
        });
      });

      cy.get('[data-cy=native-number-tool]')
        .then(($input) => {
          const input = $input[0] as HTMLInputElement;
          const view = input.ownerDocument.defaultView as Window;
          const dataTransfer = new view.DataTransfer();
          const rect = input.getBoundingClientRect();

          dataTransfer.setData('text/plain', 'dropped');

          const dragOver = new view.DragEvent('dragover', {
            bubbles: true,
            cancelable: true,
            clientX: rect.left + 8,
            clientY: rect.top + 8,
            dataTransfer,
          });

          input.dispatchEvent(dragOver);

          return dragOver.defaultPrevented;
        })
        .should('eq', false);
    });

    it('should not change the Block or its fields when text is dropped beside a native input', function () {
      /**
       * Create the Tool in the editor window. A Tool imported by the spec
       * would allocate it in another document, and Block lookup on drop would fail
       */
      cy.window().then((win) => {
        const NativeFieldsInEditorWindow = class {
          /**
           * Render two textareas with padding around them, so a drop can miss both fields
           */
          public render(): HTMLElement {
            const wrapper = win.document.createElement('div');

            wrapper.dataset.cy = 'native-fields-tool';
            wrapper.style.padding = '30px';

            const first = win.document.createElement('textarea');
            const second = win.document.createElement('textarea');

            first.dataset.cy = 'native-field-0';
            second.dataset.cy = 'native-field-1';
            first.value = 'One';
            second.value = 'Two';
            wrapper.append(first, second);

            return wrapper;
          }

          /**
           * Save the textarea values
           * @param element - rendered wrapper
           */
          public save(element: HTMLElement): { text: string } {
            const inputs = element.querySelectorAll('textarea');

            return {
              text: Array.from(inputs).map((input) => input.value)
                .join(''),
            };
          }
        };

        cy.createEditor({
          tools: {
            nativeFields: NativeFieldsInEditorWindow,
          },
          data: {
            blocks: [ {
              type: 'nativeFields',
              data: {},
            } ],
          },
        });
      });

      /**
       * Drop on the padding, not on either textarea. Paragraphs used to land in the Tool markup
       */
      cy.get('[data-cy=native-fields-tool]')
        .then(($wrapper) => {
          const wrapper = $wrapper[0];
          const view = wrapper.ownerDocument.defaultView as Window;
          const dataTransfer = new view.DataTransfer();
          const rect = wrapper.getBoundingClientRect();

          dataTransfer.setData('text/plain', 'A\nB');
          dataTransfer.setData('text/html', '<p>A</p><p>B</p>');

          const dragOver = new view.DragEvent('dragover', {
            bubbles: true,
            cancelable: true,
            clientX: rect.left + 8,
            clientY: rect.top + 8,
            dataTransfer,
          });

          wrapper.dispatchEvent(dragOver);

          return dragOver.defaultPrevented;
        })
        .should('eq', false);

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .should('not.have.class', 'ce-block--drop-target');

      cy.get('[data-cy=native-fields-tool]')
        .then(($wrapper) => {
          const wrapper = $wrapper[0];
          const view = wrapper.ownerDocument.defaultView as Window;
          const dataTransfer = new view.DataTransfer();
          const rect = wrapper.getBoundingClientRect();

          dataTransfer.setData('text/plain', 'A\nB');
          dataTransfer.setData('text/html', '<p>A</p><p>B</p>');

          wrapper.dispatchEvent(new view.DragEvent('drop', {
            bubbles: true,
            cancelable: true,
            clientX: rect.left + 8,
            clientY: rect.top + 8,
            dataTransfer,
          }));
        });

      cy.get('[data-cy=native-field-0]')
        .should('have.value', 'One');

      cy.get('[data-cy=native-field-1]')
        .should('have.value', 'Two');

      cy.get('[data-cy=native-fields-tool]')
        .children()
        .should('have.length', 2);

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .should('have.length', 1);
    });
  });

  context('Read-only mode', function () {
    it('should leave paste in read-only mode to the browser', function () {
      cy.createEditor({
        readOnly: true,
        data: {
          blocks: [ {
            type: 'paragraph',
            data: { text: 'Keep' },
          } ],
        },
      });

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .click()
        .then(expectPasteLeftToBrowser);

      expectBlocks([ 'Keep' ]);
    });
  });

  context('Current Tool pasteConfig: false', function () {
    it('should leave paste to the browser when the current Tool disables paste handling', function () {
      createEditorWithBlock('pasteConfigFalse', {}, { pasteConfigFalse: PasteConfigFalseTool });

      cy.get('[data-cy=paste-config-false-tool]')
        .click()
        .then(expectPasteLeftToBrowser);

      expectBlocks([ '' ]);
    });
  });
});
