import type { BlockTool, BlockToolData, PasteConfig, PasteEvent } from '../../../../types';

/**
 * Create a Block Tool that claims the passed tags
 * @param dataCy - data-cy value of the rendered block
 * @param tags - tags the Tool claims. Lower case by default, since Tools can declare tags in any case
 */
export default function createTagTool(dataCy: string, tags: string[] = [ 'h2' ]): new () => BlockTool {
  /**
   * Tool that stores text of the pasted element
   */
  return class TagTool implements BlockTool {
    /**
     * Handle paste of the claimed tags
     */
    public static get pasteConfig(): PasteConfig {
      return {
        tags,
      };
    }

    private data: BlockToolData = { text: '' };
    private element: HTMLElement | null = null;

    /**
     * Store text of the pasted element
     * @param event - paste event with the element
     */
    public onPaste(event: PasteEvent): void {
      if ('data' in event.detail) {
        this.data = { text: event.detail.data.textContent ?? '' };

        if (this.element) {
          this.element.textContent = event.detail.data.textContent ?? '';
        }
      }
    }

    /**
     * Render a marker block
     */
    public render(): HTMLElement {
      this.element = document.createElement('div');
      this.element.dataset.cy = dataCy;
      this.element.textContent = typeof this.data.text === 'string' ? this.data.text : '';

      return this.element;
    }

    /**
     * Save the stored text
     */
    public save(): BlockToolData {
      return this.data;
    }
  };
}
