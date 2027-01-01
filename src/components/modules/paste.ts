import Module from '../__module';
import $ from '../dom';
import * as _ from '../utils';
import type {
  BlockAPI,
  PasteEvent,
  PasteEventDetail,
  SanitizerConfig,
  SanitizerRule
} from '../../../types';
import type { SavedData } from '../../../types/data-formats';
import { clean, mergeSanitizerConfigs, sanitizeBlocks } from '../utils/sanitizer';
import { canPasteInline, isNativeInputTextTransfer, pasteStructuralTags } from '../utils/paste';
import type BlockToolAdapter from '../tools/block';
import type Block from '../block';

/**
 * Tag substitute object.
 */
interface TagSubstitute {
  /**
   * Name of related Tool
   *
   */
  tool: BlockToolAdapter;

  /**
   * If a Tool specifies just a tag name, all the attributes will be sanitized.
   * But Tool can explicitly specify sanitizer configuration for supported tags
   */
  sanitizationConfig?: SanitizerRule;

  /**
   * Optional filter function to decide whether a specific element matches this tag substitute.
   * When provided, an element must pass the filter in addition to matching the tag name.
   */
  filter?: (el: Element) => boolean;
}

/**
 * Pattern substitute object.
 */
interface PatternSubstitute {
  /**
   * Pattern`s key
   */
  key: string;

  /**
   * Pattern regexp
   */
  pattern: RegExp;

  /**
   * Name of related Tool
   */
  tool: BlockToolAdapter;
}

/**
 * Files` types substitutions object.
 */
interface FilesSubstitution {
  /**
   * Array of file extensions Tool can handle
   *
   * @type {string[]}
   */
  extensions: string[];

  /**
   * Array of MIME types Tool can handle
   *
   * @type {string[]}
   */
  mimeTypes: string[];
}

/**
 * Processed paste data object.
 *
 * @interface PasteData
 */
interface PasteData {
  /**
   * Name of related Tool
   *
   * @type {string}
   */
  tool: string;

  /**
   * Pasted data. Processed and wrapped to HTML element
   *
   * @type {HTMLElement}
   */
  content: HTMLElement;

  /**
   * Pasted data
   */
  event: PasteEvent;

  /**
   * True if content should be inserted as new Block
   *
   * @type {boolean}
   */
  isBlock: boolean;
}

/**
 * @class Paste
 * @classdesc Contains methods to handle paste on editor
 * @module Paste
 * @version 2.0.0
 */
export default class Paste extends Module {
  /** If string`s length is greater than this number we don't check paste patterns */
  public static readonly PATTERN_PROCESSING_MAX_LENGTH = 450;

  /** Custom EditorJS mime-type to handle in-editor copy/paste actions */
  public readonly MIME_TYPE = 'application/x-editor-js';

  /**
   * Tags` substitutions parameters
   */
  private toolsTags: { [tag: string]: TagSubstitute } = {};

  /**
   * Store tags to substitute by tool name
   */
  private tagsByTool: { [tools: string]: string[] } = {};

  /** Patterns` substitutions parameters */
  private toolsPatterns: PatternSubstitute[] = [];

  /** Files` substitutions parameters */
  private toolsFiles: {
    [tool: string]: FilesSubstitution;
  } = {};

  /**
   * List of tools which do not need a paste handling
   */
  private exceptionList: string[] = [];

  /**
   * Set onPaste callback and collect tools` paste configurations
   */
  public async prepare(): Promise<void> {
    this.processTools();
  }

  /**
   * Set read-only state
   *
   * @param {boolean} readOnlyEnabled - read only flag value
   */
  public toggleReadOnly(readOnlyEnabled: boolean): void {
    if (!readOnlyEnabled) {
      this.setCallback();
    } else {
      this.unsetCallback();
    }
  }

  /**
   * Handle pasted or dropped data transfer object
   *
   * @param {DataTransfer} dataTransfer - pasted or dropped data transfer object
   */
  public async processDataTransfer(dataTransfer: DataTransfer): Promise<void> {
    const { Tools } = this.Editor;
    const types = dataTransfer.types;

    /**
     * In Microsoft Edge types is DOMStringList. So 'contains' is used to check if 'Files' type included
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const includesFiles = types.includes ? types.includes('Files') : (types as any).contains('Files');

    if (includesFiles && !_.isEmpty(this.toolsFiles)) {
      await this.processFiles(dataTransfer.files);

      return;
    }

    const editorJSData = dataTransfer.getData(this.MIME_TYPE);
    const plainData = dataTransfer.getData('text/plain');
    const htmlData = dataTransfer.getData('text/html');

    /**
     * If EditorJS json is passed, insert it
     */
    if (editorJSData) {
      try {
        this.insertEditorJSData(JSON.parse(editorJSData));

        return;
      } catch (e) { } // Do nothing and continue execution as usual if error appears
    }

    /** Add all tags that can be substituted to sanitizer configuration */
    const toolsTags = Object.keys(this.toolsTags).reduce((result, tag) => {
      /**
       * If Tool explicitly specifies sanitizer configuration for the tag, use it.
       * Otherwise, remove all attributes
       */
      result[tag.toLowerCase()] = this.toolsTags[tag].sanitizationConfig ?? {};

      return result;
    }, {});

    /**
     * Keep block tags until HTML is split into Blocks, so list items, table cells and lines stay distinct.
     * Tool configs are spread after these rules so a Tool can still strip a tag with `false`.
     */
    const structuralTags = pasteStructuralTags.reduce((result, tag) => {
      result[tag] = {};

      return result;
    }, {} as SanitizerConfig);
    const customConfig = {
      ...structuralTags,
      ...mergeSanitizerConfigs(toolsTags, Tools.getAllInlineToolsSanitizeConfig()),
      br: {},
    };
    const cleanData = clean(htmlData, customConfig, true);

    /** Sanitization can leave text from an HTML-only transfer, even when it removes every tag. */
    if (
      !cleanData.trim() ||
      (Boolean(plainData) && (cleanData.trim() === plainData || !$.isHTMLString(cleanData)))
    ) {
      await this.processText(plainData);
    } else {
      await this.processText(cleanData, true);
    }
  }

