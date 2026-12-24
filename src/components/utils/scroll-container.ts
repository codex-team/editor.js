/**
 * Finds what should be scrolled to move the passed element on the screen
 *
 * @param element - element to find the scroll container for
 * @returns the closest scrollable ancestor, the window if there is no such ancestor,
 *          or null if the element is placed in a fixed container (for example, a modal) that has nothing to scroll
 */
export function getScrollContainer(element: HTMLElement): HTMLElement | Window | null {
  let current: HTMLElement | null = element;

  /**
   * Scrolling of <body> and <html> is handled by the window
   */
  while (current !== null && current !== document.body && current !== document.documentElement) {
    const { overflowY, position } = window.getComputedStyle(current);
    const canScroll = overflowY === 'auto' || overflowY === 'scroll';

    if (canScroll && current.scrollHeight > current.clientHeight) {
      return current;
    }

    /**
     * Fixed elements do not move when their ancestors or the page are scrolled
     */
    if (position === 'fixed') {
      return null;
    }

    current = current.parentElement;
  }

  return window;
}
