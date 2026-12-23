import type {
  BlockTool,
  BlockToolConstructorOptions,
  ConversionConfig,
  SanitizerConfig
} from '../../../../types';

/**
 * Tool data: HTML string in `text`
 */
interface OwnElementSaveData {
  text: string;
}

/**
 * Mergeable line-break tool whose `save()` requires the element from its own
 * `render()`. Used to prove first-line Delete merge never calls `save()` on a
 * temporary wrapper (conversion path), and that without import conversion the
 * editor falls back to a whole-block merge that still uses the real root.
 */
export default class ToolWithOwnElementSave implements BlockTool {
  /**
   * Allow soft breaks inside the contenteditable
   */
  public static get enableLineBreaks(): boolean {
    return true;
  }

  /**
   * String import/export so first-line merge can use conversionConfig.import
   */
  public static get conversionConfig(): ConversionConfig {
    return {
      export: 'text',
      import: 'text',
    };
  }

  /**
   * Allow soft breaks in saved HTML
   */
  public static get sanitize(): SanitizerConfig {
    return {
      text: {
        br: true,
      },
    };
  }

  /**
   * Element returned by render()
   */
  private element: HTMLElement | null = null;

  /**
   * Saved / constructor data
   */
  private data: OwnElementSaveData;

  /**
   * @param options - Editor.js tool constructor options
   */
  constructor(options: BlockToolConstructorOptions<OwnElementSaveData>) {
    this.data = options.data ?? { text: '' };
  }

  /**
   * Single contenteditable marked as this instance's root
   */
  public render(): HTMLElement {
    const contenteditable = document.createElement('div');

    contenteditable.contentEditable = 'true';
    contenteditable.dataset.cy = 'own-element-save-tool';
    contenteditable.dataset.ownRoot = 'true';
    contenteditable.innerHTML = this.data.text ?? '';
    this.element = contenteditable;

    return contenteditable;
  }

  /**
   * Requires the element from render(); throws on a foreign node
   * @param block - element to serialize
   */
  public save(block: HTMLElement): OwnElementSaveData {
    if (block !== this.element) {
      throw new Error('ToolWithOwnElementSave.save() received a foreign element');
    }

    if (block.dataset.ownRoot !== 'true') {
      throw new Error('ToolWithOwnElementSave.save() missing own-root marker');
    }

    return {
      text: block.innerHTML,
    };
  }

  /**
   * Append merged HTML into this block's root
   * @param data - data from the other block / first-line conversion
   */
  public merge(data: OwnElementSaveData): void {
    if (this.element === null) {
      return;
    }

    this.element.insertAdjacentHTML('beforeend', data.text ?? '');
  }
}

/**
 * Same as {@link ToolWithOwnElementSave} but without conversionConfig, so
 * first-line Delete falls back to a whole-block merge (save still sees render()).
 */
export class ToolWithOwnElementSaveNoConversion extends ToolWithOwnElementSave {
  /**
   * No import/export — forces whole-block merge for multi-line Delete
   */
  public static get conversionConfig(): ConversionConfig {
    return {};
  }
}