  /**
   * Process pasted text and divide them into Blocks
   *
   * @param {string} data - text to process. Can be HTML or plain.
   * @param {boolean} isHTML - if passed string is HTML, this parameter should be true
   */
  public async processText(data: string, isHTML = false): Promise<void> {
    const { BlockManager } = this.Editor;
    const dataToInsert = isHTML ? this.processHTML(data) : this.processPlain(data);

    if (!dataToInsert.length) {
      return;
    }

    /**
     * A single inline fragment still goes through pattern matching and caret insertion
     */
    if (dataToInsert.length === 1 && !dataToInsert[0].isBlock) {
      await this.processInlinePaste(dataToInsert[0]);

      return;
    }

    const { currentBlock } = BlockManager;

    /**
     * Keep the previous paste behaviour for a non-empty Block with one input
     */
    if (currentBlock && currentBlock.isEmpty === false && currentBlock.inputs.length <= 1) {
      /**
       * @todo split this Block at the caret and paste there
       */
      if (dataToInsert.length === 1) {
        await this.pasteSingleBlockInlineOrBelow(dataToInsert[0]);
      } else {
        await this.insertPastedBlocks(dataToInsert);
      }

      return;
    }

    await this.processBlocksPaste(dataToInsert);
  }

  /**
   * Set onPaste callback handler
   */
  private setCallback(): void {
    this.listeners.on(this.Editor.UI.nodes.holder, 'paste', this.handlePasteEvent);
  }

  /**
   * Unset onPaste callback handler
   */
  private unsetCallback(): void {
    this.listeners.off(this.Editor.UI.nodes.holder, 'paste', this.handlePasteEvent);
  }

  /**
   * Get and process tool`s paste configs
   */
  private processTools(): void {
    const tools = this.Editor.Tools.blockTools;

    Array
      .from(tools.values())
      .forEach(this.processTool);
  }

  /**
   * Process paste config for each tool
   *
   * @param tool - BlockTool object
   */
  private processTool = (tool: BlockToolAdapter): void => {
    try {
      const toolInstance = tool.create({}, {} as BlockAPI, false);

      if (tool.pasteConfig === false) {
        this.exceptionList.push(tool.name);

        return;
      }

      if (!_.isFunction(toolInstance.onPaste)) {
        return;
      }

      this.getTagsConfig(tool);
      this.getFilesConfig(tool);
      this.getPatternsConfig(tool);
    } catch (e) {
      _.log(
        `Paste handling for «${tool.name}» Tool hasn't been set up because of the error`,
        'warn',
        e
      );
    }
  };

  /**
   * Get tags name list from either tag name or sanitization config.
   *
   * @param {string | object} tagOrSanitizeConfig - tag name or sanitize config object.
   * @returns {string[]} array of tags.
   */
  private collectTagNames(tagOrSanitizeConfig: string | SanitizerConfig): string[] {
    /**
     * If string, then it is a tag name.
     */
    if (_.isString(tagOrSanitizeConfig)) {
      return [ tagOrSanitizeConfig ];
    }
    /**
     * If object, then its keys are tags.
     */
    if (_.isObject(tagOrSanitizeConfig)) {
      return Object.keys(tagOrSanitizeConfig);
    }

    /** Return empty tag list */
    return [];
  }

  /**
   * Get tags to substitute by Tool
   *
   * @param tool - BlockTool object
   */
  private getTagsConfig(tool: BlockToolAdapter): void {
    if (tool.pasteConfig === false) {
      return;
    }

    const tagsOrSanitizeConfigs = tool.pasteConfig.tags || [];
    const toolTags = [];

    tagsOrSanitizeConfigs.forEach((tagOrSanitizeConfig) => {
      const tags = this.collectTagNames(tagOrSanitizeConfig);

      /**
       * Add tags to toolTags array
       */
      toolTags.push(...tags);
      tags.forEach((tag) => {
        if (Object.prototype.hasOwnProperty.call(this.toolsTags, tag.toUpperCase())) {
          _.log(
            `Paste handler for «${tool.name}» Tool on «${tag}» tag is skipped ` +
            `because it is already used by «${this.toolsTags[tag.toUpperCase()].tool.name}» Tool.`,
            'warn'
          );

          return;
        }
        /**
         * Get sanitize config for tag.
         */
        const sanitizationConfig = _.isObject(tagOrSanitizeConfig) ? tagOrSanitizeConfig[tag] : null;

        /**
         * If the sanitization config is a function, it acts as a filter —
         * only elements that pass the filter should be treated as substitutable.
         * The function returns a TagConfig: false means reject, anything else means accept.
         */
        const filter = _.isFunction(sanitizationConfig)
          ? (el: Element): boolean => {
            const result = (sanitizationConfig as (el: Element) => unknown)(el);

            return result !== false;
          }
          : undefined;

        this.toolsTags[tag.toUpperCase()] = {
          tool,
          sanitizationConfig,
          filter,
        };
      });
    });

    this.tagsByTool[tool.name] = toolTags.map((t) => t.toUpperCase());
  }

