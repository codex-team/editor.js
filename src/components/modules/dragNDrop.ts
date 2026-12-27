import SelectionUtils from '../selection';
import $ from '../dom';
import { isNativeInputTextTransfer } from '../utils/paste';
import Block from '../block';

import Module from '../__module';

/**
 * Handles drag-and-drop onto the Editor.
 *
 * Accepts drops on the editor zone and passes the transferred data to Paste.
 * A text drop on a native input is left to the browser. A text drop beside that field is ignored.
 * If the drag started in the Editor, the selected source text is removed after a successful drop.
 * While text is dragged over a non-empty Block, a caret marks the insertion point at the end of that Block.
 * When the drop will insert below the Block, a line under that Block marks the insertion point.
 * In read-only mode the handlers are unbound.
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
   * Visible caret that marks where a text drop will be inserted inside a Block
   */
  private dropCaret: HTMLElement | null = null;

  /**
   * Block that will receive the current drop.
   * dragover reuses it while the pointer stays inside the same Block.
   */
  private dropDestinationBlock: Block | null = null;

  /**
   * Block that currently shows the drop line
   */
  private dropTargetBlock: Block | null = null;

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
      this.clearDropDestination();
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

    this.readOnlyMutableListeners.on(UI.nodes.holder, 'dragleave', (event: Event) => {
      this.processDragLeave(event as DragEvent);
    });

    this.readOnlyMutableListeners.on(UI.nodes.holder, 'dragend', () => {
      this.clearDropDestination();
    });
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
     * Reset isStartedAtEditor: this return skips the reset below, and dragstart only sets the flag to true.
     */
    if (isNativeInputTextTransfer(dropEvent.target, dropEvent.dataTransfer)) {
      const input = dropEvent.target as HTMLInputElement | HTMLTextAreaElement;

      this.isStartedAtEditor = false;
      this.clearDropDestination();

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
    this.clearDropDestination();

    /**
     * Drop on the native input itself returned above: the browser inserts the text there.
     * This drop missed the field. The browser inserts nothing, and the Editor must skip insertion too:
     * a handled drop pastes at the end of the destination Block, which would be that native input.
     * Check before execCommand('delete'), otherwise a move from the Editor would lose the source text.
     * Files stay with the Editor so the browser does not navigate away to the file.
     * Reset isStartedAtEditor: this return skips the reset below, and dragstart only sets the flag to true.
     * A later drop from outside the Editor would otherwise delete the current selection.
     */
    if (this.dropMissedNativeInput(dropEvent)) {
      this.isStartedAtEditor = false;

      return;
    }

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
    if (isNativeInputTextTransfer(dragEvent.target, dragEvent.dataTransfer)) {
      const input = dragEvent.target as HTMLInputElement | HTMLTextAreaElement;

      this.clearDropDestination();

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

    /**
     * Drop on the native input itself returned above.
     * This drag missed the field, so the Editor will not accept the drop.
     * Leave dragover uncancelled so the browser does not show the drop cursor.
     */
    if (this.dropMissedNativeInput(dragEvent)) {
      this.removeDropCaret();
      this.setDropTargetBlock(null);

      return;
    }

    dragEvent.preventDefault();
    this.updateDropIndicators(dragEvent);
  }

  /**
   * Hide the drop caret and drop line when the pointer leaves the editor
   *
   * @param event - drag leave event
   */
  private processDragLeave(event: DragEvent): void {
    const holder = this.Editor.UI.nodes.holder;
    const nextTarget = event.relatedTarget;

    if (nextTarget instanceof Node && holder.contains(nextTarget)) {
      return;
    }

    this.clearDropDestination();
  }

  /**
   * Show where the drop will land: a caret inside a non-empty Block, or a line under the Block.
   * The real selection stays untouched, otherwise an internal drag would lose the dragged text.
   *
   * @param event - dragover event
   */
  private updateDropIndicators(event: DragEvent): void {
    const destinationBlock = this.getDropDestinationBlock(event.target);
    const hoveredBlock = this.getHoveredDropBlock(event.target, destinationBlock);
    const transferTypes = event.dataTransfer?.types;
    const isFileDrop = transferTypes !== undefined && transferTypes.includes('Files');

    /**
     * A file drop inserts a new Block below, so the line is the indicator
     */
    if (isFileDrop === true) {
      this.removeDropCaret();
      this.setDropTargetBlock(hoveredBlock);

      return;
    }

    const input = destinationBlock.lastInput;
    const insertInsideBlock = input !== undefined &&
      $.isNativeInput(input) === false &&
      destinationBlock.inputs.length > 0 &&
      destinationBlock.isEmpty === false;

    /**
     * A text drop into a non-empty Block with inputs goes to the end of that Block
     */
    if (insertInsideBlock === true) {
      this.setDropTargetBlock(null);

      /**
       * dragover fires on every pointer move. If the caret is already in this input, skip DOM writes.
       */
      if (this.dropCaret !== null && input.contains(this.dropCaret)) {
        return;
      }

      this.removeDropCaret();

      const caret = input.ownerDocument.createElement('span');

      caret.className = 'ce-drop-caret';
      caret.dataset.mutationFree = 'true';
      input.appendChild(caret);
      this.dropCaret = caret;

      return;
    }

    /**
     * Empty Blocks and Blocks without inputs insert below, so the drop line is the indicator
     */
    this.removeDropCaret();
    this.setDropTargetBlock(hoveredBlock);
  }

  /**
   * Return the Block under the pointer.
   * Drop below the last Block still goes to that Block, but the line is shown only on the Block under the pointer.
   *
   * @param target - dragover target
   * @param destinationBlock - Block that will receive the drop
   * @returns {Block | null}
   */
  private getHoveredDropBlock(target: EventTarget | null, destinationBlock: Block): Block | null {
    if (target instanceof Node && destinationBlock.holder.contains(target)) {
      return destinationBlock;
    }

    return null;
  }

  /**
   * Show the drop line under one Block and hide it on the previous Block
   *
   * @param block - Block to highlight. null: hide the line
   */
  private setDropTargetBlock(block: Block | null): void {
    if (this.dropTargetBlock === block) {
      return;
    }

    if (this.dropTargetBlock !== null) {
      this.dropTargetBlock.dropTarget = false;
    }

    this.dropTargetBlock = block;

    if (block !== null) {
      block.dropTarget = true;
    }
  }

  /**
   * Remove the drop caret from the Block
   */
  private removeDropCaret(): void {
    if (this.dropCaret === null) {
      return;
    }

    this.dropCaret.remove();
    this.dropCaret = null;
  }

  /**
   * Drop caret, destination Block and drop line are no longer valid after the drag ends or leaves the editor
   */
  private clearDropDestination(): void {
    this.removeDropCaret();
    this.setDropTargetBlock(null);
    this.dropDestinationBlock = null;
  }

  /**
   * Return the Block that will receive the drop: the Block under the pointer, or the last Block outside every Block.
   * While the pointer stays inside the same Block, reuse the previous result instead of searching again.
   *
   * @param node - dragover or drop target. null: the event has no target
   * @returns {Block}
   */
  private getDropDestinationBlock(node: EventTarget | null): Block {
    const { BlockManager } = this.Editor;
    const cached = this.dropDestinationBlock;

    if (cached !== null && node instanceof Node) {
      if (cached.holder.contains(node)) {
        return cached;
      }

      /**
       * Below the last Block the drop still goes there, so keep that destination while the pointer stays outside every Block.
       */
      if (cached === BlockManager.lastBlock && this.Editor.UI.nodes.holder.contains(node)) {
        const element = $.isElement(node) ? node : node.parentElement;

        if (element === null || element.closest(`.${Block.CSS.wrapper}`) === null) {
          return cached;
        }
      }
    }

    const block = BlockManager.getBlockByChildNode(node as Node) ?? BlockManager.lastBlock;

    this.dropDestinationBlock = block;

    return block;
  }

  /**
   * True when a text drop missed a native input that the Editor would paste into.
   * Call this after the drop-on-the-field check: that case is handled by the browser.
   * A handled drop always goes to the end of the destination Block: the Block under the pointer,
   * or the last Block when the pointer is outside every Block. That end is the Block last input.
   * The pointer itself may be on the Block wrapper, on padding around the field, or below the last Block.
   *
   * @param event - dragover or drop event
   * @returns {boolean}
   */
  private dropMissedNativeInput(event: DragEvent): boolean {
    const destinationBlock = this.getDropDestinationBlock(event.target);

    return isNativeInputTextTransfer(destinationBlock.lastInput, event.dataTransfer);
  }
}
