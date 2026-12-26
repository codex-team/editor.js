import type { BlockTool, BlockToolData } from '../../../../types';

/**
 * Tool with a native textarea so paste should stay with the browser
 */
export default class NativeInputTool implements BlockTool {
  /**
   * Render a textarea
   */
  public render(): HTMLElement {
    const input = document.createElement('textarea');

    input.dataset.cy = 'native-input-tool';

    return input;
  }

  /**
   * Save the textarea value
   * @param element - rendered textarea
   */
  public save(element: HTMLElement): BlockToolData {
    return {
      text: (element as HTMLTextAreaElement).value,
    };
  }
}
