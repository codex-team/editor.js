import Header from '@editorjs/header';
import createTagTool from '../../../fixtures/tools/createTagTool';
import EditableListTool from '../../../fixtures/tools/EditableListTool';
import ToolWithLineBreaks from '../../../fixtures/tools/ToolWithLineBreaks';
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

    /**
     * JetBrains IDEs put <br> instead of a newline between code lines
     */
    it('should keep lines of <pre> separated by <br> when a Tool claims the tag', function () {
      cy.createEditor({
        tools: {
          code: createTagTool('code-tool', [ 'pre' ]),
        },
      });
      pasteInto('.ce-paragraph', { html: '<div><pre><span>one</span><br><span>two</span></pre></div>' });

      expectBlocks([ 'one\ntwo' ]);
    });
  });

  context('Non Default, enableLineBreaks = true', function () {
    beforeEach(function () {
      createEditorWithBlock('lineBreaksTool', { text: '' }, {
        lineBreaksTool: ToolWithLineBreaks,
        list: createTagTool('list-tool', ['ul', 'li']),
        image: createTagTool('image-tool', [ 'img' ]),
        code: createTagTool('code-tool', [ 'pre' ]),
      });
    });

    it('should paste blocks inline with <br> into an empty tool with line breaks', function () {
      pasteInto('[data-cy=line-breaks-tool]', {
        html: '<p>First</p><p>Second</p>',
        text: 'First\nSecond',
      });

      expectBlocks([ 'FirstSecond' ]);

      cy.get('[data-cy=line-breaks-tool]')
        .should('have.html', 'First<br>Second');
    });

    it('should paste list items inline with <br> into a tool with line breaks', function () {
      pasteInto('[data-cy=line-breaks-tool]', {
        html: '<p>First</p><p>Second</p><ul><li>One</li><li>Two</li></ul><p>Last</p>',
      });

      expectBlocks([ 'FirstSecondOneTwoLast' ]);

      cy.get('[data-cy=line-breaks-tool]')
        .should('have.html', 'First<br>Second<br>One<br>Two<br>Last');
    });

    it('should split <pre> that goes after a list into lines when pasting into a tool with line breaks', function () {
      pasteInto('[data-cy=line-breaks-tool]', {
        html: '<ul><li>A</li><li>B</li></ul><pre>one\ntwo</pre>',
      });

      expectBlocks([ 'ABonetwo' ]);

      cy.get('[data-cy=line-breaks-tool]')
        .should('have.html', 'A<br>B<br>one<br>two');
    });

    it('should paste table rows inline with <br> into a tool with line breaks', function () {
      pasteInto('[data-cy=line-breaks-tool]', {
        html: '<table><tbody><tr><td><p>1</p></td><td><p>2</p></td></tr><tr><td><p>3</p></td><td><p>4</p></td></tr></tbody></table>',
      });

      expectBlocks([ '1 23 4' ]);

      cy.get('[data-cy=line-breaks-tool]')
        .should('have.html', '1 2<br>3 4');
    });

    it('should not glue paragraphs inside one table cell when pasting into a tool with line breaks', function () {
      pasteInto('[data-cy=line-breaks-tool]', {
        html: '<table><tbody><tr><td><p>A1</p><p>A2</p></td><td>B</td></tr><tr><td>C<div>D</div>E</td><td>F</td></tr></tbody></table>',
      });

      expectBlocks([ 'A1 A2 BC D E F' ]);

      cy.get('[data-cy=line-breaks-tool]')
        .should('have.html', 'A1 A2 B<br>C D E F');
    });

    it('should paste list items inline with <br> and drop <hr> inside the list', function () {
      pasteInto('[data-cy=line-breaks-tool]', {
        html: '<ul><li>One</li><li><hr></li><li>Two</li></ul><p>Last</p>',
      });

      expectBlocks([ 'OneTwoLast' ]);

      cy.get('[data-cy=line-breaks-tool]')
        .should('have.html', 'One<br>Two<br>Last');
    });

    it('should paste an image and everything after it below a tool with line breaks', function () {
      pasteInto('[data-cy=line-breaks-tool]', { html: '<p>First</p><img><p>Last</p>' });

      expectBlocks(['First', '', 'Last']);
    });
  });

  context('Non Default, enableLineBreaks = true, no List Tool', function () {
    it('should paste list items inline with <br> and drop <hr> inside the list', function () {
      createEditorWithBlock('lineBreaksTool', { text: '' }, {
        lineBreaksTool: ToolWithLineBreaks,
      });
      pasteInto('[data-cy=line-breaks-tool]', {
        html: '<ul><li>One</li><li><hr></li><li>Two</li></ul><p>Last</p>',
      });

      expectBlocks([ 'OneTwoLast' ]);

      cy.get('[data-cy=line-breaks-tool]')
        .should('have.html', 'One<br>Two<br>Last');
    });
  });

  context('Non Default, enableLineBreaks = false', function () {
    it('should paste the first block inline and the rest below into an empty non-default tool without line breaks', function () {
      createEditorWithBlock('header', {
        text: '',
        level: 2,
      }, { header: Header });
      pasteInto('.ce-header', {
        html: '<p>First</p><p>Second</p>',
        text: 'First\nSecond',
      });

      expectBlocks(['First', 'Second']);

      cy.get('[data-cy=editorjs]')
        .find('.ce-header')
        .should('have.text', 'First');
    });
  });

  context('Non Default, nothing can be pasted inline', function () {
    /**
     * Example: paste list into an empty header
     */
    it('should replace an empty non-default tool with a single input when nothing can be pasted inline', function () {
      createEditorWithBlock('header', {
        text: '',
        level: 2,
      }, {
        header: Header,
        list: createTagTool('list-tool', ['ul', 'li']),
      });
      pasteInto('.ce-header', { html: '<ul><li>One</li><li>Two</li></ul><p>Last</p>' });

      expectBlocks(['OneTwo', 'Last']);

      cy.get('[data-cy=editorjs]')
        .find('.ce-header')
        .should('not.exist');
    });

    /**
     * Example: paste an image into an empty tool with several inputs
     */
    it('should keep an empty tool with several inputs when nothing can be pasted inline', function () {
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

  context('Non Default, Tool of the current Block claims the pasted tag', function () {
    beforeEach(function () {
      createEditorWithBlock('list', { text: '' }, { list: EditableListTool });
    });

    /**
     * Example: paste text into an empty list
     */
    it('should paste inlineable content into an empty non-default tool', function () {
      pasteInto('[data-cy=editable-list-tool]', { html: '<p>Text</p>' });

      expectBlocks([ 'Text' ]);

      cy.get('[data-cy=editable-list-tool]')
        .should('have.html', 'Text');
    });

    /**
     * Example: paste a list into an empty list
     */
    it('should replace an empty tool with the pasted blocks of the same Tool', function () {
      pasteInto('[data-cy=editable-list-tool]', { html: '<ul><li>One</li><li>Two</li></ul>' });

      expectBlocks([ 'OneTwo' ]);

      cy.get('[data-cy=editable-list-tool]')
        .should('have.html', '<li>One</li><li>Two</li>');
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
