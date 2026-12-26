import type { BlockTool, BlockToolData } from '../../../../types';

/**
 * Tool that opts out of Editor paste handling
 */
export default class PasteConfigFalseTool implements BlockTool {
  /**
   * Leave paste to the browser and the Tool
   */
  public static get pasteConfig(): false {
    return false;
  }

  /**
   * Render a contenteditable marker
   */
  public render(): HTMLElement {
    const element = document.createElement('div');

    element.dataset.cy = 'paste-config-false-tool';
    element.contentEditable = 'true';

    return element;
  }

  /**
   * Save the marker text
   * @param element - rendered block
   */
  public save(element: HTMLElement): BlockToolData {
    return {
      text: element.textContent ?? '',
    };
  }
}
