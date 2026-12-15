import type EditorJS from '../../../../types/index';
import type { ConversionConfig, SanitizerConfig, ToolboxConfig, ToolConfig } from '../../../../types';
import ToolMock, { type MockToolData } from '../../fixtures/tools/ToolMock';
import { nanoid } from 'nanoid';
import ExampleTune from '../../fixtures/tunes/ExampleTune';

/**
 * There will be described test cases of 'blocks.*' API
 */
describe('api.blocks', () => {
  const firstBlock = {
    id: 'bwnFX5LoX7',
    type: 'paragraph',
    data: {
      text: 'The first block content mock.',
    },
  };
  const editorDataMock = {
    blocks: [
      firstBlock,
    ],
  };

  const createLifecycleTool = (onRemoved: () => void, onDestroy: () => void): typeof ToolMock => {
    return class LifecycleTool extends ToolMock {
      public removed(): void {
        onRemoved();
      }

      public destroy(): void {
        onDestroy();
      }
    };
  };

  /**
   * api.blocks.getById(id)
   */
  describe('.getById()', () => {
    /**
     * Check that api.blocks.getByUd(id) returns the Block for existed id
     */
    it('should return Block API for existed id', () => {
      cy.createEditor({
        data: editorDataMock,
      }).as('editorInstance');

      cy.get<EditorJS>('@editorInstance').then(async (editor) => {
        const block = editor.blocks.getById(firstBlock.id);

        expect(block).not.to.be.undefined;
        expect(block.id).to.be.eq(firstBlock.id);
      });
    });

    /**
     * Check that api.blocks.getByUd(id) returns null for the not-existed id
     */
    it('should return null for not-existed id', () => {
      cy.createEditor({
        data: editorDataMock,
      }).as('editorInstance');

      cy.get<EditorJS>('@editorInstance').then(async (editor) => {
        expect(editor.blocks.getById('not-existed-id')).to.be.null;
      });
    });
  });

  /**
   * api.blocks.update(id, newData)
   */
  describe('.update()', () => {
    /**
     * Check if block is updated in DOM
     */
    it('should update block in DOM', () => {
      cy.createEditor({
        data: editorDataMock,
      }).then((editor) => {
        const idToUpdate = firstBlock.id;
        const newBlockData = {
          text: 'Updated text',
        };

        editor.blocks.update(idToUpdate, newBlockData);

        cy.get('[data-cy=editorjs]')
          .get('div.ce-block')
          .should('have.text', newBlockData.text);
      });
    });

    /**
     * Check if block's data is updated after saving
     */
    it('should update block in saved data', () => {
      cy.createEditor({
        data: editorDataMock,
      }).then((editor) => {
        const idToUpdate = firstBlock.id;
        const newBlockData = {
          text: 'Updated text',
        };

        editor.blocks.update(idToUpdate, newBlockData);

        // wait a little since some tools (paragraph) could have async hydration
        cy.wait(100).then(() => {
          editor.save().then((output) => {
            const text = output.blocks[0].data.text;

            expect(text).to.be.eq(newBlockData.text);
          });
        });
      });
    });

    it('should update tune data when it is provided', () => {
      cy.createEditor({
        tools: {
          exampleTune: ExampleTune,
        },
        tunes: [ 'exampleTune' ],
        data: {
          blocks: [
            {
              id: nanoid(),
              type: 'paragraph',
              data: {
                text: 'First block',
              },
              tunes: {
                exampleTune: 'citation',
              },
            },
          ],
        },
      }).as('editorInstance');

      // Update the tunes data of a block
      // Check if it is updated
      cy.get<EditorJS>('@editorInstance')
        .then(async (editor) => {
          await editor.blocks.update(editor.blocks.getBlockByIndex(0).id, null, {
            exampleTune: 'test',
          });
          const data = await editor.save();

          const actual = JSON.stringify(data.blocks[0].tunes);
          const expected = JSON.stringify({ exampleTune: 'test' });

          expect(actual).to.eq(expected);
        });
    });

    /**
     * When incorrect id passed, editor should not update any block
     */
    it('shouldn\'t update any block if not-existed id passed', () => {
      cy.createEditor({
        data: editorDataMock,
      }).then((editor) => {
        const idToUpdate = 'wrong-id-123';
        const newBlockData = {
          text: 'Updated text',
        };

        editor.blocks.update(idToUpdate, newBlockData)
          .catch(error => {
            expect(error.message).to.be.eq(`Block with id "${idToUpdate}" not found`);
          })
          .finally(() => {
            cy.get('[data-cy=editorjs]')
              .get('div.ce-block')
              .invoke('text')
              .then(blockText => {
                expect(blockText).to.be.eq(firstBlock.data.text);
              });
          });
      });
    });
  });

  describe('Block cleanup', () => {
    it('should call removed and destroy once when updating a block', () => {
      const onRemoved = cy.spy();
      const onDestroy = cy.spy();

      cy.createEditor({
        tools: {
          lifecycleTool: {
            class: createLifecycleTool(onRemoved, onDestroy),
          },
        },
        data: {
          blocks: [ {
            id: 'lifecycle-block',
            type: 'lifecycleTool',
            data: { text: 'Original' },
          } ],
        },
      }).then(async (editor) => {
        await editor.blocks.update('lifecycle-block', { text: 'Updated' });

        expect(onRemoved).to.have.been.calledOnce;
        expect(onDestroy).to.have.been.calledOnce;
        expect(onRemoved).to.have.been.calledBefore(onDestroy);
      });
    });

    it('should destroy a deleted block once', () => {
      const onRemoved = cy.spy();
      const onDestroy = cy.spy();

      cy.createEditor({
        tools: {
          lifecycleTool: {
            class: createLifecycleTool(onRemoved, onDestroy),
          },
        },
        data: {
          blocks: [ {
            id: 'lifecycle-block',
            type: 'lifecycleTool',
            data: { text: 'Original' },
          }, {
            id: 'remaining-block',
            type: 'paragraph',
            data: { text: 'Keep me' },
          } ],
        },
      }).then((editor) => {
        editor.blocks.delete(0);

        expect(onRemoved).to.have.been.calledOnce;
        expect(onDestroy).to.have.been.calledOnce;
      });
    });

    it('should destroy every block once when clearing the editor', () => {
      const onRemoved = cy.spy();
      const onDestroy = cy.spy();

      cy.createEditor({
        tools: {
          lifecycleTool: {
            class: createLifecycleTool(onRemoved, onDestroy),
          },
        },
        data: {
          blocks: [ {
            id: 'lifecycle-block-1',
            type: 'lifecycleTool',
            data: { text: 'First' },
          }, {
            id: 'lifecycle-block-2',
            type: 'lifecycleTool',
            data: { text: 'Second' },
          } ],
        },
      }).then(async (editor) => {
        await editor.blocks.clear();

        expect(onRemoved).to.have.been.calledTwice;
        expect(onDestroy).to.have.been.calledTwice;
      });
    });

    it('should call removed and destroy once when inserting over a block', () => {
      const onRemoved = cy.spy();
      const onDestroy = cy.spy();

      cy.createEditor({
        tools: {
          lifecycleTool: {
            class: createLifecycleTool(onRemoved, onDestroy),
          },
        },
        data: {
          blocks: [ {
            id: 'lifecycle-block',
            type: 'lifecycleTool',
            data: { text: 'Original' },
          } ],
        },
      }).then((editor) => {
        editor.blocks.insert('lifecycleTool', { text: 'Replacement' }, undefined, 0, false, true);

        expect(onRemoved).to.have.been.calledOnce;
        expect(onDestroy).to.have.been.calledOnce;
        expect(onRemoved).to.have.been.calledBefore(onDestroy);
      });
    });
  });

  /**
   * api.blocks.insert(type, data, config, index, needToFocus, replace, id)
   */
  describe('.insert()', function () {
    it('should preserve block id if it is passed', function () {
      cy.createEditor({
        data: editorDataMock,
      }).then((editor) => {
        const type = 'paragraph';
        const data = { text: 'codex' };
        const config = undefined;
        const index = undefined;
        const needToFocus = undefined;
        const replace = undefined;
        const id = 'test-id-123';

        const block = editor.blocks.insert(type, data, config, index, needToFocus, replace, id);

        expect(block).not.to.be.undefined;
        expect(block.id).to.be.eq(id);
      });
    });
  });

  /**
   * api.blocks.insertMany(blocks, index)
   */
  describe('.insertMany()', function () {
    it('should preserve each inserted block tune without changing existing blocks', function () {
      const blocks = [
        {
          id: 'first-inserted',
          type: 'paragraph',
          data: { text: 'First inserted block' },
          tunes: { exampleTune: 'citation' },
        },
        {
          id: 'second-inserted',
          type: 'paragraph',
          data: { text: 'Second inserted block' },
          tunes: {
            exampleTune: {
              variant: 'callout',
              level: 2,
            },
          },
        },
      ];
      const existingBlocks = [
        {
          ...firstBlock,
          tunes: { exampleTune: 'existing-first' },
        },
        {
          id: 'last-existing',
          type: 'paragraph',
          data: { text: 'Last existing block' },
          tunes: { exampleTune: { variant: 'existing-last' } },
        },
      ];

      cy.createEditor({
        tools: { exampleTune: ExampleTune },
        tunes: [ 'exampleTune' ],
        data: { blocks: existingBlocks },
      }).then(async (editor) => {
        const inserted = editor.blocks.insertMany(blocks, 1);
        const saved = await editor.save();

        expect(inserted.map(({ id }) => id)).to.deep.equal(blocks.map(({ id }) => id));
        inserted.forEach((block, index) => {
          expect(block.name).to.equal('paragraph');
          expect(block.holder).to.equal(editor.blocks.getBlockByIndex(index + 1).holder);
        });
        expect(saved.blocks.map(({ id }) => id)).to.deep.equal([firstBlock.id, 'first-inserted', 'second-inserted', 'last-existing']);
        expect(saved.blocks.map(({ data }) => data.text)).to.deep.equal([firstBlock.data.text, 'First inserted block', 'Second inserted block', 'Last existing block']);
        expect(saved.blocks[0]).to.deep.equal(existingBlocks[0]);
        expect(saved.blocks[3]).to.deep.equal(existingBlocks[1]);
        expect(saved.blocks.slice(1, 3).map(({ tunes }) => tunes)).to.deep.equal(blocks.map(({ tunes }) => tunes));
      });
    });

    it('should preserve insertion behavior when tune data is omitted', function () {
      const existingBlock = {
        ...firstBlock,
        tunes: { exampleTune: 'existing' },
      };
      const block = {
        id: 'untuned-block',
        type: 'paragraph',
        data: { text: 'Inserted without tune data' },
      };

      cy.createEditor({
        tools: { exampleTune: ExampleTune },
        tunes: [ 'exampleTune' ],
        data: { blocks: [ existingBlock ] },
      }).then(async (editor) => {
        const inserted = editor.blocks.insertMany([ block ], 0);
        const saved = await editor.save();

        expect(inserted).to.have.length(1);
        expect(inserted[0].id).to.equal(block.id);
        expect(inserted[0].holder).to.equal(editor.blocks.getBlockByIndex(0).holder);
        expect(saved.blocks).to.deep.equal([
          {
            ...block,
            tunes: { exampleTune: '' },
          },
          existingBlock,
        ]);
      });
    });

    it('should insert several blocks to passed index', function () {
      cy.createEditor({
        data: {
          blocks: [
            {
              type: 'paragraph',
              data: { text: 'first block' },
            },
          ],
        },
      }).then((editor) => {
        const index = 0;

        cy.wrap(editor.blocks.insertMany([
          {
            type: 'paragraph',
            data: { text: 'inserting block #1' },
          },
          {
            type: 'paragraph',
            data: { text: 'inserting block #2' },
          },
        ], index)); // paste to the 0 index

        cy.get('[data-cy=editorjs]')
          .find('.ce-block')
          .each(($el, i) => {
            switch (i) {
              case 0:
                cy.wrap($el).should('have.text', 'inserting block #1');
                break;
              case 1:
                cy.wrap($el).should('have.text', 'inserting block #2');
                break;
              case 2:
                cy.wrap($el).should('have.text', 'first block');
                break;
            }
          });
      });
    });
  });

  describe('.convert()', function () {
    it('should convert a Block to another type if original Tool has "conversionConfig.export" and target Tool has "conversionConfig.import". Should return BlockAPI as well.', function () {
      /**
       * Mock of Tool with conversionConfig
       */
      class ConvertableTool extends ToolMock {
        /**
         * Specify how to import string data to this Tool
         */
        public static get conversionConfig(): ConversionConfig {
          return {
            import: 'text',
          };
        }

        /**
         * Specify how to display Tool in a Toolbox
         */
        public static get toolbox(): ToolboxConfig {
          return {
            icon: '',
            title: 'Convertable tool',
          };
        }
      }

      const existingBlock = {
        id: 'test-id-123',
        type: 'paragraph',
        data: {
          text: 'Some text',
        },
      };

      cy.createEditor({
        tools: {
          convertableTool: {
            class: ConvertableTool,
          },
        },
        data: {
          blocks: [
            existingBlock,
          ],
        },
      }).then(async (editor) => {
        const { convert } = editor.blocks;

        const returnValue = await convert(existingBlock.id, 'convertableTool');

        // wait for block to be converted
        cy.wait(100).then(async () => {
          /**
           * Check that block was converted
           */
          const { blocks } = await editor.save();

          expect(blocks.length).to.eq(1);
          expect(blocks[0].type).to.eq('convertableTool');
          expect(blocks[0].data.text).to.eq(existingBlock.data.text);

          /**
           * Check that returned value is BlockAPI
           */
          expect(returnValue).to.containSubset({
            name: 'convertableTool',
            id: blocks[0].id,
          });
        });
      });
    });

    it('should keep inline formatting allowed by the target Tool sanitize config for the imported field', function () {
      /**
       * Mock of Tool whose sanitize config describes its data fields
       */
      class ConvertableTool extends ToolMock {
        /**
         * Specify how to import string data to this Tool
         */
        public static get conversionConfig(): ConversionConfig {
          return {
            import: 'text',
          };
        }

        /**
         * Rules for the "text" field: only bold is allowed
         */
        public static get sanitize(): SanitizerConfig {
          return {
            text: {
              b: true,
            },
          };
        }
      }

      const existingBlock = {
        id: 'test-id-123',
        type: 'paragraph',
        data: {
          text: 'Some <b>bold</b> and <u>underlined</u> text',
        },
      };

      cy.createEditor({
        tools: {
          convertableTool: {
            class: ConvertableTool,
            inlineToolbar: false,
          },
        },
        data: {
          blocks: [
            existingBlock,
          ],
        },
      }).then(async (editor) => {
        await editor.blocks.convert(existingBlock.id, 'convertableTool');

        /**
         * Check the rendered Block: saving sanitizes the data once more and would hide the data passed to the Tool
         */
        cy.get('[data-cy=editorjs]')
          .find('.ce-block__content [contenteditable]')
          .should('have.html', 'Some <b>bold</b> and underlined text');
      });
    });

    it('should throw an error if nonexisting Block id passed', function () {
      cy.createEditor({})
        .then((editor) => {
          /**
           * Call the 'convert' api method with nonexisting Block id
           */
          const fakeId = 'WRNG_ID';
          const { convert } = editor.blocks;

          return convert(fakeId, 'convertableTool')
            .catch((error) => {
              expect(error.message).to.be.eq(`Block with id "${fakeId}" not found`);
            });
        });
    });

    it('should throw an error if nonexisting Tool name passed', function () {
      const existingBlock = {
        id: 'test-id-123',
        type: 'paragraph',
        data: {
          text: 'Some text',
        },
      };

      cy.createEditor({
        data: {
          blocks: [
            existingBlock,
          ],
        },
      }).then((editor) => {
        /**
         * Call the 'convert' api method with nonexisting tool name
         */
        const nonexistingToolName = 'WRNG_TOOL_NAME';
        const { convert } = editor.blocks;

        return convert(existingBlock.id, nonexistingToolName)
          .catch((error) => {
            expect(error.message).to.be.eq(`Block Tool with type "${nonexistingToolName}" not found`);
          });
      });
    });

    it('should throw an error if some tool does not provide "conversionConfig"', function () {
      const existingBlock = {
        id: 'test-id-123',
        type: 'paragraph',
        data: {
          text: 'Some text',
        },
      };

      /**
       * Mock of Tool without conversionConfig
       */
      class ToolWithoutConversionConfig extends ToolMock {}

      cy.createEditor({
        tools: {
          nonConvertableTool: {
            class: ToolWithoutConversionConfig,
            shortcut: 'CMD+SHIFT+H',
          },
        },
        data: {
          blocks: [
            existingBlock,
          ],
        },
      }).then((editor) => {
        /**
         * Call the 'convert' api method with tool that does not provide "conversionConfig"
         */
        const { convert } = editor.blocks;

        return convert(existingBlock.id, 'nonConvertableTool')
          .catch((error) => {
            expect(error.message).to.be.eq(`Conversion from "paragraph" to "nonConvertableTool" is not possible. NonConvertableTool tool(s) should provide a "conversionConfig"`);
          });
      });
    });

    it('should pass tool config to the conversionConfig.import method of the tool', function () {
      const existingBlock = {
        id: 'test-id-123',
        type: 'paragraph',
        data: {
          text: 'Some text',
        },
      };

      const conversionTargetToolConfig = {
        defaultStyle: 'defaultStyle',
      };

      /**
       * Mock of Tool with conversionConfig
       */
      class ToolWithConversionConfig extends ToolMock {
        /**
         * Specify conversion config of the tool
         */
        public static get conversionConfig(): {
          /**
           * Method that is responsible for conversion from data to string
           */
          export: (data: string) => string;

          /**
           * Method that is responsible for conversion from string to data
           * Should return stringified config to see, if Editor actually passed tool config to it
           */
          import: (content: string, config: ToolConfig) => MockToolData;
          } {
          return {
            export: (data) => data,
            /**
             * Passed config should be returned
             */
            import: (_content, config) => {
              return { text: JSON.stringify(config) };
            },
          };
        }
      }

      cy.createEditor({
        tools: {
          conversionTargetTool: {
            class: ToolWithConversionConfig,
            config: conversionTargetToolConfig,
          },
        },
        data: {
          blocks: [
            existingBlock,
          ],
        },
      }).then(async (editor) => {
        const { convert } = editor.blocks;

        await convert(existingBlock.id, 'conversionTargetTool');

        // wait for block to be converted
        cy.wait(100).then(async () => {
          /**
           * Check that block was converted
           */
          const { blocks } = await editor.save();

          expect(blocks.length).to.eq(1);
          expect(blocks[0].type).to.eq('conversionTargetTool');

          /**
           * Check that tool converted returned config as a result of import
           */
          expect(blocks[0].data.text).to.eq(JSON.stringify(conversionTargetToolConfig));
        });
      });
    });
  });
});
