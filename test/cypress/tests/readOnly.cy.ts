import type { BlockToolConstructorOptions, EditorConfig } from '../../../types';
import type EditorJS from '../../../types';

describe('ReadOnly API spec', () => {
  /**
   * Creates the new editor instance
   *
   * @param config - Editor Config
   */
  function createEditor(config?: EditorConfig): void {
    const editorConfig = Object.assign({}, config || {});

    cy.createEditor(editorConfig).as('editorInstance');
  }

  it('should return correct value for readOnly.isEnabled when editor initialized in normal mode', () => {
    createEditor();

    cy
      .get<EditorJS>('@editorInstance')
      .then(editor => {
        expect(editor.readOnly.isEnabled).to.be.false;
      });
  });

  it('should return correct value for readOnly.isEnabled when editor initialized in read-only mode', () => {
    createEditor({
      readOnly: true,
    });

    cy
      .get<EditorJS>('@editorInstance')
      .then(editor => {
        expect(editor.readOnly.isEnabled).to.be.true;
      });
  });

  it('should pass the read-only state to Tools created for paste config preparation', () => {
    const readOnlyFlags: boolean[] = [];

    /**
     * Tool that remembers the read-only state passed to its constructor
     */
    class ReadOnlyAwareTool {
      /**
       * Read-only mode is supported
       */
      public static get isReadOnlySupported(): boolean {
        return true;
      }

      /**
       * Creates the Tool instance and remembers the read-only state
       *
       * @param options - tool constructor options
       */
      constructor({ readOnly }: BlockToolConstructorOptions) {
        readOnlyFlags.push(readOnly);
      }

      /**
       * Renders the Tool content
       */
      public render(): HTMLElement {
        return document.createElement('div');
      }

      /**
       * Returns saved data
       */
      public save(): Record<string, never> {
        return {};
      }
    }

    createEditor({
      readOnly: true,
      tools: {
        readOnlyAware: ReadOnlyAwareTool,
      },
      data: {
        blocks: [
          {
            type: 'readOnlyAware',
            data: {},
          },
        ],
      },
    });

    cy
      .get<EditorJS>('@editorInstance')
      .then(() => {
        expect(readOnlyFlags).to.not.be.empty;
        expect(readOnlyFlags.every((flag) => flag === true)).to.be.true;
      });
  });

  it('should return correct value for readOnly.isEnabled when read-only mode toggled', () => {
    createEditor();

    cy
      .get<EditorJS>('@editorInstance')
      .then(async editor => {
        expect(editor.readOnly.isEnabled).to.be.false;

        editor.readOnly.toggle()
          .then(() => {
            expect(editor.readOnly.isEnabled).to.be.true;
          })
          .then(() => editor.readOnly.toggle())
          .then(() => {
            expect(editor.readOnly.isEnabled).to.be.false;
          });
      });
  });
});
