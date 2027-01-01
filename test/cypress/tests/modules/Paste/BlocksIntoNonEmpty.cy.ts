import ToolWithSeveralInputs from '../../../fixtures/tools/ToolWithSeveralInputs';
import { createEditorWithBlock, expectBlocks, pasteInto, pasteIntoParagraph } from '../../../support/utils/paste';

describe('Paste: Blocks into the non-empty Block', function () {
  context('Single block', function () {
    it('should paste a single text block inline without splitting a non-empty block', function () {
      pasteIntoParagraph('Hello|World', '<p>IN</p>');

      expectBlocks([ 'HelloINWorld' ]);
    });
  });

  context('Caret at the start of the block', function () {
    it('should paste a single text block inline', function () {
      pasteIntoParagraph('|World', '<p>IN</p>');

      expectBlocks([ 'INWorld' ]);
    });
  });

  context('Tool has >1 inputs', function () {
    it('should paste blocks inline with <br> into a non-empty tool with several inputs', function () {
      createEditorWithBlock('severalInputs', {
        text: 'Keep',
        caption: 'Caption',
      }, { severalInputs: ToolWithSeveralInputs });
      pasteInto('[data-cy=several-inputs-text]', {
        html: '<p>First</p><p>Second</p>',
        text: 'First\nSecond',
      }, 4);

      expectBlocks([ 'KeepFirstSecondCaption' ]);

      cy.get('[data-cy=several-inputs-text]')
        .should('have.html', 'KeepFirst<br>Second');

      cy.get('[data-cy=several-inputs-caption]')
        .should('have.text', 'Caption');
    });
  });
});
