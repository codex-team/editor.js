import { expectBlocks, pasteInto, pasteIntoParagraph } from '../../../support/utils/paste';

describe('Paste: Lists, tables, images and preformatted text', function () {
  context('No Tool for the pasted structure', function () {
    /**
     * <li> has both own text and a nested block here.
     * The text should become a separate block, not disappear when the nested list is processed
     */
    it('should not lose the text of a list item that goes before a nested list', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<ul><li>One<ul><li>Two</li></ul></li></ul>',
        text: 'One\nTwo',
      });

      expectBlocks(['One', 'Two']);
    });

    it('should not glue paragraphs wrapped in <div>', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<div><p>One</p><p>Two</p></div>',
        text: 'One\nTwo',
      });

      expectBlocks(['One', 'Two']);
    });

    it('should not create an empty block for <hr>', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<p>One</p><hr><p>Two</p>',
        text: 'One\nTwo',
      });

      expectBlocks(['One', 'Two']);
    });

    /**
     * Content of <noscript> is parsed differently with scripts enabled and disabled,
     * so if the sanitizer keeps this tag, an attribute value turns into a live element
     */
    it('should not execute scripts hidden in <noscript>', function () {
      pasteIntoParagraph(
        'Hello|World',
        '<noscript><a href="</noscript><img src=x onerror=window.pasteXss=true>">IN</a></noscript>'
      );

      expectBlocks([ 'HelloINWorld' ]);

      cy.window()
        .should('not.have.property', 'pasteXss');
    });
  });
});
