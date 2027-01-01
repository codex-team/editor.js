import type { BlockTool, BlockToolConstructorOptions, BlockToolData, ConversionConfig, SanitizerConfig } from '../../../../types';

/**
 * Multi-input tool (quote-like): first contenteditable is "text", second is "caption".
 * No merge() — conversionConfig.export only — so Backspace into this block from the next
 * cannot merge (target not mergeable), while Delete from a mergeable previous can import it.
 */
export default class ToolWithSeveralInputs implements BlockTool {
  /**
   * Allow soft breaks inside each field
   */
  public static get enableLineBreaks(): boolean {
    return true;
  }

  /**
   * Export text (+ caption) for conversion; no import needed for Delete-into-this tests
   */
  public static get conversionConfig(): ConversionConfig {
    return {
      export: (data: BlockToolData): string => {
        const text = typeof data.text === 'string' ? data.text : '';
        const caption = typeof data.caption === 'string' ? data.caption : '';

        if (caption === '') {
          return text;
        }

        return `${text}\n${caption}`;
      },
    };
  }

  /**
   * Preserve br in both fields
   */
  public static get sanitize(): SanitizerConfig {
    return {
      br: true,
    };
  }

  private data: BlockToolData;
  private textInput: HTMLDivElement | null = null;
  private captionInput: HTMLDivElement | null = null;

  /**
   * @param options - tool constructor options
   */
  constructor(options: BlockToolConstructorOptions) {
    this.data = options.data || {};
  }

  /**
   * Two contenteditables: text then caption
   */
  public render(): HTMLElement {
    const container = document.createElement('div');

    container.dataset.cy = 'several-inputs-tool';

    this.textInput = document.createElement('div');
    this.captionInput = document.createElement('div');

    this.textInput.contentEditable = 'true';
    this.captionInput.contentEditable = 'true';
    this.textInput.dataset.cy = 'several-inputs-text';
    this.captionInput.dataset.cy = 'several-inputs-caption';

    this.textInput.innerHTML = typeof this.data.text === 'string' ? this.data.text : '';
    this.captionInput.innerHTML = typeof this.data.caption === 'string' ? this.data.caption : '';

    container.append(this.textInput, this.captionInput);

    return container;
  }

  /**
   * @param block - rendered root
   */
  public save(block: HTMLElement): BlockToolData {
    const inputs = block.querySelectorAll('[contenteditable=true]');

    return {
      text: inputs[0]?.innerHTML ?? '',
      caption: inputs[1]?.innerHTML ?? '',
    };
  }
}
