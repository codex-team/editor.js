import SelectionUtils from '../selection';
import $ from '../dom';
import { isNativeInputTextTransfer } from '../utils/paste';
import { getRangeAtPoint } from '../utils/range';
import Block from '../block';

import Module from '../__module';

/**
 * Handles drag-and-drop onto the Editor.
 *
 * Accepts drops on the editor zone and passes the transferred data to Paste.
 * A text drop on a native input is left to the browser. A text drop beside that field is ignored.
 * If the drag started in the Editor, the selected source text is removed after a successful drop.
 * While text is dragged over a contenteditable input, dragover stays uncancelled so the browser moves the caret.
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
   * Selection that started an internal drag.
   * Drop restores this Range before deleting the source text.
   */
  private draggedRange: Range | null = null;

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
      /**
       * A cancelled drag never reaches drop, so drop cannot clear the saved source.
       * Without this reset, the next drop from outside the Editor would delete that old selection.
       */
      this.isStartedAtEditor = false;
      this.draggedRange = null;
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
    } = this.Editor;

    /**
     * Leave text drops on native inputs to the browser, same as paste.
     * Files stay with the Editor so the browser does not navigate away to the file.
     * Reset isStartedAtEditor: this return skips the reset below, and dragstart only sets the flag to true.
     */
    if (isNativeInputTextTransfer(dropEvent.target, dropEvent.dataTransfer)) {
      const input = dropEvent.target as HTMLInputElement | HTMLTextAreaElement;

      this.isStartedAtEditor = false;
      this.draggedRange = null;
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
      this.draggedRange = null;

      return;
    }

    /**
     * Take the drop point before deleting the source.
     * Moving text to the right in the same Block shifts the rest left, so coordinates read after the delete miss the pointer.
     * This Range stays live, and the browser moves it when text before it is removed.
     */
    const dropRange = getRangeAtPoint(dropEvent);

    /**
     * Internal drag is a move: restore the saved source Range and delete that text before inserting at the drop point.
     */
    if (this.isStartedAtEditor && this.draggedRange !== null) {
      const selection = window.getSelection();

      if (selection !== null) {
        selection.removeAllRanges();
        selection.addRange(this.draggedRange);
        document.execCommand('delete');
      }
    }

    this.isStartedAtEditor = false;
    this.draggedRange = null;

    /**
     * Try to set current block by drop target.
     * If drop target is not part of the Block, set last Block as current.
     * Text is inserted at the caret under the pointer, or at the end of the Block when that point is outside it.
     */
    const targetBlock = BlockManager.setCurrentBlockByChildNode(dropEvent.target as Node);

    if (targetBlock) {
      this.setCaretAtDropPoint(targetBlock, dropRange);
    } else {
      const lastBlock = BlockManager.setCurrentBlockByChildNode(BlockManager.lastBlock.holder);

      if (lastBlock !== undefined) {
        this.setCaretAtDropPoint(lastBlock, dropRange);
      }
    }

    if (dropEvent.dataTransfer === null) {
      return;
    }

    await Paste.processDataTransfer(dropEvent.dataTransfer);
  }

  /**
   * Handle drag start event
   */
  private processDragStart(): void {
    if (SelectionUtils.isAtEditor && SelectionUtils.isCollapsed === false) {
      this.isStartedAtEditor = true;
      this.draggedRange = SelectionUtils.range?.cloneRange() ?? null;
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
      const position = input.ownerDocument.caretPositionFromPoint?.(dragEvent.clientX, dragEvent.clientY);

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
      this.setDropTargetBlock(null);

      return;
    }

    this.updateDropLine(dragEvent);

    /**
     * A contenteditable input is already a drop target, and the browser moves the caret there.
     * Cancelling dragover hides that caret. Files and drops outside the input still need the cancel,
     * otherwise the browser will not deliver the drop.
     */
    if (this.browserMovesDropCaret(dragEvent)) {
      return;
    }

    dragEvent.preventDefault();
  }

  /**
   * Hide the drop line when the pointer leaves the editor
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
   * Show the drop line when the drop inserts below the Block.
   * A text drop into a contenteditable input hides the line: the browser caret marks the insertion point.
   *
   * @param event - dragover event
   */
  private updateDropLine(event: DragEvent): void {
    const destinationBlock = this.getDropDestinationBlock(event.target);
    const hoveredBlock = this.getHoveredDropBlock(event.target, destinationBlock);
    const transferTypes = event.dataTransfer?.types;
    const isFileDrop = transferTypes !== undefined && transferTypes.includes('Files');
    const input = destinationBlock.lastInput;
    const canInsertAtCaret = isFileDrop === false &&
      input !== undefined &&
      $.isNativeInput(input) === false &&
      destinationBlock.inputs.length > 0;

    /**
     * A file drop, or a drop into a Block without a contenteditable input, inserts a new Block below
     */
    if (canInsertAtCaret === false) {
      this.setDropTargetBlock(hoveredBlock);

      return;
    }

    this.setDropTargetBlock(null);
  }

  /**
   * True when the browser can move the drop caret itself.
   * That happens for a text drag over a contenteditable input. Files are excluded: the Editor handles those drops.
   *
   * @param event - dragover event
   * @returns {boolean}
   */
  private browserMovesDropCaret(event: DragEvent): boolean {
    const transferTypes = event.dataTransfer?.types;

    if (transferTypes !== undefined && transferTypes.includes('Files')) {
      return false;
    }

    return this.getContentEditableFromTarget(event.target) !== null;
  }

  /**
   * Return the contenteditable input that contains the event target
   *
   * @param target - dragover target. null: the event has no target
   * @returns {HTMLElement | null}
   */
  private getContentEditableFromTarget(target: EventTarget | null): HTMLElement | null {
    /**
     * Tool nodes can come from another document, so instanceof Node is not reliable
     */
    if (target === null || (target as Node).nodeType === undefined) {
      return null;
    }

    const node = target as Node;
    const element = $.isElement(node) ? node : node.parentElement;

    if (element === null) {
      return null;
    }

    const input = element.closest('[contenteditable="true"]');

    if (input === null || $.isNativeInput(input)) {
      return null;
    }

    return input as HTMLElement;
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
   * Place the native caret at the drop point inside the Block.
   * If the point is outside the Block, put the caret at the end of the Block.
   *
   * @param block - Block that will receive the drop
   * @param range - Range taken at the pointer before the source text was deleted. null: the browser did not resolve a point
   */
  private setCaretAtDropPoint(block: Block, range: Range | null): void {
    const input = this.getContentEditableFromRange(range);

    if (range !== null && input !== null && block.holder.contains(input)) {
      this.Editor.BlockManager.setCurrentBlockByChildNode(input);

      if (input.ownerDocument.activeElement !== input) {
        input.focus();
      }

      const selection = input.ownerDocument.defaultView?.getSelection();

      /**
       * Paste inserts at the current selection, so place the caret at the drop point.
       */
      if (selection !== null && selection !== undefined) {
        selection.removeAllRanges();
        selection.addRange(range);
      }

      return;
    }

    this.Editor.Caret.setToBlock(block, this.Editor.Caret.positions.END);
  }

  /**
   * Return the contenteditable input that contains the Range
   *
   * @param range - Range at the pointer. null: the browser did not resolve a point
   * @returns {HTMLElement | null}
   */
  private getContentEditableFromRange(range: Range | null): HTMLElement | null {
    if (range === null) {
      return null;
    }

    return this.getContentEditableFromTarget(range.startContainer);
  }

  /**
   * Destination Block and drop line are no longer valid after the drag ends or leaves the editor
   */
  private clearDropDestination(): void {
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
   * A handled drop goes to the destination Block: the Block under the pointer,
   * or the last Block when the pointer is outside every Block. The predicted native-input case uses that Block last input.
   * The pointer itself may be on the Block wrapper, on padding around the field, or below the last Block.
   * A drop on a contenteditable in the same Block is not a miss, even when the last input is a native field.
   *
   * @param event - dragover or drop event
   * @returns {boolean}
   */
  private dropMissedNativeInput(event: DragEvent): boolean {
    if (this.getContentEditableFromTarget(event.target) !== null) {
      return false;
    }

    const destinationBlock = this.getDropDestinationBlock(event.target);

    return isNativeInputTextTransfer(destinationBlock.lastInput, event.dataTransfer);
  }
}
