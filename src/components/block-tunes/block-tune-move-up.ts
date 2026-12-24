/**
 * @class MoveUpTune
 * @classdesc Editor's default tune that moves up selected block
 * @copyright <CodeX Team> 2018
 */
import type { API, BlockTune } from '../../../types';
import { IconChevronUp } from '@codexteam/icons';
import type { TunesMenuConfig } from '../../../types/tools';
import { getScrollContainer } from '../utils/scroll-container';

/**
 *
 */
export default class MoveUpTune implements BlockTune {
  /**
   * Set Tool is Tune
   */
  public static readonly isTune = true;

  /**
   * Property that contains Editor.js API methods
   *
   * @see {@link docs/api.md}
   */
  private readonly api: API;

  /**
   * Styles
   */
  private CSS = {
    animation: 'wobble',
  };

  /**
   * MoveUpTune constructor
   *
   * @param {API} api - Editor's API
   */
  constructor({ api }) {
    this.api = api;
  }

  /**
   * Tune's appearance in block settings menu
   */
  public render(): TunesMenuConfig {
    return {
      icon: IconChevronUp,
      title: this.api.i18n.t('Move up'),
      onActivate: (): void => this.handleClick(),
      name: 'move-up',
    };
  }

  /**
   * Move current block up
   */
  public handleClick(): void {
    const currentBlockIndex = this.api.blocks.getCurrentBlockIndex();
    const currentBlock = this.api.blocks.getBlockByIndex(currentBlockIndex);
    const previousBlock = this.api.blocks.getBlockByIndex(currentBlockIndex - 1);

    if (currentBlockIndex === 0 || !currentBlock || !previousBlock) {
      throw new Error('Unable to move Block up since it is already the first');
    }

    const currentBlockElement = currentBlock.holder;
    const previousBlockElement = previousBlock.holder;

    /**
     * Editor can be placed in its own scrollable container (for example, in a modal),
     * so the page should be scrolled only if it is what actually scrolls the Block
     */
    const scrollContainer = getScrollContainer(currentBlockElement);

    if (scrollContainer !== null) {
      /**
       * Here is two cases:
       *  - when previous block has negative offset and part of it is visible in the container, then we scroll
       *  by its height and add offset which is mathematically difference between two blocks
       *
       *  - when previous block is visible and has offset from the container top,
       *      than we scroll container to the difference between this offsets.
       */
      const containerTop = scrollContainer instanceof HTMLElement ? scrollContainer.getBoundingClientRect().top : 0;
      const currentBlockTop = currentBlockElement.getBoundingClientRect().top - containerTop;
      const previousBlockCoords = previousBlockElement.getBoundingClientRect();
      const previousBlockTop = previousBlockCoords.top - containerTop;

      let scrollUpOffset;

      if (previousBlockTop > 0) {
        scrollUpOffset = Math.abs(currentBlockTop) - Math.abs(previousBlockTop);
      } else {
        scrollUpOffset = Math.abs(currentBlockTop) + previousBlockCoords.height;
      }

      scrollContainer.scrollBy(0, -1 * scrollUpOffset);
    }

    /** Change blocks positions */
    this.api.blocks.move(currentBlockIndex - 1);

    this.api.toolbar.toggleBlockSettings(true);
  }
}
