import Header from '@editorjs/header';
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
});