  /**
   * Check if an element matches a registered tag substitute, including any filter function.
   *
   * @param element - the element to check
   * @returns true if the element's tag is registered and passes its filter (if any)
   */
  private isTagSubstitutable(element: Element): boolean {
    const tagSubstitute = this.toolsTags[element.tagName];

    if (!tagSubstitute) {
      return false;
    }

    if (tagSubstitute.filter) {
      return tagSubstitute.filter(element);
    }

    return true;
  }

  /**
   * Get files` types and extensions to substitute by Tool
   *
   * @param tool - BlockTool object
   */
  private getFilesConfig(tool: BlockToolAdapter): void {
    if (tool.pasteConfig === false) {
      return;
    }

    const { files = {} } = tool.pasteConfig;
    let { extensions, mimeTypes } = files;

    if (!extensions && !mimeTypes) {
      return;
    }

    if (extensions && !Array.isArray(extensions)) {
      _.log(`«extensions» property of the onDrop config for «${tool.name}» Tool should be an array`);
      extensions = [];
    }

    if (mimeTypes && !Array.isArray(mimeTypes)) {
      _.log(`«mimeTypes» property of the onDrop config for «${tool.name}» Tool should be an array`);
      mimeTypes = [];
    }

    if (mimeTypes) {
      mimeTypes = mimeTypes.filter((type) => {
        if (!_.isValidMimeType(type)) {
          _.log(`MIME type value «${type}» for the «${tool.name}» Tool is not a valid MIME type`, 'warn');

          return false;
        }

        return true;
      });
    }

    this.toolsFiles[tool.name] = {
      extensions: extensions || [],
      mimeTypes: mimeTypes || [],
    };
  }

  /**
   * Get RegExp patterns to substitute by Tool
   *
   * @param tool - BlockTool object
   */
  private getPatternsConfig(tool: BlockToolAdapter): void {
    if (
      tool.pasteConfig === false ||
      !tool.pasteConfig.patterns ||
      _.isEmpty(tool.pasteConfig.patterns)
    ) {
      return;
    }

    Object.entries(tool.pasteConfig.patterns).forEach(([key, pattern]: [string, RegExp]) => {
      /** Still need to validate pattern as it provided by user */
      if (!(pattern instanceof RegExp)) {
        _.log(
          `Pattern ${pattern} for «${tool.name}» Tool is skipped because it should be a Regexp instance.`,
          'warn'
        );
      }

      this.toolsPatterns.push({
        key,
        pattern,
        tool,
      });
    });
  }

  /**
   * Check if Editor should process pasted data and pass data transfer object to handler
   *
   * @param {ClipboardEvent} event - clipboard event
   */
  private handlePasteEvent = async (event: ClipboardEvent): Promise<void> => {
    const { BlockManager, Toolbar } = this.Editor;

    /**
     * When someone pasting into a block, its more stable to set current block by event target, instead of relying on current block set before
     */
    const currentBlock = BlockManager.setCurrentBlockByChildNode(event.target as HTMLElement);

    /** If target is native input or is not Block, use browser behaviour */
    if (
      !currentBlock || isNativeInputTextTransfer(event.target, event.clipboardData)
    ) {
      return;
    }

    /**
     * If Tools is in list of errors, skip processing of paste event
     */
    if (currentBlock !== undefined && this.exceptionList.includes(currentBlock.name)) {
      return;
    }

    event.preventDefault();
    this.processDataTransfer(event.clipboardData);

    Toolbar.close();
  };

  /**
   * Get files from data transfer object and insert related Tools
   *
   * @param {FileList} items - pasted or dropped items
   */
  private async processFiles(items: FileList): Promise<void> {
    const { BlockManager } = this.Editor;

    let dataToInsert: { type: string; event: PasteEvent }[];

    dataToInsert = await Promise.all(
      Array
        .from(items)
        .map((item) => this.processFile(item))
    );
    dataToInsert = dataToInsert.filter((data) => !!data);

    const isCurrentBlockDefault = BlockManager.currentBlock.tool.isDefault;
    const needToReplaceCurrentBlock = isCurrentBlockDefault && BlockManager.currentBlock.isEmpty;

    await Promise.all(dataToInsert.map(
      (data, i) => BlockManager.paste(data.type, data.event, i === 0 && needToReplaceCurrentBlock)
    ));
  }

  /**
   * Get information about file and find Tool to handle it
   *
   * @param {File} file - file to process
   */
  private async processFile(file: File): Promise<{ event: PasteEvent; type: string }> {
    const extension = _.getFileExtension(file);

    const foundConfig = Object
      .entries(this.toolsFiles)
      // eslint-disable-next-line @typescript-eslint/no-unused-vars, no-unused-vars
      .find(([toolName, { mimeTypes, extensions } ]) => {
        const [fileType, fileSubtype] = file.type.split('/');

        const foundExt = extensions.find((ext) => ext.toLowerCase() === extension.toLowerCase());
        const foundMimeType = mimeTypes.find((mime) => {
          const [type, subtype] = mime.split('/');

          return type === fileType && (subtype === fileSubtype || subtype === '*');
        });

        return !!foundExt || !!foundMimeType;
      });

    if (!foundConfig) {
      return;
    }

    const [ tool ] = foundConfig;
    const pasteEvent = this.composePasteEvent('file', {
      file,
    });

    return {
      event: pasteEvent,
      type: tool,
    };
  }

