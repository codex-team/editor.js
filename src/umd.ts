import EditorJS from './codex';
import * as mutations from './block-mutations';

/**
 * Keep the script tag global and CommonJS export constructable.
 */
export default Object.assign(EditorJS, mutations);
