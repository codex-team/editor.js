import { createEditorWithTextBlocks } from '../../../support/utils/createEditorWithTextBlocks';
import ContentlessToolMock from '../../../fixtures/tools/ContentlessTool';
import {
  createPlaygroundCase,
  expectBlocks,
  expectCaret,
  inFirstChild,
  inText,
  press,
  pressArrowLeftWithNativeMove
} from '../../../support/utils/playgroundWhitespacePress';

describe('Arrow Left', function () {
  describe('starting whitespaces handling', function () {
    it('&nbsp;| — should natively move caret over the visible space. Then move to the prev block', function () {
      createEditorWithTextBlocks([
        '1',
        '&nbsp;2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last() // select second block
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{leftArrow}') // move caret over nbsp
        .type('{leftArrow}'); // move to the prev block

      /**
       * Caret is set to the end of the previous block
       */
      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(1);
            });
        });
    });
    it(' | — should ignore a collapsed leading space and move to the prev block', function () {
      createEditorWithTextBlocks([
        '1',
        ' 2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last() // select second block
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{leftArrow}'); // collapsed space → at start → previous block

      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .first()
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(1);
            });
        });
    });

    it('<b></b>| — should ignore empty tags before caret and move caret to the prev block', function () {
      createEditorWithTextBlocks([
        '1',
        '<b></b>2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last() // select second block
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{leftArrow}'); // move to the prev block

      /**
       * Caret is set to the end of the previous block
       */
      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(1);
            });
        });
    });
    it('<b></b>&nbsp;| — should move caret over the visible space and then to the prev block', function () {
      createEditorWithTextBlocks([
        '1',
        '<b></b>&nbsp;2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{leftArrow}') // move caret over nbsp
        .type('{leftArrow}'); // move to the prev block

      /**
       * Caret is set to the end of the previous block
       */
      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(1);
            });
        });
    });

    it('&nbsp;<b></b>| — should ignore empty tag and move caret over the visible space. Then move to the prev block', function () {
      createEditorWithTextBlocks([
        '1',
        '<b></b>&nbsp;2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{leftArrow}') // ignore empty tag and move caret over nbsp
        .type('{leftArrow}'); // move to the prev block

      /**
       * Caret is set to the end of the previous block
       */
      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(1);
            });
        });
    });

    it(' &nbsp;| — should move over nbsp then ignore collapsed space and go to the prev block', function () {
      createEditorWithTextBlocks([
        '1',
        ' &nbsp;2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .last()
        .click()
        .type('{leftArrow}') // set caret before "2"
        .type('{leftArrow}') // move caret over nbsp
        .type('{leftArrow}'); // collapsed leading space → previous block

      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .first()
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(1);
            });
        });
    });
  });

  /**
   * In this test we check case:
   *
   * Text Block №1
   * Delimiter
   * Text Block №2
   *
   * we set caret to the start of the Text Block №2 and press Left Arrow
   *
   * Expected: Delimiter is selected
   *
   * Then we press Left Arrow again
   *
   * Expected: Caret is set to the end of the Text Block №1
   */
  it('should move caret to the prev block if currently focused block is contentless (Delimiter)', function () {
    cy.createEditor({
      tools: {
        delimiter: ContentlessToolMock,
      },
      data: {
        blocks: [
          {
            id: 'block1',
            type: 'paragraph',
            data: {
              text: '1',
            },
          },
          {
            id: 'block2',
            type: 'delimiter',
            data: {},
          },
          {
            id: 'block3',
            type: 'paragraph',
            data: {
              text: '2',
            },
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .last()
      .as('thirdBlock')
      .click()
      .type('{moveToStart}') // set caret before "2"
      .type('{leftArrow}'); // navigate to the Delimiter

    /**
     * We navigated to the Delimiter and it is highlighted
     */
    cy.get('[data-cy=editorjs]')
      .find('div[data-cy-type=contentless-tool]')
      .parents('.ce-block')
      .as('delimiterBlock')
      .should('have.class', 'ce-block--selected');

    /**
     * Now press Left again and we should be navigated to the end of the previous block
     */
    cy.get('@thirdBlock')
      .type('{leftArrow}');

    /**
     * Delimiter is not selected anymore
     */
    cy.get('@delimiterBlock')
      .should('not.have.class', 'ce-block--selected');

    /**
     * Caret is set to the end of the first block
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('[data-cy=editorjs]')
          .find('.ce-paragraph')
          .first()
          .should(($block) => {
            expect($block[0].contains(range.startContainer)).to.be.true;
            expect(range.startOffset).to.eq(1);
          });
      });
  });

  describe('ArrowLeft □|abc', function () {
    /**
     * P15: <p>□|abc</p>
     * Collapsed leading space is absent — first ArrowLeft leaves to Previous.
     */
    it('should move to the previous block when the leading space is collapsed', function () {
      createPlaygroundCase(' abc');
      press(inText('abc', 0), 'ArrowLeft');
      expectBlocks([
        'Previous',
        ' abc',
        'Next',
      ]);
      expectCaret(0, 'Previous', 'Previous'.length);
    });
  });

  describe('ArrowLeft □|abc□', function () {
    /**
     * P17: <p>□|abc□</p>
     * Collapsed leading space is absent — first ArrowLeft leaves to Previous.
     */
    it('should move to the previous block when the leading space is collapsed', function () {
      createPlaygroundCase(' abc ');
      press(inFirstChild(1), 'ArrowLeft');
      expectBlocks([
        'Previous',
        ' abc ',
        'Next',
      ]);
      expectCaret(0, 'Previous', 'Previous'.length);
    });
  });

  describe('ArrowLeft □|<br>□', function () {
    /**
     * P22: <p>□|<br>□</p>
     * First empty line — first ArrowLeft leaves to Previous.
     */
    it('should move to the previous block on the first press', function () {
      createPlaygroundCase(' <br> ');
      press(inFirstChild(0), 'ArrowLeft');
      expectBlocks([
        'Previous',
        ' <br> ',
        'Next',
      ]);
      expectCaret(0, 'Previous', 'Previous'.length);
    });
  });

  describe('ArrowLeft |Next after □<br>□', function () {
    /**
     * P22: <p>Previous</p><p>□<br>□</p><p>|Next</p>
     * First ArrowLeft enters P22 (normalizing □<br>□ → `<br><br>` like merge); further presses
     * must cross both empty lines and land at the end of Previous.
     */
    it('should travel through the spaced soft-break block to the end of Previous', function () {
      createPlaygroundCase(' <br> ');
      press(inText('Next', 0), 'ArrowLeft', 2);
      expectBlocks([
        'Previous',
        '<br><br>',
        'Next',
      ]);
      cy.get('[data-cy=editorjs]')
        .find('.ce-block')
        .eq(1)
        .should(($block) => {
          const selection = $block[0].ownerDocument.getSelection();

          expect($block[0].contains(selection.anchorNode)).to.be.true;
        });

      /**
       * One left onto the first empty line, one left at the block start → Previous end
       * (same as `<br><br>`).
       */
      pressArrowLeftWithNativeMove();
      pressArrowLeftWithNativeMove();

      expectBlocks([
        'Previous',
        '<br><br>',
        'Next',
      ]);
      expectCaret(0, 'Previous', 'Previous'.length);
    });
  });
});
