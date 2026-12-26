import NativeInputTool from '../../../fixtures/tools/NativeInputTool';
import PasteConfigFalseTool from '../../../fixtures/tools/PasteConfigFalseTool';
import { createEditorWithBlock, expectBlocks } from '../../../support/utils/paste';

/**
 * Dispatch a paste event and check that the editor did not prevent the browser behaviour
 * @param $el - element to paste to
 */
function expectPasteLeftToBrowser($el: ArrayLike<HTMLElement>): void {
  const pasteEvent = Object.assign(new Event('paste', {
    bubbles: true,
    cancelable: true,
  }), {
    clipboardData: {
      types: [ 'text/plain' ],
      /**
       * @param type - clipboard MIME type
       */
      getData: (type: string): string => {
        return type === 'text/plain' ? 'from clipboard' : '';
      },
    },
  });

  $el[0].dispatchEvent(pasteEvent);

  expect(pasteEvent.defaultPrevented).to.eq(false);
}

describe('Paste: Editor does not handle paste', function () {
  context('Target is not inside a Block', function () {
    it('should leave paste on the editor holder to the browser', function () {
      createEditorWithBlock('paragraph', { text: 'Keep' });

      cy.get('[data-cy=editorjs]')
        .then(expectPasteLeftToBrowser);

      expectBlocks([ 'Keep' ]);
    });
  });

  context('Native input', function () {
    it('should leave paste in a native input to the browser', function () {
      createEditorWithBlock('nativeInput', {}, { nativeInput: NativeInputTool });

      cy.get('[data-cy=native-input-tool]')
        .click()
        .then(expectPasteLeftToBrowser);

      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .should('have.length', 1);
    });
  });

  context('Read-only mode', function () {
    it('should leave paste in read-only mode to the browser', function () {
      cy.createEditor({
        readOnly: true,
        data: {
          blocks: [ {
            type: 'paragraph',
            data: { text: 'Keep' },
          } ],
        },
      });

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .click()
        .then(expectPasteLeftToBrowser);

      expectBlocks([ 'Keep' ]);
    });
  });

  context('Current Tool pasteConfig: false', function () {
    it('should leave paste to the browser when the current Tool disables paste handling', function () {
      createEditorWithBlock('pasteConfigFalse', {}, { pasteConfigFalse: PasteConfigFalseTool });

      cy.get('[data-cy=paste-config-false-tool]')
        .click()
        .then(expectPasteLeftToBrowser);

      expectBlocks([ '' ]);
    });
  });
});
