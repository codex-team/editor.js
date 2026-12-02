import type { PopoverItemParams } from '../../../../types/index.js';

/**
 * Mock of some Block Tool
 */
class SomePlugin {
  /**
   * Event handler to be spied in test
   */
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  public static pluginInternalKeydownHandler(): void {}

  /**
   * Mocked render method
   */
  public render(): HTMLElement {
    const wrapper = document.createElement('div');

    wrapper.classList.add('cdx-some-plugin');
    wrapper.contentEditable = 'true';
    wrapper.addEventListener('keydown', SomePlugin.pluginInternalKeydownHandler);

    return wrapper;
  }

  /**
   * Used to display our tool in the Toolbox
   */
  public static get toolbox(): PopoverItemParams {
    return {
      icon: '₷',
      title: 'Some tool',
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      onActivate: (): void => {},
    };
  }

  /**
   * Extracts data from the plugin's UI
   */
  public save(): {data: string} {
    return {
      data: '123',
    };
  }
}

describe('Flipper', () => {
  const ARROW_DOWN_KEY_CODE = 40;
  const ENTER_KEY_CODE = 13;
  const ESCAPE_KEY_CODE = 27;

  it('should prevent plugins event handlers from being called while keyboard navigation', () => {
    const sampleText = 'sample text';

    cy.createEditor({
      tools: {
        sometool: SomePlugin,
      },
      data: {
        blocks: [
          {
            type: 'sometool',
            data: {
            },
          },
        ],
      },
    });

    cy.spy(SomePlugin, 'pluginInternalKeydownHandler');

    cy.get('[data-cy=editorjs]')
      .get('.cdx-some-plugin')
      .as('pluginInput')
      .click()
      .type(sampleText)
      .wait(100);

    // Try to delete the block via keyboard
    cy.get('[data-cy=editorjs]')
      .get('.cdx-some-plugin')
      // Open tunes menu
      .trigger('keydown', { code: 'Slash',
        ctrlKey: true })
      // Navigate to delete button (the second button)
      .trigger('keydown', { keyCode: ARROW_DOWN_KEY_CODE })
      .trigger('keydown', { keyCode: ARROW_DOWN_KEY_CODE });

    /**
     * Check whether we focus the Delete Tune or not
     */
    cy.get('[data-item-name="delete"]')
      .should('have.class', 'ce-popover-item--focused');

    cy.get('[data-cy=editorjs]')
      .get('.cdx-some-plugin')
      // Click delete
      .trigger('keydown', { keyCode: ENTER_KEY_CODE })
      // // Confirm delete
      .trigger('keydown', { keyCode: ENTER_KEY_CODE });

    expect(SomePlugin.pluginInternalKeydownHandler).to.have.not.been.called;
  });

  it('should not flip when shift key is pressed', () => {
    cy.createEditor({
      data: {
        blocks: [
          {
            type: 'paragraph',
            data: {
              text: 'Workspace in classic editors is made of a single contenteditable element, used to create different HTML markups. Editor.js workspace consists of separate Blocks: paragraphs, headings, images, lists, quotes, etc. Each of them is an independent contenteditable element (or more complex structure) provided by Plugin and united by Editor\'s Core.',
            },
          },
        ],
      },
      autofocus: true,
    });

    cy.get('[data-cy=editorjs]')
      .get('.ce-paragraph')
      .as('paragraph')
      .selectTextByOffset([0, 10])
      .wait(200);

    cy.get('@paragraph')
      .trigger('keydown', { keyCode: ARROW_DOWN_KEY_CODE,
        shiftKey: true });

    // eslint-disable-next-line cypress/require-data-selectors
    cy.get('[data-cy="inline-toolbar"]')
      .get('.ce-popover--opened')
      .as('popover')
      .should('exist');

    cy.get('@popover')
      .get('.ce-popover-item--focused')
      .should('not.exist');
  });

  it('should not leave keydown listeners on the document after the popover is closed', () => {
    const keydownListeners = new Set<unknown>();

    cy.createEditor({
      data: {
        blocks: [
          {
            type: 'paragraph',
            data: {
              text: 'sample text',
            },
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .find('.ce-paragraph')
      .as('paragraph')
      .click();

    cy.document().then((doc) => {
      const addEventListener = doc.addEventListener.bind(doc);
      const removeEventListener = doc.removeEventListener.bind(doc);

      cy.stub(doc, 'addEventListener').callsFake((type, listener, options) => {
        addEventListener(type, listener, options);

        if (type === 'keydown' && options === true) {
          keydownListeners.add(listener);
        }
      });

      cy.stub(doc, 'removeEventListener').callsFake((type, listener, options) => {
        removeEventListener(type, listener, options);

        if (type === 'keydown' && options === true) {
          keydownListeners.delete(listener);
        }
      });
    });

    for (let i = 0; i < 3; i++) {
      // Open Block Tunes
      cy.get('@paragraph')
        .trigger('keydown', { code: 'Slash',
          ctrlKey: true });

      cy.get('[data-cy=block-tunes] .ce-popover--opened')
        .should('exist')
        .then(() => {
          expect(keydownListeners.size).to.equal(1);
        });

      // Close Block Tunes
      cy.get('@paragraph')
        .trigger('keydown', { keyCode: ESCAPE_KEY_CODE });

      cy.get('[data-cy=block-tunes] .ce-popover--opened')
        .should('not.exist')
        .then(() => {
          expect(keydownListeners.size).to.equal(0);
        });
    }
  });
});
