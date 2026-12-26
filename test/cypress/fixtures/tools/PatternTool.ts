import type { BlockTool, BlockToolData, PasteConfig } from '../../../../types';

/**
 * Tool that converts a pasted token into its own block
 */
export default class PatternTool implements BlockTool {
  /**
   * Match the whole pasted string
   */
  public static get pasteConfig(): PasteConfig {
    return {
      patterns: {
        token: /^paste-pattern$/,
        letters: /^x+$/,
      },
    };
  }

  private element: HTMLElement | null = null;

  /**
   * Patterns are collected only when the Tool implements onPaste
   */
  public onPaste(): void {
    if (this.element) {
      this.element.textContent = 'matched';
    }
  }

  /**
   * Render a marker block
   */
  public render(): HTMLElement {
    this.element = document.createElement('div');
    this.element.dataset.cy = 'pattern-tool';
    this.element.textContent = 'matched';

    return this.element;
  }

  /**
   * Keep the matched marker
   */
  public save(): BlockToolData {
    return {
      text: 'matched',
    };
  }
}
