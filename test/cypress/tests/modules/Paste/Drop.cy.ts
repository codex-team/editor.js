import Header from '@editorjs/header';
import FileTool from '../../../fixtures/tools/FileTool';
import { createEditorWithBlock } from '../../../support/utils/paste';

describe('Paste: Drop', function () {
  it('should not show the drop line under a non-empty Block that will receive the text', function () {
    cy.createEditor({});

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .click()
      .type('111{enter}222');

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .eq(1)
      .then(($paragraph) => {
        const paragraph = $paragraph[0];
        const view = paragraph.ownerDocument.defaultView as Window;
        const dataTransfer = new view.DataTransfer();
        const rect = paragraph.getBoundingClientRect();

        dataTransfer.setData('text/plain', '111');
        dataTransfer.setData('text/html', '111');

        const dragOver = new view.DragEvent('dragover', {
          bubbles: true,
          cancelable: true,
          clientX: rect.left + 8,
          clientY: rect.top + 8,
          dataTransfer,
        });

        paragraph.dispatchEvent(dragOver);

        return dragOver.defaultPrevented;
      })
      .should('eq', false);

    cy.get('[data-cy=editorjs]')
      .find('.ce-block')
      .eq(1)
      .should('not.have.class', 'ce-block--drop-target');

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .eq(1)
      .then(($paragraph) => {
        const paragraph = $paragraph[0];
        const view = paragraph.ownerDocument.defaultView as Window;
        const dataTransfer = new view.DataTransfer();

        dataTransfer.setData('text/plain', '111');
        dataTransfer.setData('text/html', '111');

        paragraph.dispatchEvent(new view.DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer,
        }));
      });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .eq(1)
      .should('have.text', '222111');
  });

  it('should insert text moved to the right in the same Block at the pointer', function () {
    createEditorWithBlock('paragraph', { text: 'Hello World foo bar' });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .click()
      .then(($paragraph) => {
        const paragraph = $paragraph[0];
        const view = paragraph.ownerDocument.defaultView as Window;
        const textNode = paragraph.firstChild as Text;
        const selection = view.getSelection();
        const source = paragraph.ownerDocument.createRange();
        const dropPoint = paragraph.ownerDocument.createRange();
        const dataTransfer = new view.DataTransfer();

        source.setStart(textNode, 0);
        source.setEnd(textNode, 'Hello '.length);
        selection?.removeAllRanges();
        selection?.addRange(source);

        paragraph.dispatchEvent(new view.DragEvent('dragstart', {
          bubbles: true,
          cancelable: true,
          dataTransfer,
        }));

        /**
         * Drop between "foo " and "bar", to the right of the dragged "Hello "
         */
        dropPoint.setStart(textNode, 'Hello World foo '.length);
        dropPoint.setEnd(textNode, 'Hello World foo '.length);

        const rect = dropPoint.getBoundingClientRect();

        dataTransfer.setData('text/plain', 'Hello ');
        dataTransfer.setData('text/html', 'Hello ');

        paragraph.dispatchEvent(new view.DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          clientX: rect.left,
          clientY: rect.top + (rect.height / 2),
          dataTransfer,
        }));
      });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .should(($paragraph) => {
        /**
         * Firefox insertHTML turns the space before the inserted text into &nbsp;, same as paste.
         * The move is correct when the words match after that space is treated as a regular space.
         */
        expect(($paragraph[0].textContent ?? '').replace(/\u00a0/g, ' ')).to.eq('World foo Hello bar');
      });
  });

  it('should keep the source text when an internal drag is cancelled and text is dropped later', function () {
    createEditorWithBlock('paragraph', { text: 'Hello World' });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .click()
      .then(($paragraph) => {
        const paragraph = $paragraph[0];
        const view = paragraph.ownerDocument.defaultView as Window;
        const textNode = paragraph.firstChild as Text;
        const selection = view.getSelection();
        const source = paragraph.ownerDocument.createRange();
        const dataTransfer = new view.DataTransfer();

        source.setStart(textNode, 0);
        source.setEnd(textNode, 'Hello '.length);
        selection?.removeAllRanges();
        selection?.addRange(source);

        paragraph.dispatchEvent(new view.DragEvent('dragstart', {
          bubbles: true,
          cancelable: true,
          dataTransfer,
        }));

        paragraph.dispatchEvent(new view.DragEvent('dragend', {
          bubbles: true,
          cancelable: true,
          dataTransfer,
        }));

        const dropPoint = paragraph.ownerDocument.createRange();

        dropPoint.setStart(textNode, textNode.length);
        dropPoint.setEnd(textNode, textNode.length);

        const rect = dropPoint.getBoundingClientRect();
        const externalTransfer = new view.DataTransfer();

        externalTransfer.setData('text/plain', 'NEW');
        externalTransfer.setData('text/html', 'NEW');

        paragraph.dispatchEvent(new view.DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          clientX: rect.left,
          clientY: rect.top + (rect.height / 2),
          dataTransfer: externalTransfer,
        }));
      });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .should('have.text', 'Hello WorldNEW');
  });

  it('should insert dropped text at the caret under the pointer', function () {
    createEditorWithBlock('paragraph', { text: '222' });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .click()
      .then(($paragraph) => {
        const paragraph = $paragraph[0];
        const view = paragraph.ownerDocument.defaultView as Window;
        const dataTransfer = new view.DataTransfer();
        const textNode = paragraph.firstChild as Text;
        const range = paragraph.ownerDocument.createRange();

        range.setStart(textNode, 1);
        range.setEnd(textNode, 1);

        const rect = range.getBoundingClientRect();

        dataTransfer.setData('text/plain', '111');
        dataTransfer.setData('text/html', '111');

        paragraph.dispatchEvent(new view.DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          clientX: rect.left,
          clientY: rect.top + (rect.height / 2),
          dataTransfer,
        }));
      });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .should('have.text', '211122');
  });

  it('should show the drop line under a non-empty Block when a file is dragged over it', function () {
    createEditorWithBlock('paragraph', { text: 'Keep' });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .then(($paragraph) => {
        const paragraph = $paragraph[0];
        const view = paragraph.ownerDocument.defaultView as Window;
        const dataTransfer = new view.DataTransfer();
        const rect = paragraph.getBoundingClientRect();

        dataTransfer.items.add(new view.File([ 'img' ], 'pic.png', { type: 'image/png' }));

        paragraph.dispatchEvent(new view.DragEvent('dragover', {
          bubbles: true,
          cancelable: true,
          clientX: rect.left + 8,
          clientY: rect.top + 8,
          dataTransfer,
        }));
      });

    cy.get('[data-cy=editorjs]')
      .find('.ce-block')
      .should('have.class', 'ce-block--drop-target');
  });

  it('should insert dropped text into a Header at the caret under the pointer', function () {
    createEditorWithBlock('header', {
      text: 'Editor.js',
      level: 2,
    }, { header: Header });

    cy.get('[data-cy=editorjs]')
      .find('.ce-header')
      .click()
      .then(($header) => {
        const header = $header[0];
        const view = header.ownerDocument.defaultView as Window;
        const dataTransfer = new view.DataTransfer();
        const textNode = header.firstChild as Text;
        const range = header.ownerDocument.createRange();

        range.setStart(textNode, 1);
        range.setEnd(textNode, 1);

        const rect = range.getBoundingClientRect();

        dataTransfer.setData('text/plain', '111');
        dataTransfer.setData('text/html', '111');

        header.dispatchEvent(new view.DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          clientX: rect.left,
          clientY: rect.top + (rect.height / 2),
          dataTransfer,
        }));
      });

    cy.get('[data-cy=editorjs]')
      .find('.ce-header')
      .should('have.text', 'E111ditor.js');

    cy.get('[data-cy=editorjs]')
      .find('.ce-block')
      .should('have.length', 1);
  });

  it('should insert dropped text into the contenteditable of a Block whose last input is a native input', function () {
    /**
     * Create the Tool in the editor window. A Tool imported by the spec
     * would allocate it in another document, and Block lookup on drop would fail
     */
    cy.window().then((win) => {
      const MixedInputInEditorWindow = class {
        /**
         * Render a contenteditable title and a native input after it
         */
        public render(): HTMLElement {
          const wrapper = win.document.createElement('div');
          const title = win.document.createElement('div');
          const input = win.document.createElement('input');

          wrapper.dataset.cy = 'mixed-input-tool';
          title.contentEditable = 'true';
          title.dataset.cy = 'mixed-input-title';
          title.textContent = 'Title';
          input.dataset.cy = 'mixed-input-field';
          input.value = 'Field';
          wrapper.append(title, input);

          return wrapper;
        }

        /**
         * Save the title and the field
         * @param element - rendered wrapper
         */
        public save(element: HTMLElement): { text: string } {
          const title = element.querySelector('[data-cy=mixed-input-title]');
          const input = element.querySelector('[data-cy=mixed-input-field]') as HTMLInputElement;

          return {
            text: `${title?.textContent ?? ''}${input.value}`,
          };
        }
      };

      cy.createEditor({
        tools: {
          mixedInput: MixedInputInEditorWindow,
        },
        data: {
          blocks: [ {
            type: 'mixedInput',
            data: {},
          } ],
        },
      });
    });

    cy.get('[data-cy=mixed-input-title]')
      .click()
      .then(($title) => {
        const title = $title[0];
        const view = title.ownerDocument.defaultView as Window;
        const dataTransfer = new view.DataTransfer();
        const textNode = title.firstChild as Text;
        const range = title.ownerDocument.createRange();

        range.setStart(textNode, textNode.length);
        range.setEnd(textNode, textNode.length);

        const rect = range.getBoundingClientRect();

        dataTransfer.setData('text/plain', 'NEW ');
        dataTransfer.setData('text/html', 'NEW ');

        title.dispatchEvent(new view.DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          clientX: rect.left,
          clientY: rect.top + (rect.height / 2),
          dataTransfer,
        }));
      });

    cy.get('[data-cy=mixed-input-title]')
      .should('have.text', 'TitleNEW ');

    cy.get('[data-cy=mixed-input-field]')
      .should('have.value', 'Field');
  });

  it('should insert a file dropped onto a non-empty native input as the next Block below it', function () {
    cy.spy(FileTool.prototype, 'onPaste').as('fileOnPaste');

    /**
     * Create the input in the editor window. A Tool imported by the spec
     * would allocate it in another document, and Block lookup on drop would fail
     */
    cy.window().then((win) => {
      const InputInEditorWindow = class {
        /**
         * Render an input that already has text
         */
        public render(): HTMLElement {
          const input = win.document.createElement('input');

          input.value = 'Hello world';
          input.dataset.cy = 'native-input-tool';

          return input;
        }

        /**
         * Save the input value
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
          nativeInput: InputInEditorWindow,
          fileTool: FileTool,
        },
        data: {
          blocks: [ {
            type: 'nativeInput',
            data: {},
          } ],
        },
      });
    });

    cy.get('[data-cy=native-input-tool]')
      .then(($input) => {
        const input = $input[0] as HTMLInputElement;
        const view = input.ownerDocument.defaultView as Window;
        const dataTransfer = new view.DataTransfer();
        const rect = input.getBoundingClientRect();
        const clientX = rect.left + 40;
        const clientY = rect.top + (rect.height / 2);
        const position = input.ownerDocument.caretPositionFromPoint(clientX, clientY);

        /**
         * The crash is a character offset on the input itself, not a child index
         */
        expect(position?.offsetNode).to.eq(input);
        expect(position?.offset).to.be.greaterThan(0);

        dataTransfer.items.add(new view.File([ 'img' ], 'pic.png', { type: 'image/png' }));

        input.dispatchEvent(new view.DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
          dataTransfer,
        }));
      });

    cy.get('[data-cy=native-input-tool]')
      .should('have.value', 'Hello world');

    cy.get('[data-cy=editorjs]')
      .find('.ce-block')
      .should('have.length', 2)
      .eq(1)
      .find('[data-cy=file-tool]')
      .should('have.text', 'pic.png');

    cy.get('@fileOnPaste')
      .should('have.been.called');
  });
});
