import Module from '../__module';
import { CriticalError } from '../errors/critical';

/**
 * @module ReadOnly
 *
 * Has one important method:
 *    - {Function} toggleReadonly - Set read-only mode or toggle current state
 * @version 1.0.0
 * @typedef {ReadOnly} ReadOnly
 * @property {boolean} readOnlyEnabled - read-only state
 */
export default class ReadOnly extends Module {
  /**
   * Array of tools name which don't support read-only mode
   */
  private toolsDontSupportReadOnly: string[] = [];

  /**
   * Value to track read-only state
   *
   * @type {boolean}
   */
  private readOnlyEnabled = false;

  /**
   * Autofocus was skipped on initialization because of read-only mode and should be applied once
   *
   * @type {boolean}
   */
  private autofocusPending = false;

  /**
   * Returns state of read only mode
   */
  public get isEnabled(): boolean {
    return this.readOnlyEnabled;
  }

  /**
   * Set initial state
   */
  public async prepare(): Promise<void> {
    const { Tools } = this.Editor;
    const { blockTools } = Tools;
    const toolsDontSupportReadOnly: string[] = [];

    Array
      .from(blockTools.entries())
      .forEach(([name, tool]) => {
        if (!tool.isReadOnlySupported) {
          toolsDontSupportReadOnly.push(name);
        }
      });

    this.toolsDontSupportReadOnly = toolsDontSupportReadOnly;

    if (this.config.readOnly && toolsDontSupportReadOnly.length > 0) {
      this.throwCriticalError();
    }

    this.toggle(this.config.readOnly, true);

    this.autofocusPending = this.config.autofocus === true && this.config.readOnly === true;
  }

  /**
   * Set read-only mode or toggle current state
   * Call all Modules `toggleReadOnly` method and re-render Editor
   *
   * @param state - (optional) read-only state or toggle
   * @param isInitial - (optional) true when editor is initializing
   */
  public async toggle(state = !this.readOnlyEnabled, isInitial = false): Promise<boolean> {
    if (state && this.toolsDontSupportReadOnly.length > 0) {
      this.throwCriticalError();
    }

    const oldState = this.readOnlyEnabled;

    this.readOnlyEnabled = state;

    this.toggleModulesReadOnly(state);

    /**
     * If new state equals old one, do not re-render blocks
     */
    if (oldState === state) {
      return this.readOnlyEnabled;
    }

    /**
     * Do not re-render blocks if it's initial call
     */
    if (isInitial) {
      return this.readOnlyEnabled;
    }

    /**
     * Mutex for modifications observer to prevent onChange call when read-only mode is enabled
     */
    this.Editor.ModificationsObserver.disable();

    try {
      /**
       * Save current Editor Blocks and render again
       */
      const savedBlocks = await this.Editor.Saver.save();

      await this.Editor.BlockManager.clear();
      await this.Editor.Renderer.render(savedBlocks.blocks);

      this.Editor.ModificationsObserver.enable();

      /**
       * Restore autofocus skipped on initialization because of read-only mode
       */
      const firstBlock = this.Editor.BlockManager.blocks[0];

      if (!this.readOnlyEnabled && this.autofocusPending) {
        this.autofocusPending = false;

        if (firstBlock !== undefined) {
          this.Editor.Caret.setToBlock(firstBlock, this.Editor.Caret.positions.START);
        }
      }

      return this.readOnlyEnabled;
    } catch (error) {
      /**
       * If save fails, restore the previous read-only state
       */
      this.readOnlyEnabled = oldState;

      this.toggleModulesReadOnly(oldState);

      this.Editor.ModificationsObserver.enable();

      throw error;
    }
  }

  /**
   * Toggles read-only state for all Editor modules that support it
   *
   * @param state - read-only state to set
   */
  private toggleModulesReadOnly(state: boolean): void {
    for (const name in this.Editor) {
      /**
       * Verify module has method `toggleReadOnly` method
       */
      if (!this.Editor[name].toggleReadOnly) {
        continue;
      }

      /**
       * set or toggle read-only state
       */
      this.Editor[name].toggleReadOnly(state);
    }
  }

  /**
   * Throws an error about tools which don't support read-only mode
   */
  private throwCriticalError(): never {
    throw new CriticalError(
      `To enable read-only mode all connected tools should support it. Tools ${this.toolsDontSupportReadOnly.join(', ')} don't support read-only mode.`
    );
  }
}
