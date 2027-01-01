import createTagTool from '../../../fixtures/tools/createTagTool';
import { expectBlocks, pasteInto, pasteIntoParagraph } from '../../../support/utils/paste';

describe('Paste: Lists, tables, images and preformatted text', function () {
  context('No Tool for the pasted structure', function () {
    it('should paste list items as separate blocks', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<ul><li><b>1</b></li><li>2</li></ul>',
        text: '1\n2',
      });

      expectBlocks(['1', '2']);
    });

    /**
     * Google Docs wraps the whole clipboard in <b style="font-weight:normal">
     */
    it('should paste list items wrapped in <b> as separate blocks', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<b style="font-weight:normal;" id="docs-internal-guid-1"><ul><li><p><span>One</span></p></li><li><p><span>Two</span></p></li></ul></b>',
        text: 'One\nTwo',
      });

      expectBlocks(['One', 'Two']);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph b')
        .should('not.exist');
    });

    it('should keep a link that wraps a block element', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<p>One</p><a href="https://editorjs.io/"><section>Two</section></a>',
        text: 'One\nTwo',
      });

      expectBlocks(['One', 'Two']);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph a')
        .should('have.attr', 'href', 'https://editorjs.io/')
        .and('have.text', 'Two');
    });

    it('should paste a table row as one block with spaces between cells', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<table><tr><td><b>A</b></td><td>B</td></tr></table>',
        text: 'A B',
      });

      expectBlocks([ 'A B' ]);
    });

    /**
     * macOS clipboard HTML wraps each cell in <p>. Those paragraphs must stay inside the row.
     */
    it('should paste table rows with paragraphs in cells as one block per row', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<table><tbody><tr><td><p>1</p></td><td><p>2</p></td></tr><tr><td><p>3</p></td><td><p>4</p></td></tr></tbody></table>',
        text: '1\t2\n3\t4',
      });

      expectBlocks([ '1 2', '3 4' ]);
    });

    it('should separate several paragraphs inside one table cell with a space', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<table><tr><td><p>A1</p><p>A2</p></td><td>B</td></tr></table>',
        text: 'A1\nA2\tB',
      });

      expectBlocks([ 'A1 A2 B' ]);
    });

    it('should separate a block inside a table cell from the text around it with a space', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<table><tr><td>A<div>B</div>C</td><td>D</td></tr></table>',
        text: 'A\nB\nC\tD',
      });

      expectBlocks([ 'A B C D' ]);
    });

    it('should not double spaces around empty cells and text that already ends with a space', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<table><tr><td>A <div>B</div></td><td></td><td>C</td></tr></table>',
        text: 'A B\t\tC',
      });

      expectBlocks([ 'A B C' ]);
    });

    /**
     * A row's children are cells, so a Tool tag inside a cell is not a direct child.
     * The image still has to become its own Block.
     */
    it('should paste an image inside a table cell as its own block', function () {
      cy.createEditor({
        tools: {
          image: createTagTool('image-tool', [ 'img' ]),
        },
      });
      pasteInto('.ce-paragraph', {
        html: '<table><tr><td>A</td><td><img src="pic.png"></td><td>B</td></tr></table>',
        text: 'A B',
      });

      expectBlocks([ 'A', '', 'B' ]);

      cy.get('[data-cy=image-tool]')
        .should('exist');
    });

    /**
     * The same hole exists outside tables: a non-block wrapper can hide a Tool tag.
     */
    it('should paste an image wrapped in a span as its own block', function () {
      cy.createEditor({
        tools: {
          image: createTagTool('image-tool', [ 'img' ]),
        },
      });
      pasteInto('.ce-paragraph', {
        html: '<div><span><img src="pic.png"></span></div>',
        text: '',
      });

      cy.get('[data-cy=image-tool]')
        .should('exist');
    });

    it('should paste each line of an unclaimed <pre> as a separate block', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<pre>one\ntwo</pre>',
        text: 'one\ntwo',
      });

      expectBlocks(['one', 'two']);
    });

    /**
     * JetBrains IDEs put <br> instead of a newline between code lines
     */
    it('should paste each line of an unclaimed <pre> as a separate block when lines are separated by <br>', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        html: '<div><pre><span>one</span><br><span>two</span></pre></div>',
        text: 'one\ntwo',
      });

      expectBlocks(['one', 'two']);
    });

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

  context('Two Tools on one tag: first Tool wins', function () {
    it('should use the first Tool that claimed the pasted tag', function () {
      cy.createEditor({
        tools: {
          firstTag: createTagTool('first-tag-tool'),
          secondTag: createTagTool('second-tag-tool'),
        },
      });
      pasteInto('.ce-paragraph', {
        html: '<h2>Conflict</h2>',
        text: 'Conflict',
      });

      cy.get('[data-cy=first-tag-tool]')
        .should('have.text', 'Conflict');

      cy.get('[data-cy=second-tag-tool]')
        .should('not.exist');
    });
  });
});
