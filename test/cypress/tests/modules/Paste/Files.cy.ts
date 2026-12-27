import FileTool from '../../../fixtures/tools/FileTool';
import { clipboard, createEditorWithBlock, expectBlocks } from '../../../support/utils/paste';

const png = new File([ 'img' ], 'pic.png', { type: 'image/png' });
const pdf = new File([ 'doc' ], 'notes.pdf', { type: 'application/pdf' });

/**
 * Dispatch a paste event that carries a file onto the first paragraph
 * @param file - file to put on the clipboard
 * @param extra - optional text flavours that travel with the file
 */
function pasteFileIntoParagraph(file: File, extra: Record<string, string> = {}): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-paragraph')
    .click()
    .then(($el) => {
      const pasteEvent = Object.assign(new Event('paste', {
        bubbles: true,
        cancelable: true,
      }), {
        clipboardData: {
          types: ['Files', ...Object.keys(extra)],
          files: [ file ],
          /**
           * @param type - clipboard MIME type
           */
          getData: (type: string): string => {
            return extra[type] ?? '';
          },
        },
      });

      $el[0].dispatchEvent(pasteEvent);
    });

  cy.wait(200);
}

describe('Paste: File', function () {
  context('At least one Tool declared pasteConfig.files', function () {
    beforeEach(function () {
      cy.spy(FileTool.prototype, 'onPaste').as('fileOnPaste');
    });

    it('should ignore text and html when the clipboard also contains files', function () {
      cy.createEditor({ tools: { fileTool: FileTool } });
      pasteFileIntoParagraph(png, clipboard({
        text: 'ignored text',
        html: '<p>ignored text</p>',
      }));

      cy.get('[data-cy=file-tool]')
        .should('have.text', 'pic.png');

      expectBlocks([ 'pic.png' ]);
    });

    it('should replace an empty default block with the file tool and call onPaste', function () {
      cy.createEditor({ tools: { fileTool: FileTool } });
      pasteFileIntoParagraph(png);

      cy.get('[data-cy=file-tool]')
        .should('have.text', 'pic.png');

      expectBlocks([ 'pic.png' ]);

      cy.get('@fileOnPaste')
        .should('have.been.called');
    });

    it('should insert the file tool after a non-empty block and call onPaste', function () {
      createEditorWithBlock('paragraph', { text: 'Keep' }, { fileTool: FileTool });
      pasteFileIntoParagraph(png);

      cy.get('[data-cy=file-tool]')
        .should('have.text', 'pic.png');

      expectBlocks(['Keep', 'pic.png']);

      cy.get('@fileOnPaste')
        .should('have.been.called');
    });

    it('should skip a file that no Tool can handle', function () {
      cy.createEditor({ tools: { fileTool: FileTool } });
      pasteFileIntoParagraph(pdf);

      cy.get('[data-cy=file-tool]')
        .should('not.exist');

      expectBlocks([ '' ]);
    });
  });

  context('No Tool declared pasteConfig.files', function () {
    it('should handle a file paste as text when no Tool accepts files', function () {
      cy.createEditor({});
      pasteFileIntoParagraph(png, clipboard({ text: 'plain fallback' }));

      expectBlocks([ 'plain fallback' ]);
    });
  });
});
