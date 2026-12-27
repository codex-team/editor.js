import SelectionUtils from '../selection';
import $ from '../dom';

import Module from '../__module';

/**
 * Text dragged onto a native input is inserted by the browser.
 * A file drag stays with the Editor, otherwise the browser opens the file.
 *
 * @param event - drag or drop event
 */
export function isNativeInputTextDrag(event: DragEvent): boolean {
  return $.isNativeInput(event.target) &&
    event.dataTransfer !== null &&
    !event.dataTransfer.types.includes('Files');
}
/**
 *
 */
export default class DragNDrop extends Module {
  /**
   * If drag has been started at editor, we save it
   *
   * @type {boolean}
   * @private
   */
  private isStartedAtEditor = false;

  /**
   * Toggle read-only state
   *
   * if state is true:
   *  - disable all drag-n-drop event handlers
   *
   * if state is false:
   *  - restore drag-n-drop event handlers
   *
   * @param {boolean} readOnlyEnabled - "read only" state
   */
  public toggleReadOnly(readOnlyEnabled: boolean): void {
    if (readOnlyEnabled) {
      this.disableModuleBindings();
    } else {
      this.enableModuleBindings();
    }
  }

  /**
   * Add drag events listeners to editor zone
   */
  private enableModuleBindings(): void {
    const { UI } = this.Editor;

    this.readOnlyMutableListeners.on(UI.nodes.holder, 'drop', (event: Event) => {
      void this.processDrop(event as DragEvent);
    }, true);

    this.readOnlyMutableListeners.on(UI.nodes.holder, 'dragstart', () => {
      this.processDragStart();
    });

    /**
     * Prevent default browser behavior to allow drop on non-contenteditable elements
     */
    this.readOnlyMutableListeners.on(UI.nodes.holder, 'dragover', (event: Event) => {
      this.processDragOver(event as DragEvent);
    }, true);
  }

  /**
   * Unbind drag-n-drop event handlers
   */
  private disableModuleBindings(): void {
    this.readOnlyMutableListeners.clearAll();
  }

  /**
   * Handle drop event
   *
   * @param {DragEvent} dropEvent - drop event
   */
  private async processDrop(dropEvent: DragEvent): Promise<void> {
    const {
      BlockManager,
      Paste,
      Caret,
    } = this.Editor;

    /**
     * Leave text drops on native inputs to the browser, same as paste.
     * Files stay with the Editor so the browser does not navigate away to the file.
     */
    if (isNativeInputTextDrag(dropEvent)) {
      const input = dropEvent.target as HTMLInputElement | HTMLTextAreaElement;

      BlockManager.blocks.forEach((block) => {
        block.dropTarget = false;
      });

      this.isStartedAtEditor = false;

      /**
       * Browser inserts after this handler and selects the inserted text
       */
      input.ownerDocument.defaultView?.requestAnimationFrame(() => {
        const caret = input.selectionEnd;

        if (caret !== null && input.selectionStart !== caret) {
          input.setSelectionRange(caret, caret);
        }
      });

      return;
    }

    dropEvent.preventDefault();

    BlockManager.blocks.forEach((block) => {
      block.dropTarget = false;
    });

    if (SelectionUtils.isAtEditor && SelectionUtils.isCollapsed === false && this.isStartedAtEditor) {
      document.execCommand('delete');
    }

    this.isStartedAtEditor = false;

    /**
     * Try to set current block by drop target.
     * If drop target is not part of the Block, set last Block as current.
     */
    const targetBlock = BlockManager.setCurrentBlockByChildNode(dropEvent.target as Node);

    if (targetBlock) {
      this.Editor.Caret.setToBlock(targetBlock, Caret.positions.END);
    } else {
      const lastBlock = BlockManager.setCurrentBlockByChildNode(BlockManager.lastBlock.holder);

      if (lastBlock !== undefined) {
        this.Editor.Caret.setToBlock(lastBlock, Caret.positions.END);
      }
    }

    if (dropEvent.dataTransfer === null) {
      return;
    }

    await Paste.processDataTransfer(dropEvent.dataTransfer, true);
  }

  /**
   * Handle drag start event
   */
  private processDragStart(): void {
    if (SelectionUtils.isAtEditor && SelectionUtils.isCollapsed === false) {
      this.isStartedAtEditor = true;
    }

    this.Editor.InlineToolbar.close();
  }

  /**
   * @param {DragEvent} dragEvent - drag event
   */
  private processDragOver(dragEvent: DragEvent): void {
    /**
     * Both dragover and drop must stay uncancelled, otherwise the browser will not insert the text
     */
    if (isNativeInputTextDrag(dragEvent)) {
      const input = dragEvent.target as HTMLInputElement | HTMLTextAreaElement;

      /**
       * The browser draws the insertion caret in a native input only while it is focused
       */
      if (input.ownerDocument.activeElement !== input) {
        input.focus();
      }

      /**
       * Native drop caret does not move the input selection, so place the caret under the pointer
       */
      const caretDocument = input.ownerDocument as Document & {
        caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
      };
      const position = caretDocument.caretPositionFromPoint?.(dragEvent.clientX, dragEvent.clientY);

      /**
       * Inputs such as number and email do not support text selection
       */
      if (position != null && position.offsetNode === input && input.selectionStart !== null) {
        input.setSelectionRange(position.offset, position.offset);
      }

      return;
    }

    dragEvent.preventDefault();
  }
}
