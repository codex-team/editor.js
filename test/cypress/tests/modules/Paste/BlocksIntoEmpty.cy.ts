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
  });

  context('Non Default, enableLineBreaks = true', function () {
    beforeEach(function () {
      createEditorWithBlock('lineBreaksTool', { text: '' }, {
        lineBreaksTool: ToolWithLineBreaks,
        list: createTagTool('list-tool', ['ul', 'li']),
        image: createTagTool('image-tool', [ 'img' ]),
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

    it('should paste an image and everything after it below a tool with line breaks', function () {
      pasteInto('[data-cy=line-breaks-tool]', { html: '<p>First</p><img><p>Last</p>' });

      expectBlocks(['First', '', 'Last']);
    });
  });

  context('Non Default, enableLineBreaks = false', function () {
    it('should paste the first block inline and the rest below into an empty header', function () {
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
    it('should replace an empty header with a list', function () {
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

  context('Non Default, Tool of the current Block claims the pasted tag', function () {
    beforeEach(function () {
      createEditorWithBlock('list', { text: '' }, { list: EditableListTool });
    });

    it('should paste text inline into an empty list', function () {
      pasteInto('[data-cy=editable-list-tool]', { html: '<p>Text</p>' });

      expectBlocks([ 'Text' ]);

      cy.get('[data-cy=editable-list-tool]')
        .should('have.html', 'Text');
    });

    it('should replace an empty list with the pasted one', function () {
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
