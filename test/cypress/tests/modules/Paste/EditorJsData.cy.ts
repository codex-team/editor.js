import { createEditorWithBlock, expectBlocks, pasteInto } from '../../../support/utils/paste';

/**
 * Compose application/x-editor-js data with paragraphs
 * @param texts - text of each paragraph
 */
function paragraphs(texts: string[]): string {
  return JSON.stringify(texts.map((text) => ({
    tool: 'paragraph',
    data: { text },
  })));
}

describe('Paste: Editor.js DataType', function () {
  context('JSON valid', function () {
    it('should replace an empty default block with pasted Editor.js blocks', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', { editorJs: paragraphs(['First block', 'Second block']) });

      expectBlocks(['First block', 'Second block']);
    });

    it('should paste Editor.js blocks as is after a non-empty block', function () {
      createEditorWithBlock('paragraph', { text: 'Keep' });
      pasteInto('.ce-paragraph', { editorJs: paragraphs([ 'Pasted' ]) });

      expectBlocks(['Keep', 'Pasted']);
    });
  });

  context('JSON invalid', function () {
    it('should paste text/plain when Editor.js JSON is invalid', function () {
      cy.createEditor({});
      pasteInto('.ce-paragraph', {
        editorJs: '{',
        text: 'fallback',
      });

      expectBlocks([ 'fallback' ]);
    });
  });
});
