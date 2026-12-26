import type { BlockToolConstructorOptions, EditorConfig } from '../../../types';
import type EditorJS from '../../../types';
import ToolMock from '../fixtures/tools/ToolMock';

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

  /**
   * Asserts that no element inside the editor is focused
   */
  function assertEditorIsNotFocused(): void {
    cy
      .get('[data-cy=editorjs]')
      .should(($editor) => {
        const editorElement = $editor[0];

        expect(editorElement.contains(editorElement.ownerDocument.activeElement)).to.be.false;
      });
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

  it('should focus the first block after switching to the editable mode when autofocus is enabled', () => {
    createEditor({
      readOnly: true,
      autofocus: true,
    });

    cy
      .get<EditorJS>('@editorInstance')
      .then(async editor => {
        await editor.readOnly.toggle();
      });

    cy
      .get('[data-cy=editorjs]')
      .find('[contenteditable=true]')
      .first()
      .should('be.focused');
  });

  it('should not focus the first block after switching to the editable mode when autofocus is disabled', () => {
    createEditor({
      readOnly: true,
      autofocus: false,
    });

    cy
      .get<EditorJS>('@editorInstance')
      .then(async editor => {
        await editor.readOnly.toggle();
      });

    assertEditorIsNotFocused();
  });

  it('should not focus the first block after switching back to the read-only mode', () => {
    createEditor({
      readOnly: true,
      autofocus: true,
    });

    cy
      .get<EditorJS>('@editorInstance')
      .then(async editor => {
        await editor.readOnly.toggle();
        await editor.readOnly.toggle();
      });

    assertEditorIsNotFocused();
  });

  it('should not focus the first block for an editor that started in the editable mode', () => {
    createEditor({
      autofocus: true,
    });

    cy
      .get<EditorJS>('@editorInstance')
      .then(async editor => {
        await editor.readOnly.toggle(true);
        await editor.readOnly.toggle(false);
      });

    assertEditorIsNotFocused();
  });

  it('should focus the first block only on the first switch to the editable mode', () => {
    createEditor({
      readOnly: true,
      autofocus: true,
    });

    cy
      .get<EditorJS>('@editorInstance')
      .then(async editor => {
        await editor.readOnly.toggle();
        await editor.readOnly.toggle();
        await editor.readOnly.toggle();
      });

    assertEditorIsNotFocused();
  });

  it('should restore read-only state when toggle fails due to save error', () => {
    const saveError = new Error('Tool failed to save');

    /**
     * Create a tool class that supports read-only mode
     */
    class ReadOnlyTool extends ToolMock {
      public static isReadOnlySupported = true;
    }

    const saveStub = cy.stub(ReadOnlyTool.prototype, 'save');

    saveStub.throws(saveError);

    cy.createEditor({
      tools: {
        failingTool: ReadOnlyTool,
      },
      data: {
        blocks: [
          {
            type: 'failingTool',
            data: { text: 'Unsaved content' },
          },
        ],
      },
    }).then((editor: EditorJS) => {
      expect(editor.readOnly.isEnabled).to.be.false;

      return editor.readOnly.toggle(true).then(
        () => {
          assert.fail('Expected readOnly.toggle() to reject, but it resolved');
        },
        (error) => {
          /**
           * The toggle should reject with the original error
           */
          expect(error).to.equal(saveError);

          /**
           * The editor should not be in read-only mode after the failure
           */
          expect(editor.readOnly.isEnabled).to.be.false;

          /**
           * Restore the save method so it works now
           */
          saveStub.restore();

          /**
           * editor.save() should work now that the failure is gone
           */
          return editor.save();
        }
      ).then((data) => {
        /**
         * Verify the save succeeded
         */
        expect(data).to.have.property('blocks');
        expect(data.blocks).to.have.length(1);
      });
    });
  });
});