  /**
   * Split HTML string to blocks and return it as array of Block data
   *
   * @param {string} innerHTML - html string to process
   * @param {boolean} usePasteTools - when false, ignore Tool tag substitutions and split as default Blocks
   * @returns {PasteData[]}
   */
  private processHTML(innerHTML: string, usePasteTools = true): PasteData[] {
    const { Tools } = this.Editor;

    /**
     * @todo Research, do we really need to always wrap innerHTML to a div:
     *  - <img> tag could be processed separately, but for now it becomes div-wrapped
     *    and then .getNodes() returns strange: [document-fragment, img]
     *    (description of the method says that it should should return only block tags or fragments,
     *     but there are inline-block element along with redundant empty fragment)
     *  - probably this is a reason of bugs with unexpected new block creation instead of inline pasting:
     *      - https://github.com/codex-team/editor.js/issues/1427
     *      - https://github.com/codex-team/editor.js/issues/1244
     *      - https://github.com/codex-team/editor.js/issues/740
     */
    const wrapper = $.make('DIV');

    wrapper.innerHTML = innerHTML;

    /**
     * JetBrains IDEs separate code lines with <br> inside <pre>.
     * Both textContent and the sanitizer of a Code Tool drop <br>, so the lines would be glued together.
     */
    wrapper.querySelectorAll('pre br').forEach((br) => br.replaceWith('\n'));

    const nodes = this.getNodes(wrapper, usePasteTools);

    return nodes
      /**
       * flatMap: an unclaimed <pre> becomes several default Blocks, one per line.
       */
      .flatMap((node) => {
        let content: HTMLElement;
        let tool = Tools.defaultTool;
        let isBlock = false;
        let shouldFlattenNestedWrappers = false;

        switch (node.nodeType) {
          /** If node is a document fragment, use temp wrapper to get innerHTML */
          case Node.DOCUMENT_FRAGMENT_NODE:
            content = $.make('div');
            content.appendChild(node);
            break;

          /** If node is an element, then there might be a substitution */
          case Node.ELEMENT_NODE:
            content = node as HTMLElement;

            if (usePasteTools && this.isTagSubstitutable(content)) {
              tool = this.toolsTags[content.tagName].tool;
              /**
               * Only a tag claimed by a Tool has to become a Block.
               * A single unclaimed wrapper, such as <div>text</div> copied from VS Code, is pasted at the caret as plain text.
               */
              isBlock = true;
            } else if (content.tagName === 'PRE') {
              /**
               * An unclaimed <pre> used to fall back to text/plain, which split lines.
               * Keep that split now that the first sanitizer pass leaves the tag in place.
               */
              return this.processPlain(content.textContent ?? '');
            } else {
              /**
               * The second clean() sanitizes inner HTML with the Tool config, but leaves the outer tag.
               * Move unclaimed content into a <div> so tags such as <li>, <tr> and <hr> are dropped.
               */
              const wrapperDiv = $.make('div');

              while (content.firstChild) {
                wrapperDiv.appendChild(content.firstChild);
              }

              content = wrapperDiv;
              shouldFlattenNestedWrappers = true;
            }
            break;

          default:
            return [];
        }

        /**
         * Returns empty array if there is no paste config
         */
        const { tags: tagsOrSanitizeConfigs } = tool.pasteConfig || { tags: [] };

        /**
         * Reduce the tags or sanitize configs to a single array of sanitize config.
         * For example:
         * If sanitize config is
         * [ 'tbody',
         *   {
         *     table: {
         *       width: true,
         *       height: true,
         *     },
         *   },
         *   {
         *      td: {
         *        colspan: true,
         *        rowspan: true,
         *      },
         *      tr: {  // <-- the second tag
         *        height: true,
         *      },
         *   },
         * ]
         * then sanitize config will be
         * [
         *  'table':{},
         *  'tbody':{width: true, height: true}
         *  'td':{colspan: true, rowspan: true},
         *  'tr':{height: true}
         * ]
         */
        const toolTags = tagsOrSanitizeConfigs.reduce((result, tagOrSanitizeConfig) => {
          const tags = this.collectTagNames(tagOrSanitizeConfig);

          tags.forEach((tag) => {
            const sanitizationConfig = _.isObject(tagOrSanitizeConfig) ? tagOrSanitizeConfig[tag] : null;

            result[tag.toLowerCase()] = sanitizationConfig || {};
          });

          return result;
        }, {});

        const customConfig = mergeSanitizerConfigs(toolTags, tool.baseSanitizeConfig);

        /**
         * Unclaimed cells and nested blocks lose their tags in the flattening below or in the second clean().
         * A space inside each such element keeps neighbouring text from gluing together.
         */
        this.addSpacesBetweenElementsToUnwrap(content, customConfig, shouldFlattenNestedWrappers);

        /**
         * getNodes already kept this element as one Block, but only direct children were checked.
         * Nested blocks hidden in td, th, dd or another non-block wrapper would otherwise survive,
         * because Paragraph keeps <p>, and the Block would split into several lines.
         * Media stays: unwrapping an element that $.hasMedia() would drop it.
         */
        if (shouldFlattenNestedWrappers === true) {
          const nestedWrapperSelector = pasteStructuralTags.join(',');
          const findNestedWrapper = (): Element | undefined => {
            return Array.from(content.querySelectorAll(nestedWrapperSelector))
              .find((element) => $.hasMedia(element) === false);
          };
          let nestedWrapper = findNestedWrapper();

          while (nestedWrapper) {
            nestedWrapper.replaceWith(...Array.from(nestedWrapper.childNodes));
            nestedWrapper = findNestedWrapper();
          }
        }

        /**
         * A workaround for the HTMLJanitor bug with Tables (incorrect sanitizing of table.innerHTML)
         * https://github.com/guardian/html-janitor/issues/3
         */
        if (content.tagName.toLowerCase() === 'table') {
          const cleanTableHTML = clean(content.outerHTML, customConfig);
          const tmpWrapper = $.make('div', undefined, {
            innerHTML: cleanTableHTML,
          });

          if (tmpWrapper.firstElementChild) {
            /**
             * Safe: tmpWrapper is an HTML div, and clean() returns the same table HTML, so the child is an HTMLElement, not SVG or MathML.
             */
            content = tmpWrapper.firstElementChild as HTMLElement;
          }
        } else {
          content.innerHTML = clean(content.innerHTML, customConfig);
        }

        const event = this.composePasteEvent('tag', {
          data: content,
        });

        return [ {
          content,
          isBlock,
          tool: tool.name,
          event,
        } ];
      })
      .filter((data) => {
        const isEmpty = $.isEmpty(data.content);
        const isSingleTag = $.isSingleTag(data.content);

        return !isEmpty || isSingleTag;
      });
  }

