import { getCaretNodeAndOffset } from '../../../../src/components/utils/caret';

/**
 * Creates a contenteditable, places a collapsed caret with setRange,
 * and returns the utility result together with the element for identity checks.
 *
 * The utility reads window.getSelection() of the same document the test runs in,
 * so the element and the selection are created here, not in the application frame.
 * @param html - innerHTML of the contenteditable
 * @param setRange - places the caret inside the element
 */
function placeCaret(html: string, setRange: (root: HTMLElement) => void): { result: [Node | null, number]; root: HTMLElement } {
  const root = document.createElement('div');

  root.contentEditable = 'true';
  root.innerHTML = html;
  root.dataset.caretTest = 'true';
  document.body.appendChild(root);
  root.focus();
  setRange(root);

  return {
    result: getCaretNodeAndOffset(),
    root,
  };
}

/**
 * Sets a collapsed selection at (node, offset)
 * @param node - selection anchor
 * @param offset - offset in the node
 */
function setCollapsed(node: Node, offset: number): void {
  const range = document.createRange();
  const selection = window.getSelection();

  range.setStart(node, offset);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

describe('getCaretNodeAndOffset', () => {
  afterEach(() => {
    document.querySelectorAll('[data-caret-test]').forEach((element) => element.remove());
  });

  describe('no selection', () => {
    it('should return [null, 0] when there is no selection', () => {
      cy.then(() => {
        window.getSelection().removeAllRanges();

        const [node, offset] = getCaretNodeAndOffset();

        expect(node).to.equal(null);
        expect(offset).to.equal(0);
      });
    });
  });

  describe('caret in a text node', () => {
    it('should return the text node and offset 0 at the start', () => {
      cy.then(() => {
        const { result } = placeCaret('hello world', (root) => setCollapsed(root.firstChild, 0));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello world');
        expect(offset).to.equal(0);
      });
    });

    it('should return the text node and the offset in the middle', () => {
      cy.then(() => {
        const { result } = placeCaret('hello world', (root) => setCollapsed(root.firstChild, 5));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello world');
        expect(offset).to.equal(5);
      });
    });

    it('should return the text node and its length at the end', () => {
      cy.then(() => {
        const { result } = placeCaret('hello world', (root) => setCollapsed(root.firstChild, 11));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello world');
        expect(offset).to.equal(11);
      });
    });
  });

  describe('element focus (focusOffset is a child index)', () => {
    it('should descend to the start of the first text node when focusOffset is 0', () => {
      cy.then(() => {
        const { result } = placeCaret('<div>hello</div>', (root) => setCollapsed(root, 0));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello');
        expect(offset).to.equal(0);
      });
    });

    it('should descend to the start of the next block when focusOffset is in the middle', () => {
      cy.then(() => {
        const { result } = placeCaret('<div>first</div><div>second</div>', (root) => setCollapsed(root, 1));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('second');
        expect(offset).to.equal(0);
      });
    });

    it('should descend to the end of the last text node when focusOffset equals childNodes.length', () => {
      cy.then(() => {
        const { result } = placeCaret('<div>hello</div>', (root) => setCollapsed(root, 1));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello');
        expect(offset).to.equal(5);
      });
    });
  });

  describe('line breaks', () => {
    it('should return [element, 0] when the caret is before a <br> (\`|<br>\`)', () => {
      cy.then(() => {
        const { result, root } = placeCaret('<br>', (element) => setCollapsed(element, 0));
        const [node, offset] = result;

        expect(node).to.equal(root);
        expect(offset).to.equal(0);
      });
    });

    it('should return [element, childIndex] when the caret is before a <br> after text (\`abc|<br>def\`)', () => {
      cy.then(() => {
        const { result, root } = placeCaret('abc<br>def', (element) => setCollapsed(element, 1));
        const [node, offset] = result;

        expect(node).to.equal(root);
        expect(offset).to.equal(1);
      });
    });

    it('should descend into the following text when the caret is after a <br> (\`abc<br>|def\`)', () => {
      cy.then(() => {
        const { result } = placeCaret('abc<br>def', (element) => setCollapsed(element, 2));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('def');
        expect(offset).to.equal(0);
      });
    });

    it('should return [element, 1] when the caret is between two <br> (\`<br>|<br>\`)', () => {
      cy.then(() => {
        const { result, root } = placeCaret('<br><br>', (element) => setCollapsed(element, 1));
        const [node, offset] = result;

        expect(node).to.equal(root);
        expect(offset).to.equal(1);
      });
    });

    it('should return [element, childNodes.length] when the caret is after a trailing <br> (\`abc<br>|\`)', () => {
      cy.then(() => {
        const { result, root } = placeCaret('abc<br>', (element) => setCollapsed(element, 2));
        const [node, offset] = result;

        expect(node).to.equal(root);
        expect(offset).to.equal(2);
      });
    });

    it('should return [div, 0] when the caret is before the placeholder <br> in \`<div>|<br></div>\`', () => {
      cy.then(() => {
        const { result, root } = placeCaret('<div><br></div>', (element) => {
          setCollapsed(element.querySelector('div'), 0);
        });
        const [node, offset] = result;
        const div = root.querySelector('div');

        expect(node).to.equal(div);
        expect(offset).to.equal(0);
      });
    });

    it('should return [div, 1] when the caret is after the placeholder <br> in \`<div><br>|</div>\`', () => {
      cy.then(() => {
        const { result, root } = placeCaret('<div><br></div>', (element) => {
          setCollapsed(element.querySelector('div'), 1);
        });
        const [node, offset] = result;
        const div = root.querySelector('div');

        expect(node).to.equal(div);
        expect(offset).to.equal(1);
      });
    });

    it('should map a void focusNode to [parent, index] (Firefox may report the <br> itself)', () => {
      cy.then(() => {
        const root = document.createElement('div');

        root.contentEditable = 'true';
        root.innerHTML = 'abc<br>';
        root.dataset.caretTest = 'true';
        document.body.appendChild(root);

        const br = root.querySelector('br');

        /**
         * Browsers other than Firefox rarely report <br> as focusNode,
         * so the selection is stubbed to cover that case.
         */
        cy.stub(window, 'getSelection').returns({
          focusNode: br,
          focusOffset: 0,
        });

        const [node, offset] = getCaretNodeAndOffset();

        expect(node).to.equal(root);
        expect(offset).to.equal(1);
      });
    });
  });

  describe('inline elements', () => {
    it('should descend to the start of the text when the caret is before \`<b>hello</b>\`', () => {
      cy.then(() => {
        const { result } = placeCaret('<b>hello</b>', (root) => setCollapsed(root, 0));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello');
        expect(offset).to.equal(0);
      });
    });

    it('should return the text node when the caret is at the start of \`<b>\` text', () => {
      cy.then(() => {
        const { result } = placeCaret('<b>hello</b>', (root) => {
          setCollapsed(root.querySelector('b').firstChild, 0);
        });
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello');
        expect(offset).to.equal(0);
      });
    });

    it('should return the text node when the caret is at the end of \`<b>\` text', () => {
      cy.then(() => {
        const { result } = placeCaret('<b>hello</b>', (root) => {
          setCollapsed(root.querySelector('b').firstChild, 5);
        });
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello');
        expect(offset).to.equal(5);
      });
    });

    it('should descend to the end of the text when the caret is after \`<b>hello</b>\`', () => {
      cy.then(() => {
        const { result } = placeCaret('<b>hello</b>', (root) => setCollapsed(root, 1));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello');
        expect(offset).to.equal(5);
      });
    });

    it('should descend through nested inline elements (\`<b><i>hello</i></b>\`)', () => {
      cy.then(() => {
        const { result } = placeCaret('<b><i>hello</i></b>', (root) => setCollapsed(root, 0));
        const [node, offset] = result;

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('hello');
        expect(offset).to.equal(0);
      });
    });

    it('should return [element, index] when the child is an empty inline element', () => {
      cy.then(() => {
        const { result, root } = placeCaret('<span></span>', (element) => setCollapsed(element, 0));
        const [node, offset] = result;

        expect(node).to.equal(root);
        expect(offset).to.equal(0);
      });
    });
  });

  describe('contenteditable=false child', () => {
    it('should descend into a contenteditable=false child when the caret is before it', () => {
      cy.then(() => {
        const { result } = placeCaret('abc<span contenteditable="false">x</span>def', (root) => setCollapsed(root, 1));
        const [node, offset] = result;

        /**
         * Current behaviour: the utility descends to the deepest text node,
         * same as for an ordinary inline element. It does not special-case non-editable children.
         */
        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('x');
        expect(offset).to.equal(0);
      });
    });
  });

  describe('Firefox-style focusOffset beyond childNodes.length', () => {
    it('should treat an offset past the last child as a caret after that child', () => {
      cy.then(() => {
        const root = document.createElement('div');

        root.contentEditable = 'true';
        root.innerHTML = 'abc';
        root.dataset.caretTest = 'true';
        document.body.appendChild(root);

        cy.stub(window, 'getSelection').returns({
          focusNode: root,
          focusOffset: 99,
        });

        const [node, offset] = getCaretNodeAndOffset();

        expect(node.nodeType).to.equal(Node.TEXT_NODE);
        expect(node.textContent).to.equal('abc');
        expect(offset).to.equal(3);
      });
    });
  });

  describe('empty contenteditable', () => {
    it('should return [element, 0] for an empty contenteditable, not its parent', () => {
      cy.then(() => {
        const { result, root } = placeCaret('', (element) => setCollapsed(element, 0));
        const [node, offset] = result;

        expect(node).to.equal(root);
        expect(offset).to.equal(0);
      });
    });
  });

  describe('native input and textarea', () => {
    it('should not report the caret inside a focused <input> (Selection API does not cover form controls)', () => {
      cy.then(() => {
        const input = document.createElement('input');

        input.type = 'text';
        input.value = 'test';
        input.dataset.caretTest = 'true';
        document.body.appendChild(input);
        input.focus();
        input.setSelectionRange(2, 2);

        const [ node ] = getCaretNodeAndOffset();

        /**
         * window.getSelection() does not expose the caret of a native input,
         * so the utility must not return a text offset inside it.
         * Callers such as isCaretAtStartOfInput use input.selectionEnd instead.
         */
        expect(node).to.not.equal(input);
      });
    });

    it('should not report the caret inside a focused <textarea>', () => {
      cy.then(() => {
        const textarea = document.createElement('textarea');

        textarea.value = 'test\nvalue';
        textarea.dataset.caretTest = 'true';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.setSelectionRange(5, 5);

        const [ node ] = getCaretNodeAndOffset();

        expect(node).to.not.equal(textarea);
      });
    });
  });
});
