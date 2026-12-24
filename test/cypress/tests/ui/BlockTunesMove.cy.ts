import type EditorJS from '../../../../types/index';

const PAGE_SCROLL = 300;
const CONTAINER_SCROLL = 200;
const BLOCKS_COUNT = 20;

/**
 * Creates an Editor with several Blocks on a page that is long enough to be scrolled
 *
 * @param containerStyles - if passed, the Editor will be placed in the container with these styles
 * @param blocksCount - number of Blocks to create
 */
function createEditorOnLongPage(containerStyles?: Partial<CSSStyleDeclaration>, blocksCount = BLOCKS_COUNT): void {
  cy.createEditor({
    data: {
      blocks: Array.from({ length: blocksCount }, (_, index) => ({
        type: 'paragraph',
        data: { text: `Block ${index}` },
      })),
    },
  }).as('editorInstance');

  cy.document().then((doc) => {
    const editorElement = doc.getElementById('editorjs');
    const spacer = doc.createElement('div');

    spacer.style.height = '3000px';
    doc.body.appendChild(spacer);

    if (containerStyles !== undefined) {
      const container = doc.createElement('div');

      container.dataset.cy = 'container';
      Object.assign(container.style, containerStyles);
      container.appendChild(editorElement);
      doc.body.appendChild(container);
    }
  });
}

/**
 * Opens Block Tunes of the passed Block and clicks on the Tune.
 * Clicks do not scroll anything, so only the Tune can change scroll positions
 *
 * @param blockIndex - index of the Block to move
 * @param tuneName - name of the Tune to click
 */
function clickTune(blockIndex: number, tuneName: 'move-up' | 'move-down'): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(blockIndex)
    .click({ scrollBehavior: false });

  cy.get('[data-cy=editorjs]')
    .find('.ce-toolbar__settings-btn')
    .click({ scrollBehavior: false });

  cy.get('[data-cy=editorjs]')
    .find(`[data-item-name=${tuneName}]`)
    .click({ scrollBehavior: false });
}

/**
 * Checks that the Block with the passed text is placed at the passed index
 *
 * @param text - text of the Block
 * @param index - expected index
 */
function checkBlockIndex(text: string, index: number): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block')
    .eq(index)
    .should('have.text', text);
}

describe('Moving Blocks via Block Tunes', () => {
  const cases = [
    {
      tune: 'move-up' as const,
      newIndex: 9,
      direction: -1,
    },
    {
      tune: 'move-down' as const,
      newIndex: 11,
      direction: 1,
    },
  ];

  cases.forEach(({ tune, newIndex, direction }) => {
    describe(tune, () => {
      it('should scroll the modal and not the page behind it', () => {
        createEditorOnLongPage({
          position: 'fixed',
          top: '20px',
          left: '20px',
          width: '700px',
          height: '500px',
          overflowY: 'auto',
        });

        cy.scrollTo(0, PAGE_SCROLL);
        cy.get('[data-cy=container]').scrollTo(0, CONTAINER_SCROLL);

        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(newIndex)
          .invoke('outerHeight')
          .then((height) => {
            clickTune(10, tune);
            checkBlockIndex('Block 10', newIndex);

            cy.window().its('scrollY')
              .should('eq', PAGE_SCROLL);
            cy.get('[data-cy=container]')
              .invoke('scrollTop')
              .should('be.closeTo', CONTAINER_SCROLL + direction * Number(height), 1);
          });
      });

      it('should not scroll the page when the modal has nothing to scroll', () => {
        createEditorOnLongPage({
          position: 'fixed',
          top: '20px',
          left: '20px',
          width: '700px',
        }, 3);

        cy.scrollTo(0, PAGE_SCROLL);

        clickTune(1, tune);
        checkBlockIndex('Block 1', 1 + direction);

        cy.window().its('scrollY')
          .should('eq', PAGE_SCROLL);
      });

      it('should scroll the page when the Editor is placed directly on it', () => {
        createEditorOnLongPage();

        cy.scrollTo(0, PAGE_SCROLL);

        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(newIndex)
          .invoke('outerHeight')
          .then((height) => {
            clickTune(10, tune);
            checkBlockIndex('Block 10', newIndex);

            cy.window().its('scrollY')
              .should('be.closeTo', PAGE_SCROLL + direction * Number(height), 1);
          });
      });
    });
  });

  it('should keep the moved Block in place when the next one is below the visible area', () => {
    createEditorOnLongPage(undefined, 60);

    /**
     * Put the bottom edge of the Block to the bottom edge of the window, so the next Block is not visible
     */
    cy.get<EditorJS>('@editorInstance').then((editor) => {
      editor.blocks.getBlockByIndex(50).holder.scrollIntoView({ block: 'end' });
    });

    cy.window().its('scrollY')
      .then((initialScroll) => {
        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .eq(51)
          .invoke('outerHeight')
          .then((height) => {
            clickTune(50, 'move-down');
            checkBlockIndex('Block 50', 51);

            cy.window().its('scrollY')
              .should('be.closeTo', Number(initialScroll) + Number(height), 1);
          });
      });
  });
});
