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
  const TAB_KEY_CODE = 9;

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

  it('should flip back when Shift+Tab is pressed', () => {
    cy.createEditor({
      data: {
        blocks: [
          {
            type: 'paragraph',
            data: {
              text: 'Some text',
            },
          },
        ],
      },
    });

    cy.get('[data-cy=editorjs]')
      .get('.ce-paragraph')
      .click()
      // Open tunes menu
      .trigger('keydown', { code: 'Slash',
        ctrlKey: true })
      // Navigate to delete button (the second button)
      .trigger('keydown', { keyCode: TAB_KEY_CODE })
      .trigger('keydown', { keyCode: TAB_KEY_CODE });

    cy.get('[data-item-name="delete"]')
      .should('have.class', 'ce-popover-item--focused');

    cy.get('[data-cy=editorjs]')
      .get('.ce-paragraph')
      .trigger('keydown', { keyCode: TAB_KEY_CODE,
        shiftKey: true });

    cy.get('[data-item-name="move-up"]')
      .should('have.class', 'ce-popover-item--focused');

    cy.get('[data-item-name="delete"]')
      .should('not.have.class', 'ce-popover-item--focused');
  });

  it('should remove its document keydown listener when the popover closes', () => {
    /**
     * Keydown listeners bound to the document, with the capture flag
     * each one was added with. A removal only counts when its capture
     * flag matches, the same rule the browser applies.
     */
    const keydownListeners = new Map<EventListenerOrEventListenerObject, boolean>();

    const captureOf = (options?: boolean | EventListenerOptions): boolean => {
      return typeof options === 'boolean' ? options : options?.capture === true;
    };

    cy.window().then((window) => {
      const { document } = window;
      const addEventListener = document.addEventListener.bind(document);
      const removeEventListener = document.removeEventListener.bind(document);

      cy.stub(document, 'addEventListener').callsFake((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
        if (type === 'keydown') {
          keydownListeners.set(listener, captureOf(options));
        }

        addEventListener(type, listener, options);
      });

      cy.stub(document, 'removeEventListener').callsFake((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
        if (type === 'keydown' && keydownListeners.get(listener) === captureOf(options)) {
          keydownListeners.delete(listener);
        }

        removeEventListener(type, listener, options);
      });
    });

    cy.createEditor({
      data: {
        blocks: [
          {
            type: 'paragraph',
            data: {
              text: 'Some text',
            },
          },
        ],
      },
    });

    let listenersBeforeOpen = 0;

    cy.get('[data-cy=editorjs]')
      .get('.cdx-block')
      .click()
      .then(() => {
        listenersBeforeOpen = keydownListeners.size;
      });

    /** Open block tunes, which activates the popover flipper */
    cy.get('[data-cy=editorjs]')
      .get('.ce-toolbar__settings-btn')
      .click();

    cy.get('[data-cy=editorjs]')
      .get('.ce-popover--opened')
      .should('exist')
      .then(() => {
        expect(keydownListeners.size).to.be.greaterThan(listenersBeforeOpen);
      });

    /** Close block tunes again */
    cy.get('[data-cy=editorjs]')
      .get('.ce-toolbar__settings-btn')
      .click();

    cy.get('[data-cy=editorjs]')
      .get('.ce-popover--opened')
      .should('not.exist')
      .then(() => {
        expect(keydownListeners.size).to.eq(listenersBeforeOpen);
      });
  });
});
