import ToolMock from './ToolMock';

/**
 * Tool with a single contenteditable that keeps native line breaks.
 * Browsers wrap each line created by Enter in such contenteditable in a <div>
 */
export default class ToolWithLineBreaks extends ToolMock {
  /**
   * Allow line breaks inside the Tool
   */
  public static get enableLineBreaks(): boolean {
    return true;
  }

  /**
   * Renders contenteditable with a data-cy attribute for tests
   */
  public render(): HTMLElement {
    const element = super.render();

    element.dataset.cy = 'line-breaks-tool';

    return element;
  }
}