  /**
   * Split plain text by new line symbols and return it as array of Block data
   *
   * @param {string} plain - string to process
   * @returns {PasteData[]}
   */
  private processPlain(plain: string): PasteData[] {
    const { defaultBlock } = this.config as { defaultBlock: string };

    if (!plain) {
      return [];
    }

    const tool = defaultBlock;

    return plain
      .split(/\r?\n/)
      .filter((text) => text.trim())
      .map((text) => {
        const content = $.make('div');

        content.textContent = text;

        const event = this.composePasteEvent('tag', {
          data: content,
        });

        return {
          content,
          tool,
          isBlock: false,
          event,
        };
      });
  }

  /**
   * Insert pasted Blocks: inline into the current Block when its content allows it, otherwise replace the current Block or insert below
   *
   * @param dataToInsert - Blocks to insert
   */
  private async processBlocksPaste(dataToInsert: PasteData[]): Promise<void> {
    const { BlockManager } = this.Editor;
    const { currentBlock } = BlockManager;

    /**
     * blocks.renderFromHTML() clears the editor without creating a new Block
     */
    if (!currentBlock) {
      await this.insertPastedBlocks(dataToInsert);

      return;
    }

    /**
     * currentInput is undefined when the Block has no inputs, for example Delimiter
     */
    if (!currentBlock.currentInput) {
      await this.insertPastedBlocks(dataToInsert);

      return;
    }

    /**
     * An empty default Block is always replaced, and the pasted Blocks keep their Tools
     */
    if (currentBlock.tool.isDefault && currentBlock.isEmpty) {
      await this.insertPastedBlocks(dataToInsert, true);

      return;
    }

    const blocks = this.prepareBlocksForInlinePaste(dataToInsert);

    if (!blocks.length) {
      return;
    }

    const firstBlock = blocks[0];
    const canPasteFirstInline = canPasteInline(firstBlock.content);

    /**
     * A list pasted into an empty List should stay a list, not flatten into one item
     * @todo check this condition:
     * - does it work as expected?
     */
    if (
      currentBlock.isEmpty === true &&
      canPasteFirstInline === false &&
      firstBlock.tool === currentBlock.name
    ) {
      await this.insertPastedBlocks(blocks, true);

      return;
    }

    let pastedInline = false;
    let blocksBelow = blocks;

    /**
     * A non-empty Block with several inputs cannot be split, so leading inlineable Blocks
     * go into the current input joined by <br>. The same join is used when line breaks are enabled.
     * Without either, only the first Block can go inline. The rest stay in blocksBelow.
     */
    const isNonEmptyBlockWithSeveralInputs = currentBlock.isEmpty === false
      && currentBlock.inputs.length > 1;
    const pasteWithLineBreaks = isNonEmptyBlockWithSeveralInputs
      || currentBlock.tool.isLineBreaksEnabled === true;

    if (pasteWithLineBreaks === true) {
      const inlineBlocks: PasteData[] = [];
      let index = 0;

      /**
       * Collect Blocks that can go into the current input, later joined by <br>:
       * - can go inline as a whole (`<p>Hello</p>`, a list with one item): keep the Block
       * - contains media: stop; this Block and everything after it go below
       * - cannot go inline as a whole, no media (`<ul>` with two items, a table row): split into lines
       * - a line that still cannot go inline (`<hr>`, empty): drop it, keep the rest inline
       */
      while (index < blocks.length) {
        const block = blocks[index];

        if (canPasteInline(block.content)) {
          inlineBlocks.push(...this.splitBlockIntoLines(block));
          index++;
          continue;
        }

        /**
         * Media would be lost if the Block were flattened, so it and everything after it go below
         */
        if ($.hasMedia(block.content)) {
          break;
        }

        /**
         * Split into lines the same way as paste without a Tool.
         * Lines that still cannot go inline, such as `<hr>`, are dropped so the rest of the list stays inline.
         */
        const lines = this.processHTML(block.content.outerHTML, false)
          .filter((line) => canPasteInline(line.content));

        inlineBlocks.push(...lines);
        index++;
      }

      blocksBelow = blocks.slice(index);

      if (inlineBlocks.length) {
        this.pasteInline(inlineBlocks);
        pastedInline = true;
      }
    } else if (canPasteFirstInline === true) {
      this.pasteInline([ firstBlock ]);
      pastedInline = true;
      blocksBelow = blocks.slice(1);
    }

    if (pastedInline) {
      if (blocksBelow.length) {
        await this.insertPastedBlocks(blocksBelow);
      }

      return;
    }

    /**
     * Nothing was pasted inline: replace a single-input Block, keep a multi-input or inputless one
     */
    if (currentBlock.inputs.length === 1) {
      await this.insertPastedBlocks(blocks, true);
    } else {
      await this.insertPastedBlocks(blocks);
    }
  }

