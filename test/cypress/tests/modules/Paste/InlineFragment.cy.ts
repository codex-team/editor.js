import Header from '@editorjs/header';
import PatternTool from '../../../fixtures/tools/PatternTool';
import { createEditorWithBlock, expectBlocks, pasteInto } from '../../../support/utils/paste';

describe('Paste: Inline fragment', function () {
  context('Empty Default Block', function () {
    beforeEach(function () {
      cy.createEditor({
        tools: {
          pattern: PatternTool,
        },
      });
    });

    it('should replace an empty default block when the paste pattern matches', function () {
      pasteInto('.ce-paragraph', { text: 'paste-pattern' });

      cy.get('[data-cy=pattern-tool]')
        .should('exist');

      expectBlocks([ 'matched' ]);
    });

    it('should paste inline into an empty default block when no pattern matches', function () {
      pasteInto('.ce-paragraph', { text: 'plain inline' });

      expectBlocks([ 'plain inline' ]);
    });

    it('should keep the text of a sanitized HTML-only paste', function () {
      pasteInto('.ce-paragraph', { html: '<span>😊 &amp; &lt;note&gt;</span>' });

      expectBlocks([ '😊 & <note>' ]);
    });

    it('should prefer plain text when sanitized HTML has no markup', function () {
      pasteInto('.ce-paragraph', {
        html: '<span>HTML text</span>',
        text: 'Plain text',
      });

      expectBlocks([ 'Plain text' ]);
    });

    it('should paste inline when the pattern matches only part of the string', function () {
      pasteInto('.ce-paragraph', { text: 'paste-pattern extra' });

      expectBlocks([ 'paste-pattern extra' ]);
    });

    it('should match the pattern when the text is wrapped in a block element without a Tool', function () {
      pasteInto('.ce-paragraph', {
        html: '<div>paste-pattern</div>',
        text: 'paste-pattern',
      });

      cy.get('[data-cy=pattern-tool]')
        .should('exist');

      expectBlocks([ 'matched' ]);
    });

    it('should paste inline when the pasted string is 450 characters or longer', function () {
      const longMatch = 'x'.repeat(450);

      pasteInto('.ce-paragraph', { text: longMatch });

      expectBlocks([ longMatch ]);
    });
  });

  context('Non Empty Default Block', function () {
    it('should paste inline into a non-empty default block', function () {
      createEditorWithBlock('paragraph', { text: 'Keep' }, { pattern: PatternTool });
      pasteInto('.ce-paragraph', { text: 'paste-pattern' }, 4);

      expectBlocks([ 'Keeppaste-pattern' ]);
    });
  });

  context('Non Default Block', function () {
    it('should paste inline into a non-default block', function () {
      createEditorWithBlock('header', {
        text: 'Title',
        level: 2,
      }, { header: Header });
      pasteInto('.ce-header', { text: 'More' }, 5);

      expectBlocks([ 'TitleMore' ]);
    });

    /**
     * VS Code wraps copied text in <div>. No Tool claims it, so the text should not become a Block below.
     */
    it('should paste text wrapped in <div> at the caret of a non-empty non-default block', function () {
      createEditorWithBlock('header', {
        text: 'HelloWorld',
        level: 2,
      }, { header: Header });
      pasteInto('.ce-header', {
        html: '<div><div><span>IN</span></div></div>',
        text: 'IN',
      }, 5);

      expectBlocks([ 'HelloINWorld' ]);
    });
  });
});
