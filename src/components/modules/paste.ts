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
   * @param {boolean} isDragNDrop - true if data transfer comes from drag'n'drop events
   */
  public async processDataTransfer(dataTransfer: DataTransfer, isDragNDrop = false): Promise<void> {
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
    let htmlData = dataTransfer.getData('text/html');

    /**
     * If EditorJS json is passed, insert it
     */
    if (editorJSData) {
      try {
        this.insertEditorJSData(JSON.parse(editorJSData));

        return;
      } catch (e) { } // Do nothing and continue execution as usual if error appears
    }

    /**
     *  If text was drag'n'dropped, wrap content with P tag to insert it as the new Block
     */
    if (isDragNDrop && plainData.trim() && htmlData.trim()) {
      htmlData = '<p>' + (htmlData.trim() ? htmlData : plainData) + '</p>';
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

    const customConfig = {
      ...mergeSanitizerConfigs(toolsTags, Tools.getAllInlineToolsSanitizeConfig()),
      br: {},
    };
    const cleanData = clean(htmlData, customConfig);

    /** If there is no HTML or HTML string is equal to plain one, process it as plain text */
    if (!cleanData.trim() || cleanData.trim() === plainData || !$.isHTMLString(cleanData)) {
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
     * Until split and multi-input paste are implemented, keep the previous behaviour
     * for a non-empty current Block
     */
    if (currentBlock && currentBlock.isEmpty === false) {
      if (dataToInsert.length === 1) {
        await this.processSingleBlock(dataToInsert[0]);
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
   * Check if browser behavior suits better
   *
   * @param {EventTarget} element - element where content has been pasted
   * @returns {boolean}
   */
  private isNativeBehaviour(element: EventTarget): boolean {
    return $.isNativeInput(element);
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
      !currentBlock || (this.isNativeBehaviour(event.target) && !event.clipboardData.types.includes('Files'))
    ) {
      return;
    }

    /**
     * If Tools is in list of errors, skip processing of paste event
     */
    if (currentBlock && this.exceptionList.includes(currentBlock.name)) {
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
   * @returns {PasteData[]}
   */
  private processHTML(innerHTML: string): PasteData[] {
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

    const nodes = this.getNodes(wrapper);

    return nodes
      .map((node) => {
        let content, tool = Tools.defaultTool, isBlock = false;

        switch (node.nodeType) {
          /** If node is a document fragment, use temp wrapper to get innerHTML */
          case Node.DOCUMENT_FRAGMENT_NODE:
            content = $.make('div');
            content.appendChild(node);
            break;

          /** If node is an element, then there might be a substitution */
          case Node.ELEMENT_NODE:
            content = node as HTMLElement;
            isBlock = true;

            if (this.isTagSubstitutable(content)) {
              tool = this.toolsTags[content.tagName].tool;
            }
            break;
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
         * A workaround for the HTMLJanitor bug with Tables (incorrect sanitizing of table.innerHTML)
         * https://github.com/guardian/html-janitor/issues/3
         */
        if (content.tagName.toLowerCase() === 'table') {
          const cleanTableHTML = clean(content.outerHTML, customConfig);
          const tmpWrapper = $.make('div', undefined, {
            innerHTML: cleanTableHTML,
          });

          content = tmpWrapper.firstChild;
        } else {
          content.innerHTML = clean(content.innerHTML, customConfig);
        }

        const event = this.composePasteEvent('tag', {
          data: content,
        });

        return {
          content,
          isBlock,
          tool: tool.name,
          event,
        };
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
     * An empty default Block is always replaced, and the pasted Blocks keep their Tools
     */
    if (currentBlock.tool.isDefault && currentBlock.isEmpty) {
      await this.insertPastedBlocks(dataToInsert, true);

      return;
    }

    const blocks = this.expandLeadingInlinePres(dataToInsert);

    if (!blocks.length) {
      return;
    }

    const { currentInput } = currentBlock;

    /**
     * HTML cannot be inserted into a native input, and a Block without inputs has nowhere to paste
     */
    if (!currentInput || $.isNativeInput(currentInput)) {
      await this.insertPastedBlocks(blocks);

      return;
    }

    const firstBlock = blocks[0];
    const canPasteFirstInline = this.canPasteInline(firstBlock.content);

    /**
     * A list pasted into an empty List should stay a list, not flatten into one item
     */
    if (canPasteFirstInline === false && firstBlock.tool === currentBlock.name) {
      await this.insertPastedBlocks(blocks, true);

      return;
    }

    let pastedInline = false;
    let blocksBelow = blocks;

    if (currentBlock.tool.isLineBreaksEnabled === true) {
      const inlineBlocks: PasteData[] = [];
      let index = 0;

      /**
       * shortcut: lists and tables are not split into lines yet, upgrade when paste sanitizer keeps those tags
       */
      while (index < blocks.length && this.canPasteInline(blocks[index].content)) {
        inlineBlocks.push(blocks[index]);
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
   * Split a <pre> that would be pasted inline into default Blocks, one per non-empty line.
   * A <pre> that will be inserted below keeps its Tool.
   *
   * @param dataToInsert - Blocks to insert
   * @returns Blocks with leading inline <pre> expanded
   */
  private expandLeadingInlinePres(dataToInsert: PasteData[]): PasteData[] {
    const expanded: PasteData[] = [];

    for (let index = 0; index < dataToInsert.length; index++) {
      const block = dataToInsert[index];

      if (this.canPasteInline(block.content) === false) {
        expanded.push(...dataToInsert.slice(index));
        break;
      }

      if (block.content.tagName === 'PRE') {
        expanded.push(...this.processPlain(block.content.textContent ?? ''));
      } else {
        expanded.push(block);
      }
    }

    return expanded;
  }

  /**
   * True when Block content can be inserted inline: it has text, no media, and at most one nested block per level
   *
   * @param content - pasted Block content
   * @returns {boolean}
   */
  private canPasteInline(content: HTMLElement): boolean {
    if ($.isSingleTag(content) || $.isNodeEmpty(content) || $.hasMedia(content)) {
      return false;
    }

    return this.hasInlinePasteStructure(content);
  }

  /**
   * At each nesting level the content is either inline-only, or a single block with only whitespace beside it
   *
   * @param element - element to check
   * @returns {boolean}
   */
  private hasInlinePasteStructure(element: HTMLElement): boolean {
    const childNodes = Array.from(element.childNodes);
    const blockChildren = childNodes.filter((node) => {
      return node.nodeType === Node.ELEMENT_NODE && this.isInlinePasteBlockElement(node as HTMLElement);
    });

    if (blockChildren.length === 0) {
      return true;
    }

    if (blockChildren.length !== 1) {
      return false;
    }

    const [ blockChild ] = blockChildren;
    const hasForeignContent = childNodes.some((node) => {
      if (node === blockChild) {
        return false;
      }

      if (node.nodeType === Node.TEXT_NODE) {
        return (node.textContent ?? '').trim() !== '';
      }

      return node.nodeType !== Node.COMMENT_NODE;
    });

    if (hasForeignContent) {
      return false;
    }

    return this.hasInlinePasteStructure(blockChild as HTMLElement);
  }

  /**
   * Block-level tags for the inline-paste check. td, th and dd are included here and not in $.blockElements,
   * because that list is used to split pasted HTML into Blocks
   *
   * @param element - element to check
   * @returns {boolean}
   */
  private isInlinePasteBlockElement(element: HTMLElement): boolean {
    const tag = element.tagName.toLowerCase();

    return $.isBlockElement(element) || tag === 'td' || tag === 'th' || tag === 'dd';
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
   * Process paste of single Block tool content
   *
   * @param {PasteData} dataToInsert - data of Block to insert
   */
  private async processSingleBlock(dataToInsert: PasteData): Promise<void> {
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
      const insertedBlock = await this.insertBlock(dataToInsert, currentBlock?.tool.isDefault && currentBlock.isEmpty);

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
   * Fetch nodes from Element node
   *
   * @param {Node} node - current node
   * @param {Node[]} nodes - processed nodes
   * @param {Node} destNode - destination node
   */
  private processElementNode(node: Node, nodes: Node[], destNode: Node): Node[] | void {
    const element = node as HTMLElement;

    const { tool } = this.toolsTags[element.tagName] || {};
    const toolTags = this.tagsByTool[tool?.name] || [];

    const isSubstitutable = this.isTagSubstitutable(element);
    const isBlockElement = $.isBlockElement(element);
    const containsAnotherToolTags = Array
      .from(element.children)
      .some(
        (child) => this.isTagSubstitutable(child) && !toolTags.includes(child.tagName)
      );

    const containsBlockElements = Array.from(element.children).some(
      (child) => $.isBlockElement(child)
    );

    /** Append inline elements to previous fragment */
    if (!isBlockElement && !isSubstitutable && !containsAnotherToolTags) {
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
   * @returns {Node[]}
   */
  private getNodes(wrapper: Node): Node[] {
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
          elementNodeProcessingResult = this.processElementNode(node, nodes, destNode);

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

      return [...nodes, ...Array.from(node.childNodes).reduce(reducer, [])];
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
