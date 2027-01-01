describe('Toolbar', () => {
  it('should not be placed above the editor when the first input is shifted up', () => {
    class OffsetTool {
      public static get isReadOnlySupported(): boolean {
        return true;
      }

      private text: string;

      constructor({ data }: { data: { text?: string } }) {
        this.text = data?.text ?? 'Text';
      }

      public render(): HTMLElement {
        const wrapper = document.createElement('div');

        wrapper.innerHTML = '<div contenteditable="true" style="position: relative; top: -120px;">Text</div>';

        return wrapper;
      }

      public save(): { text: string } {
        return { text: this.text };
      }
    }

    cy.createEditor({
      tools: {
        offset: OffsetTool,
      },
      data: {
        blocks: [
          {
            type: 'offset',
            data: { text: 'Text' },
          },
        ],
      },
    }).then((editor) => {
      editor.caret.focus();
      cy.wait(200);
      editor.toolbar.open();

      cy
        .get('[data-cy=toolbar]')
        .first()
        .should(($toolbar) => {
          const top = parseInt($toolbar[0].style.top, 10);

          expect(top).to.be.at.least(0);
        });
    });
  });
});
