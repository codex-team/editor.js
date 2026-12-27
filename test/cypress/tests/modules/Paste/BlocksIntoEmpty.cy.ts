import Header from '@editorjs/header';
import createTagTool from '../../../fixtures/tools/createTagTool';
import ToolWithSeveralInputs from '../../../fixtures/tools/ToolWithSeveralInputs';
import { clipboard, createEditorWithBlock, expectBlocks, pasteInto } from '../../../support/utils/paste';

describe('Paste: Blocks into the empty Block', function () {
  context('Default', function () {
    it('should paste blocks into an empty default block and remove the empty block', function () {
      cy.createEditor({
        tools: {
          header: Header,
        },
      });
      pasteInto('.ce-paragraph', {
        html: '<h2>First</h2><p>Second</p>',
        text: 'First\nSecond',
      });

      expectBlocks(['First', 'Second']);

      cy.get('[data-cy=editorjs]')
        .find('.ce-header')
        .should('have.text', 'First');
    });

    it('should keep <pre> as a single block when pasted into an empty default block', function () {
      cy.createEditor({
        tools: {
          code: createTagTool('code-tool', [ 'pre' ]),
        },
      });
      pasteInto('.ce-paragraph', { html: '<pre>one\ntwo</pre>' });

      expectBlocks([ 'one\ntwo' ]);
    });
  });

  context('Non Default, nothing can be pasted inline', function () {
    it('should keep an empty tool with several inputs and paste an image below', function () {
      createEditorWithBlock('severalInputs', {}, {
        severalInputs: ToolWithSeveralInputs,
        image: createTagTool('image-tool', [ 'img' ]),
      });
      pasteInto('[data-cy=several-inputs-text]', { html: '<img>' });

      cy.get('[data-cy=several-inputs-tool]')
        .should('exist');

      cy.get('[data-cy=image-tool]')
        .should('exist');

      expectBlocks(['', '']);
    });
  });

  context('Current Block has no inputs', function () {
    it('should paste blocks below', function () {
      createEditorWithBlock('noInputs', {}, { noInputs: createTagTool('no-inputs-tool') });

      cy.get('[data-cy=no-inputs-tool]')
        .paste(clipboard({ html: '<p>First</p><p>Second</p>' }));

      expectBlocks(['', 'First', 'Second']);
    });
  });
});