  /**
   * Prepare Blocks for inline paste.
   * Leading Blocks that can go inline stay as they are, except a <pre>, which is split into default Blocks, one per non-empty line.
   * The first Block that cannot go inline, and everything after it, is left unchanged.
   *
   * @param dataToInsert - Blocks to insert
   * @returns Blocks ready for inline paste
   */
  private prepareBlocksForInlinePaste(dataToInsert: PasteData[]): PasteData[] {
    const pastingBlocks: PasteData[] = [];

    for (let index = 0; index < dataToInsert.length; index++) {
      const block = dataToInsert[index];

      if (canPasteInline(block.content) === false) {
        pastingBlocks.push(...dataToInsert.slice(index));
        break;
      }

      pastingBlocks.push(...this.splitBlockIntoLines(block));
    }

    return pastingBlocks;
  }

  /**
   * Split a Block that can go inline into the lines it consists of.
   * Usually it is a single line, so the Block is returned as is.
   *
   * @param block - Block to paste inline
   * @returns Blocks to paste inline, one per line
   */
  private splitBlockIntoLines(block: PasteData): PasteData[] {
    /**
     * Newlines inside <pre> are separate lines. Pasted inline as one Block, they would be glued into a single string.
     */
    if (block.content.tagName === 'PRE') {
      return this.processPlain(block.content.textContent ?? '');
    }

    return [ block ];
  }

  /**
   * Sanitize each piece with the current Tool and insert them at the caret, joined by <br>
   *
   * @param blocks - Blocks to paste inline
   */
  private pasteInline(blocks: PasteData[]): void {
    const { Caret, BlockManager } = this.Editor;
    const { currentBlock } = BlockManager;

    if (!currentBlock) {
      return;
    }

    const html = blocks
      .map((block) => clean(block.content.innerHTML, currentBlock.tool.baseSanitizeConfig))
      .join('<br>');

    Caret.insertContentAtCaretPosition(html);
  }

  /**
   * Insert pasted Blocks after the current one. Optionally replace the current Block with the first pasted Block.
   * Inserts every Block before waiting for onPaste, so delayed Tools still apply in one turn.
   *
   * @param dataToInsert - Blocks to insert
   * @param replaceCurrentBlock - if true, the first Block replaces the current empty Block
   */
  private async insertPastedBlocks(dataToInsert: PasteData[], replaceCurrentBlock = false): Promise<void> {
    const { BlockManager, Caret } = this.Editor;
    const { currentBlock } = BlockManager;
    const canReplace = replaceCurrentBlock && currentBlock !== undefined && currentBlock.isEmpty;
    const blocks = dataToInsert.map((content, i) => BlockManager.insert({
      tool: content.tool,
      replace: i === 0 && canReplace,
    }));

    await Promise.all(blocks.map((block, i) => BlockManager.callOnPaste(block, dataToInsert[i].event)));

    const lastBlock = blocks[blocks.length - 1];

    if (lastBlock !== undefined) {
      Caret.setToBlock(lastBlock, Caret.positions.END);
    }
  }

  /**
   * Paste one Block into a non-empty Block with one input.
   * Same Tool and inline-only content go into the caret. Otherwise the Block is inserted below.
   *
   * @param {PasteData} dataToInsert - data of Block to insert
   */
  private async pasteSingleBlockInlineOrBelow(dataToInsert: PasteData): Promise<void> {
    const { Caret, BlockManager } = this.Editor;
    const { currentBlock } = BlockManager;

    /**
     * If pasted tool isn`t equal current Block or if pasted content contains block elements, insert it as new Block
     */
    if (
      !currentBlock ||
      dataToInsert.tool !== currentBlock.name ||
      !$.containsOnlyInlineElements(dataToInsert.content.innerHTML)
    ) {
      const canReplaceCurrentBlock = currentBlock !== undefined
        && currentBlock.tool.isDefault === true
        && currentBlock.isEmpty === true;
      const insertedBlock = await this.insertBlock(dataToInsert, canReplaceCurrentBlock);

      Caret.setToBlock(insertedBlock, Caret.positions.END);

      return;
    }

    Caret.insertContentAtCaretPosition(dataToInsert.content.innerHTML);
  }

