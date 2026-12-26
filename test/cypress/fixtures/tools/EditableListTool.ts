import type { PasteConfig, PasteEvent } from '../../../../types';
import ToolWithLineBreaks from './ToolWithLineBreaks';

/**
 * List-like Tool: claims list tags, has a single contenteditable when empty and allows line breaks
 */
export default class EditableListTool extends ToolWithLineBreaks {
  /**
   * Handle paste of lists
   */
  public static get pasteConfig(): PasteConfig {
    return {
      tags: ['UL', 'OL', 'LI'],
    };
  }

  private element: HTMLElement | null = null;

  /**
   * Render the pasted list
   * @param event - paste event with the list element
   */
  public onPaste(event: PasteEvent): void {
    if ('data' in event.detail && typeof event.detail.data !== 'string' && this.element) {
      this.element.innerHTML = event.detail.data.innerHTML;
    }
  }

  /**
   * Renders contenteditable with a data-cy attribute for tests
   */
  public render(): HTMLElement {
    this.element = super.render();
    this.element.dataset.cy = 'editable-list-tool';

    return this.element;
  }
}
