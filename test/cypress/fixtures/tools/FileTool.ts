import type { BlockTool, BlockToolData, PasteConfig, PasteEvent } from '../../../../types';

/**
 * Tool that accepts pasted image files
 */
export default class FileTool implements BlockTool {
  /**
   * Handle image files
   */
  public static get pasteConfig(): PasteConfig {
    return {
      files: {
        mimeTypes: [ 'image/*' ],
      },
    };
  }

  private data: BlockToolData = { name: '' };
  private element: HTMLElement | null = null;

  /**
   * Store the pasted file name
   * @param event - paste event with the file
   */
  public onPaste(event: PasteEvent): void {
    if (event.detail.file !== undefined) {
      this.data = { name: event.detail.file.name };

      if (this.element) {
        this.element.textContent = event.detail.file.name;
      }
    }
  }

  /**
   * Render a marker block
   */
  public render(): HTMLElement {
    this.element = document.createElement('div');
    this.element.dataset.cy = 'file-tool';
    this.element.textContent = typeof this.data.name === 'string' ? this.data.name : '';

    return this.element;
  }

  /**
   * Save the file name
   */
  public save(): BlockToolData {
    return this.data;
  }
}