  /**
   * Process paste of an inline fragment:
   * 1. Check patterns only in an empty default Block
   * 2. Replace that Block with the matched Tool
   * 3. Otherwise insert the text at the caret
   *
   * @param {PasteData} dataToInsert - data of Block to insert
   */
  private async processInlinePaste(dataToInsert: PasteData): Promise<void> {
    const { BlockManager, Caret } = this.Editor;
    const { content } = dataToInsert;

    const currentBlockIsDefault = BlockManager.currentBlock && BlockManager.currentBlock.tool.isDefault;
    const currentBlockIsEmpty = BlockManager.currentBlock && BlockManager.currentBlock.isEmpty;

    if (
      currentBlockIsDefault &&
      currentBlockIsEmpty &&
      content.textContent.length < Paste.PATTERN_PROCESSING_MAX_LENGTH
    ) {
      const blockData = await this.processPattern(content.textContent);

      if (blockData) {
        const insertedBlock = await BlockManager.paste(blockData.tool, blockData.event, true);

        Caret.setToBlock(insertedBlock, Caret.positions.END);

        return;
      }
    }

    /** If there is no pattern substitute - insert string as it is */
    if (BlockManager.currentBlock && BlockManager.currentBlock.currentInput) {
      const currentToolSanitizeConfig = BlockManager.currentBlock.tool.baseSanitizeConfig;

      document.execCommand(
        'insertHTML',
        false,
        clean(content.innerHTML, currentToolSanitizeConfig)
      );
    } else {
      const insertedBlock = await this.insertBlock(dataToInsert);

      Caret.setToBlock(insertedBlock, Caret.positions.END);
    }
  }

  /**
   * Get patterns` matches
   *
   * @param {string} text - text to process
   * @returns {Promise<{event: PasteEvent, tool: string}>}
   */
  private async processPattern(text: string): Promise<{ event: PasteEvent; tool: string }> {
    const pattern = this.toolsPatterns.find((substitute) => {
      const execResult = substitute.pattern.exec(text);

      if (!execResult) {
        return false;
      }

      return text === execResult.shift();
    });

    if (!pattern) {
      return;
    }

    const event = this.composePasteEvent('pattern', {
      key: pattern.key,
      data: text,
    });

    return {
      event,
      tool: pattern.tool.name,
    };
  }

  /**
   * Insert pasted Block content to Editor
   *
   * @param {PasteData} data - data to insert
   * @param {boolean} canReplaceCurrentBlock - if true and is current Block is empty, will replace current Block
   * @returns {Promise<Block>} resolves after the pasted content has been applied
   */
  private insertBlock(data: PasteData, canReplaceCurrentBlock = false): Promise<Block> {
    const { BlockManager } = this.Editor;
    const { currentBlock } = BlockManager;
    const replace = canReplaceCurrentBlock && currentBlock && currentBlock.isEmpty;

    return BlockManager.paste(data.tool, data.event, replace);
  }

  /**
   * Insert data passed as application/x-editor-js JSON
   *
   * @param {Array} blocks — Blocks' data to insert
   * @returns {void}
   */
  private insertEditorJSData(blocks: Pick<SavedData, 'id' | 'data' | 'tool'>[]): void {
    const { BlockManager, Caret, Tools } = this.Editor;
    const sanitizedBlocks = sanitizeBlocks(blocks, (name) =>
      Tools.blockTools.get(name).sanitizeConfig
    );

    sanitizedBlocks.forEach(({ tool, data }, i) => {
      let needToReplaceCurrentBlock = false;

      if (i === 0) {
        const isCurrentBlockDefault = BlockManager.currentBlock && BlockManager.currentBlock.tool.isDefault;

        needToReplaceCurrentBlock = isCurrentBlockDefault && BlockManager.currentBlock.isEmpty;
      }

      const block = BlockManager.insert({
        tool,
        data,
        replace: needToReplaceCurrentBlock,
      });

      Caret.setToBlock(block, Caret.positions.END);
    });
  }

  /**
   * True when the sanitizer config keeps this tag
   *
   * @param element - element whose tag is checked
   * @param config - sanitizer config used for the current Block
   */
  private isTagKeptBySanitizeConfig(element: Element, config: SanitizerConfig): boolean {
    const rule = config[element.tagName.toLowerCase()];

    if (rule === undefined || rule === false) {
      return false;
    }

    if (_.isFunction(rule)) {
      return (rule as (el: Element) => unknown)(element) !== false;
    }

    return true;
  }

  /**
   * Insert a space at the edges of each cell or block that is about to be unwrapped,
   * when other content sits next to it and there is no whitespace between them yet.
   * `<td>A<div>B</div>C</td>` becomes `A B C`, not `ABC`.
   * The space has to live inside the element: HTMLJanitor drops whitespace nodes between elements.
   *
   * @param root - Block content about to be sanitized
   * @param config - sanitizer config of the Tool that will receive this Block
   * @param isFlattened - true when nested blocks without media are unwrapped even if the config keeps their tags,
   *   for example `<p>`, which Paragraph claims
   */
  private addSpacesBetweenElementsToUnwrap(root: HTMLElement, config: SanitizerConfig, isFlattened: boolean): void {
    root.querySelectorAll(pasteStructuralTags.join(',')).forEach((element) => {
      const willBeFlattened = isFlattened && $.hasMedia(element) === false;

      if (willBeFlattened === false && this.isTagKeptBySanitizeConfig(element, config)) {
        return;
      }

      const { previousSibling, nextSibling } = element;

      if (/\S$/.test(previousSibling?.textContent ?? '') && /^\s/.test(element.textContent ?? '') === false) {
        element.prepend(' ');
      }

      if (nextSibling && /\S$/.test(element.textContent ?? '') && /^\s/.test(nextSibling.textContent ?? '') === false) {
        element.append(' ');
      }
    });
  }

