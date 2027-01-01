import Header from '@editorjs/header';
import * as _ from '../../../src/components/utils';
import { createEditorWithTextBlocks } from '../support/utils/createEditorWithTextBlocks';
import { expectCaret } from '../support/utils/playgroundWhitespacePress';

describe('Blocks selection', () => {
  beforeEach(function () {
    cy.createEditor({}).as('editorInstance');
  });

  afterEach(function () {
    if (this.editorInstance) {
      this.editorInstance.destroy();
    }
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

describe('Collapsing a text selection with horizontal arrows', () => {
  const cases = [
    {
      key: Cypress.Keyboard.Keys.RIGHT,
      anchor: 4,
      focus: 7,
    },
    {
      key: Cypress.Keyboard.Keys.LEFT,
      anchor: 3,
      focus: 0,
    },
  ];

  cases.forEach(({ key, anchor, focus }) => {
    it(`should collapse the selection before leaving the heading on ${key}`, () => {
      cy.createEditor({
        inlineToolbar: false,
        tools: {
          header: {
            class: Header,
            inlineToolbar: false,
          },
        },
        data: {
          blocks: [
            {
              type: 'paragraph',
              data: { text: 'Previous' },
            },
            {
              type: 'header',
              data: {
                text: 'end now',
                level: 2,
              },
            },
          ],
        },
      });

      cy.get('[data-cy=editorjs]')
        .find('.ce-header')
        .click()
        .then(($heading) => {
          const heading = $heading[0];
          const text = heading.firstChild;
          const selection = heading.ownerDocument.getSelection();

          if (text === null || selection === null) {
            throw new Error('Expected a heading with selectable text');
          }

          selection.setBaseAndExtent(text, anchor, text, focus);
        });

      cy.press(key);
      cy.get('[data-cy=editorjs]').find('.ce-block')
        .should('have.length', 2);
      expectCaret(1, 'end now', focus);

      cy.press(key);

      if (key === Cypress.Keyboard.Keys.RIGHT) {
        cy.get('[data-cy=editorjs]').find('.ce-block')
          .should('have.length', 3);
        expectCaret(2, '', 0);
      } else {
        expectCaret(0, 'Previous', 'Previous'.length);
      }
    });
  });
});
