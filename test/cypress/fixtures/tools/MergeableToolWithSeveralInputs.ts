import type { BlockToolData, ConversionConfig } from '../../../../types';
import ToolWithSeveralInputs from './ToolWithSeveralInputs';

/**
 * Multi-input tool that can merge into its own last field (for same-tool first-line Delete).
 */
export default class MergeableToolWithSeveralInputs extends ToolWithSeveralInputs {
  /**
   * Import HTML fragments as `text` so first-line Delete can use conversionConfig
   * instead of calling save() on a temporary wrapper.
   */
  public static get conversionConfig(): ConversionConfig {
    return {
      export: ToolWithSeveralInputs.conversionConfig.export,
      import: 'text',
    };
  }

  private root: HTMLElement | null = null;

  /**
   * @param block - rendered root from render()
   */
  public save(block: HTMLElement): BlockToolData {
    this.root = block;

    return super.save(block);
  }

  /**
   * Append merged text into the last input (caption), matching merge-into-last-field tools
   * @param data - incoming block data
   */
  public merge(data: BlockToolData): void {
    const root = this.root;
    const caption = root?.querySelectorAll('[contenteditable=true]')[1] as HTMLElement | undefined;
    const chunk = typeof data.text === 'string' ? data.text : '';

    if (caption === undefined) {
      return;
    }

    if (chunk === '') {
      return;
    }

    caption.insertAdjacentHTML('beforeend', chunk);
  }

  /**
   * Keep a handle on the rendered root for merge()
   */
  public render(): HTMLElement {
    this.root = super.render();

    return this.root;
  }
}
