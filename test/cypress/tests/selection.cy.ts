import * as _ from '../../../src/components/utils';
import { createEditorWithTextBlocks } from '../support/utils/createEditorWithTextBlocks';

describe('Blocks selection', () => {
  beforeEach(function () {
    cy.createEditor({}).as('editorInstance');
  });

  afterEach(function () {
    if (this.editorInstance) {
      this.editorInstance.destroy();
    }
  });

  it('should not show the drop line under a non-empty Block that will receive the text', () => {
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

  it('should insert dropped text at the caret under the pointer', () => {
    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .click()
      .type('222');

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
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

  it('should show the drop line under a non-empty Block when a file is dragged over it', () => {
    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .click()
      .type('Keep');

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

  it('should not select blocks on mouse move after a text drop', () => {
    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .click()
      .type('First{enter}Second{enter}Third');

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .should('have.length', 3)
      .then(($paragraphs) => {
        const first = $paragraphs[0];
        const second = $paragraphs[1];
        const third = $paragraphs[2];
        const view = first.ownerDocument.defaultView as Window;

        first.dispatchEvent(new view.MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
          button: 0,
        }));

        const dataTransfer = new view.DataTransfer();

        dataTransfer.setData('text/plain', 'Dropped');

        second.dispatchEvent(new view.DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer,
        }));

        third.dispatchEvent(new view.MouseEvent('mouseover', {
          bubbles: true,
          cancelable: true,
          relatedTarget: second,
        }));
      });

    cy.get('[data-cy=editorjs]')
      .find('.ce-block--selected')
      .should('not.exist');
  });

  it('should remove block selection on click', () => {
    cy.get('[data-cy=editorjs]')
      .find('div.ce-block')
      .click()
      .type('First block{enter}');

    cy.get('[data-cy=editorjs')
      .find('div.ce-block')
      .next()
      .type('Second block')
      .type('{movetostart}')
      .trigger('keydown', {
        shiftKey: true,
        keyCode: _.keyCodes.UP,
      });

    cy.get('[data-cy=editorjs')
      .click()
      .find('div.ce-block')
      .should('not.have.class', '.ce-block--selected');
  });
});

describe('Selecting all blocks by CMD+A', () => {
  /**
   * Press CMD+A in the second block and check whether the browser's own "select all" is prevented
   *
   * @param isPrevented - true if native selection should not happen
   */
  const pressSelectAll = (isPrevented: boolean): void => {
    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .eq(1)
      .then(($paragraph) => {
        const event = new KeyboardEvent('keydown', {
          key: 'a',
          code: 'KeyA',
          keyCode: 65,
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        });

        $paragraph[0].dispatchEvent(event);

        expect(event.defaultPrevented).to.eq(isPrevented);
      });
  };

  beforeEach(() => {
    createEditorWithTextBlocks(['First', 'Second', 'Third']);

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .eq(1)
      .click();

    /** The first press selects the text of the block natively, the second one selects all blocks */
    pressSelectAll(false);
    pressSelectAll(true);

    cy.get('[data-cy=editorjs]')
      .find('.ce-block--selected')
      .should('have.length', 3);
  });

  it('should keep all blocks selected without native selection on further presses', () => {
    pressSelectAll(true);
    pressSelectAll(true);

    cy.get('[data-cy=editorjs]')
      .find('.ce-block--selected')
      .should('have.length', 3);
  });

  it('should start from native selection again after blocks selection is cleared', () => {
    pressSelectAll(true);

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .eq(1)
      .trigger('keydown', { keyCode: _.keyCodes.ESC });

    cy.get('[data-cy=editorjs]')
      .find('.ce-block--selected')
      .should('not.exist');

    pressSelectAll(false);
    pressSelectAll(true);
  });
});
