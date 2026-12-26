import { expectBlocks, pasteIntoParagraph } from '../../../support/utils/paste';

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
});
