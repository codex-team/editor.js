import * as _ from '../../../src/components/utils';
import type EditorJS from '../../../types/index';

describe('Blocks selection', () => {
  beforeEach(function () {
    cy.createEditor({}).as('editorInstance');
  });

  afterEach(function () {
    if (this.editorInstance) {
      this.editorInstance.destroy();
    }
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

  it('should find a parent tag when a selection boundary is an element', () => {
    cy.window()
      .then(async (window) => {
        const holder = window.document.createElement('div');

        holder.id = 'editorjs-selection-boundary';
        window.document.body.appendChild(holder);

        const editor = new window.EditorJS({
          holder,
          data: {
            blocks: [
              {
                type: 'paragraph',
                data: {
                  text: '<a href="https://editorjs.io">link</a>',
                },
              },
            ],
          },
        }) as EditorJS;

        await editor.isReady;

        const paragraph = holder.querySelector('.ce-paragraph') as HTMLElement;
        const anchor = holder.querySelector('.ce-paragraph a') as HTMLElement;
        const range = window.document.createRange();
        const selection = window.getSelection() as Selection;

        range.setStart(paragraph, 0);
        range.setEnd(paragraph, 1);
        selection.removeAllRanges();
        selection.addRange(range);

        expect(editor.selection.findParentTag('A')).to.eq(anchor);

        editor.destroy();
      });
  });
});
