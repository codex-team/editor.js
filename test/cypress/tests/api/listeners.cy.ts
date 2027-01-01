import type { API, BlockToolConstructorOptions } from '../../../../types';
import ToolMock from '../../fixtures/tools/ToolMock';

/**
 * Test cases for the Listeners API.
 */
describe('Listeners API', () => {
  it('should allow the same handler to be registered again after offById', () => {
    let listeners: API['listeners'];

    /**
     * Capture the public API provided to a block tool.
     */
    class ListenerTool extends ToolMock {
      /**
       * @param options - tool constructor options
       */
      constructor(options: BlockToolConstructorOptions) {
        super(options);
        listeners = options.api.listeners;
      }
    }

    cy.createEditor({
      tools: { listener: ListenerTool },
      data: {
        blocks: [
          {
            type: 'listener',
            data: {},
          },
        ],
      },
    }).then(() => {
      const button = document.createElement('button');
      const handler = cy.spy();
      const id = listeners.on(button, 'click', handler, true);

      button.click();
      expect(handler).to.have.been.calledOnce;

      listeners.offById(id);
      button.click();
      expect(handler).to.have.been.calledOnce;

      const newId = listeners.on(button, 'click', handler, true);

      listeners.offById(id);
      button.click();
      expect(handler).to.have.been.calledTwice;

      listeners.offById(newId);
      button.click();
      expect(handler).to.have.been.calledTwice;
    });
  });
});
