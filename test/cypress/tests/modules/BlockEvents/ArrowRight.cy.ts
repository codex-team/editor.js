import { createEditorWithTextBlocks } from '../../../support/utils/createEditorWithTextBlocks';
import ContentlessToolMock from '../../../fixtures/tools/ContentlessTool';
import {
  createPlaygroundCase,
  expectBlocks,
  expectCaret,
  inFirstChild,
  inText,
  press
} from '../../../support/utils/playgroundWhitespacePress';

describe('Arrow Right', function () {
  describe('starting whitespaces handling', function () {
    it('|&nbsp; — should natively move caret over the visible space. Then move to the next block', function () {
      createEditorWithTextBlocks([
        '1&nbsp;',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first() // select first block
        .as('firstBlock')
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1"
        .type('{rightArrow}') // move caret over nbsp
        .type('{rightArrow}'); // move to the next block

      /**
       * Caret is set to the start of the next block
       */
      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .last()
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(0);
            });
        });
    });

    it('"| " — should ignore a collapsed trailing space and move to the next block', function () {
      createEditorWithTextBlocks([
        '1 ',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1"
        .type('{rightArrow}'); // collapsed space → at end → next block

      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .last()
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(0);
            });
        });
    });

    it('|<b></b> — should ignore empty tags after caret and move caret to the next block', function () {
      createEditorWithTextBlocks([
        '1<b></b>',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1"
        .type('{rightArrow}'); // ignore empty tag and move to the next block

      /**
       * Caret is set to the start of the next block
       */
      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .last()
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(0);
            });
        });
    });
    it('|&nbsp;<b></b> — should move caret over the visible space and then to the next block', function () {
      createEditorWithTextBlocks([
        '1&nbsp;<b></b>',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1"
        .type('{rightArrow}') // move caret over nbsp
        .type('{rightArrow}'); // move to the next block

      /**
       * Caret is set to the start of the next block
       */
      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .last()
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(0);
            });
        });
    });

    it('|<b></b>&nbsp; — should ignore empty tag and move caret over the visible space. Then move to the next block', function () {
      createEditorWithTextBlocks([
        '1<b></b>&nbsp;',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1"
        .type('{rightArrow}') // ignore empty tag and move caret over nbsp
        .type('{rightArrow}'); // move to the next block

      /**
       * Caret is set to the start of the next block
       */
      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .last()
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(0);
            });
        });
    });

    it('"|&nbsp; " — should move over nbsp then ignore collapsed space and go to the next block', function () {
      createEditorWithTextBlocks([
        '1&nbsp; ',
        '2',
      ]);

      cy.get('[data-cy=editorjs]')
        .find('.ce-paragraph')
        .first()
        .click()
        .type('{moveToStart}')
        .type('{rightArrow}') // set caret after "1"
        .type('{rightArrow}') // move caret over nbsp
        .type('{rightArrow}'); // collapsed trailing space → next block

      cy.window()
        .then((window) => {
          const selection = window.getSelection();
          const range = selection.getRangeAt(0);

          cy.get('[data-cy=editorjs]')
            .find('.ce-paragraph')
            .last()
            .should(($block) => {
              expect($block[0].contains(range.startContainer)).to.be.true;
              expect(range.startOffset).to.eq(0);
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
   * we set caret to the end of the Text Block №1 and press Right Arrow
   *
   * Expected: Delimiter is selected
   *
   * Then we press Right Arrow again
   *
   * Expected: Caret is set to the start of the Text Block №2
   */
  it('should move caret to the next block if currently focused block is contentless (Delimiter)', function () {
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
      .first()
      .as('firstBlock')
      .click() // caret at the end
      .type('{rightArrow}'); // navigate to the Delimiter

    /**
     * We navigated to the Delimiter and it is highlighted
     */
    cy.get('[data-cy=editorjs]')
      .find('div[data-cy-type=contentless-tool]')
      .parents('.ce-block')
      .as('delimiterBlock')
      .should('have.class', 'ce-block--selected');

    /**
     * Now press Right again and we should be navigated to the start of the next block
     */
    cy.get('@firstBlock')
      .type('{rightArrow}');

    /**
     * Delimiter is not selected anymore
     */
    cy.get('@delimiterBlock')
      .should('not.have.class', 'ce-block--selected');

    /**
     * Caret is set to the start of the next block
     */
    cy.window()
      .then((window) => {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);

        cy.get('[data-cy=editorjs]')
          .find('.ce-paragraph')
          .last()
          .should(($block) => {
            expect($block[0].contains(range.startContainer)).to.be.true;
            expect(range.startOffset).to.eq(0);
          });
      });
  });

  describe('ArrowRight abc|□', function () {
    /**
     * P16: <p>abc|□</p>
     * Collapsed trailing space is absent — first ArrowRight leaves to Next.
     */
    it('should move to the next block when the trailing space is collapsed', function () {
      createPlaygroundCase('abc ');
      press(inText('abc', 'end'), 'ArrowRight');
      expectBlocks([
        'Previous',
        'abc ',
        'Next',
      ]);
      expectCaret(2, 'Next', 0);
    });
  });

  describe('ArrowRight □abc|□', function () {
    /**
     * P17: <p>□abc|□</p>
     * Collapsed trailing space is absent — first ArrowRight leaves to Next.
     */
    it('should move to the next block when the trailing space is collapsed', function () {
      createPlaygroundCase(' abc ');
      press(inText('abc', 'end'), 'ArrowRight');
      expectBlocks([
        'Previous',
        ' abc ',
        'Next',
      ]);
      expectCaret(2, 'Next', 0);
    });
  });

  describe('ArrowRight □|□□', function () {
    /**
     * P21: <p>□|□□</p>
     * Space-only content is collapsed — first ArrowRight leaves to Next.
     */
    it('should move to the next block when the content is only collapsed spaces', function () {
      createPlaygroundCase('   ');
      press(inFirstChild(1), 'ArrowRight');
      expectBlocks([
        'Previous',
        '   ',
        'Next',
      ]);
      expectCaret(2, 'Next', 0);
    });
  });

  describe('ArrowRight □<br>□|', function () {
    /**
     * P22: <p>□<br>□|</p>
     * Last empty line — first ArrowRight leaves to Next.
     */
    it('should move to the next block on the first press', function () {
      createPlaygroundCase(' <br> ');
      press((el) => {
        const textNodes = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);

        return [textNodes[1], 1];
      }, 'ArrowRight');
      expectBlocks([
        'Previous',
        ' <br> ',
        'Next',
      ]);
      expectCaret(2, 'Next', 0);
    });
  });
});
