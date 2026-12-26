import type { BlockToolData, EditorConfig } from '../../../../types';

/**
 * Clipboard content by format
 */
interface ClipboardContent {
  /**
   * text/html
   */
  html?: string;

  /**
   * text/plain
   */
  text?: string;

  /**
   * application/x-editor-js
   */
  editorJs?: string;
}

/**
 * Convert clipboard content to the "MIME type -> data" map accepted by cy.paste()
 * @param content - clipboard content by format
 */
export function clipboard({ html, text, editorJs }: ClipboardContent): Record<string, string> {
  const entries: [string, string | undefined][] = [
    ['text/html', html],
    ['text/plain', text],
    ['application/x-editor-js', editorJs],
  ];

  return Object.fromEntries(
    entries.filter((entry): entry is [string, string] => entry[1] !== undefined)
  );
}

/**
 * Create an editor with the only Block
 * @param type - Tool name
 * @param data - Block data
 * @param tools - Tools to connect
 */
export function createEditorWithBlock(type: string, data: BlockToolData, tools: EditorConfig['tools'] = {}): void {
  cy.createEditor({
    tools,
    data: {
      blocks: [ {
        type,
        data,
      } ],
    },
  });
}

/**
 * Click on the element inside the editor and paste to it
 * @param selector - element to paste to
 * @param content - clipboard content by format
 * @param offset - caret offset. If omitted, caret stays where the click put it
 */
export function pasteInto(selector: string, content: ClipboardContent, offset?: number): void {
  if (offset === undefined) {
    cy.get('[data-cy=editorjs]')
      .find(selector)
      .click()
      .paste(clipboard(content));

    return;
  }

  cy.get('[data-cy=editorjs]')
    .find(selector)
    .click()
    .selectTextByOffset([offset, offset])
    .paste(clipboard(content));
}

/**
 * Create an editor with one paragraph and paste html to the caret position
 * @example pasteIntoParagraph('Hello|World', '<p>IN</p>')
 * @param textWithCaret - paragraph text, "|" marks the caret
 * @param html - html to paste
 * @param tools - Tools to connect
 */
export function pasteIntoParagraph(textWithCaret: string, html: string, tools: EditorConfig['tools'] = {}): void {
  createEditorWithBlock('paragraph', { text: textWithCaret.replace(/\|/g, '') }, tools);
  pasteInto('.ce-paragraph', { html }, textWithCaret.indexOf('|'));
}

/**
 * Check amount, order and texts of all Blocks
 * @param texts - expected text of each Block
 */
export function expectBlocks(texts: string[]): void {
  cy.get('[data-cy=editorjs]')
    .find('.ce-block__content')
    .should(($blocks) => {
      expect(Array.from($blocks).map((block) => block.textContent)).to.deep.eq(texts);
    });
}