  /**
   * Decide how one HTML element is cut into paste nodes.
   * Called from {@link getNodes} while walking clipboard HTML.
   *
   * Three results:
   * - inline element (`<b>`, `<a>`): append it to `destNode`, the running inline fragment
   * - one paste Block: a Tool claimed the tag, or it is a block with no nested blocks (`<p>`, `<li>`, a `<tr>` of plain cells)
   * - `void`: the element contains nested blocks or another Tool's tag, so the caller opens it and walks the children.
   *   `<ul><li>One</li><li>Two</li></ul>` is not one Block; each `<li>` becomes one.
   *   A non-default Tool tag hidden behind a non-block wrapper is opened the same way, such as `<img>` in a cell or in a `<span>`. `<p>` in a cell stays inside.
   *   An inline wrapper around blocks is opened too: `<b><ul>…</ul></b>` from Google Docs.
   *
   * @param {Node} node - current node
   * @param {Node[]} nodes - paste nodes already collected before this element
   * @param {Node} destNode - fragment that collects neighbouring inline content
   * @param {boolean} usePasteTools - when false, ignore Tool tag substitutions and split by HTML structure only
   */
  private processElementNode(node: Node, nodes: Node[], destNode: Node, usePasteTools = true): Node[] | void {
    const element = node as HTMLElement;

    const { tool } = usePasteTools ? (this.toolsTags[element.tagName] || {}) : {};
    const toolTags = this.tagsByTool[tool?.name] || [];

    const isSubstitutable = usePasteTools && this.isTagSubstitutable(element);
    const isBlockElement = $.isBlockElement(element);

    /**
     * Direct children are not enough: a wrapper such as <td> or <span> can hide a Tool tag.
     * <p> does not count: Paragraph is the default Tool and would otherwise split every cell.
     */
    const isAnotherToolTag = (child: Element): boolean => {
      return usePasteTools === true
        && this.isTagSubstitutable(child) === true
        && toolTags.includes(child.tagName) === false;
    };
    const containsHiddenForeignTool = isSubstitutable === false
      && Array.from(element.querySelectorAll('*')).some((descendant) => {
        if (isAnotherToolTag(descendant) === false) {
          return false;
        }

        return this.toolsTags[descendant.tagName].tool.name !== this.Editor.Tools.defaultTool.name;
      });
    const containsAnotherToolTags = Array.from(element.children).some(isAnotherToolTag)
      || containsHiddenForeignTool;

    const containsBlockElements = Array.from(element.children).some(
      (child) => $.isBlockElement(child)
    );

    /**
     * Google Docs wraps the whole clipboard in <b>, so a list can sit inside an inline tag.
     * Such a wrapper is opened, otherwise its items are glued into one fragment.
     * Cells are not opened: blocks inside them stay in the row.
     * Links are not opened either: the href would be lost.
     */
    const isCell = !isBlockElement && pasteStructuralTags.includes(element.tagName.toLowerCase());
    const isInlineWrapperOfBlocks = !isBlockElement
      && !isCell
      && !$.isAnchor(element)
      && element.querySelector($.blockElements.join(',')) !== null;

    /** Append inline elements to previous fragment */
    if (!isBlockElement && !isSubstitutable && !containsAnotherToolTags && !isInlineWrapperOfBlocks) {
      destNode.appendChild(element);

      return [...nodes, destNode];
    }

    if (
      (isSubstitutable && !containsAnotherToolTags) ||
      (isBlockElement && !containsBlockElements && !containsAnotherToolTags)
    ) {
      return [...nodes, destNode, element];
    }
  }

  /**
   * Recursively divide HTML string to two types of nodes:
   * 1. Block element
   * 2. Document Fragments contained text and markup tags like a, b, i etc.
   *
   * @param {Node} wrapper - wrapper of paster HTML content
   * @param {boolean} usePasteTools - when false, ignore Tool tag substitutions
   * @returns {Node[]}
   */
  private getNodes(wrapper: Node, usePasteTools = true): Node[] {
    const children = Array.from(wrapper.childNodes);
    let elementNodeProcessingResult: Node[] | void;

    const reducer = (nodes: Node[], node: Node): Node[] => {
      if ($.isEmpty(node) && !$.isSingleTag(node as HTMLElement)) {
        return nodes;
      }

      const lastNode = nodes[nodes.length - 1];

      let destNode: Node = new DocumentFragment();

      if (lastNode && $.isFragment(lastNode)) {
        destNode = nodes.pop();
      }

      switch (node.nodeType) {
        /**
         * If node is HTML element:
         * 1. Check if it is inline element
         * 2. Check if it contains another block or substitutable elements
         */
        case Node.ELEMENT_NODE:
          elementNodeProcessingResult = this.processElementNode(node, nodes, destNode, usePasteTools);

          if (elementNodeProcessingResult) {
            return elementNodeProcessingResult;
          }
          break;

        /**
         * If node is text node, wrap it with DocumentFragment
         */
        case Node.TEXT_NODE:
          destNode.appendChild(node);

          return [...nodes, destNode];

        default:
          return [...nodes, destNode];
      }

      const nestedNodes = Array.from(node.childNodes).reduce(reducer, []);

      /**
       * Descending into a nested block would otherwise drop text collected before it,
       * for example "One" in <li>One<ul><li>Two</li></ul></li>
       */
      if ($.isEmpty(destNode) === false) {
        return [...nodes, destNode, ...nestedNodes];
      }

      return [...nodes, ...nestedNodes];
    };

    return children.reduce(reducer, []);
  }

  /**
   * Compose paste event with passed type and detail
   *
   * @param {string} type - event type
   * @param {PasteEventDetail} detail - event detail
   */
  private composePasteEvent(type: string, detail: PasteEventDetail): PasteEvent {
    return new CustomEvent(type, {
      detail,
    }) as PasteEvent;
  }
}
