/**
 * Tests for getCaretNodeAndOffset utility function
 */
describe('getCaretNodeAndOffset', () => {
  beforeEach(() => {
    cy.visit('test/cypress/fixtures/test.html');
  });

  /**
   * Helper to create a contenteditable and set up the selection
   */
  function setupCaret(html: string, setupSelection: (ce: HTMLElement) => void): void {
    cy.window().then((window) => {
      const ce = window.document.createElement('div');

      ce.contentEditable = 'true';
      ce.innerHTML = html;
      ce.id = 'test-contenteditable';
      window.document.body.appendChild(ce);

      setupSelection(ce);
    });
  }

  /**
   * Call getCaretNodeAndOffset in the browser context
   */
  function callGetCaretNodeAndOffset(): Cypress.Chainable<[Node | null, number]> {
    return cy.window().then((window) => {
      /**
       * Access the function through the window context
       * Since it's a utility function, we need to import it dynamically in the browser
       */
      return window.eval(`
        (function() {
          const { getCaretNodeAndOffset } = require('../../../../src/components/utils/caret');
          return getCaretNodeAndOffset();
        })()
      `);
    });
  }

  it('should return [null, 0] when there is no selection', () => {
    cy.window().then((window) => {
      window.getSelection().removeAllRanges();
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node).to.be.null;
      expect(offset).to.equal(0);
    });
  });

  it('should return [null, 0] when selection has null focusNode', () => {
    cy.window().then((window) => {
      const selection = window.getSelection();

      selection.removeAllRanges();
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node).to.be.null;
      expect(offset).to.equal(0);
    });
  });

  it('should return text node and offset 0 when focus is at start of text', () => {
    setupCaret('hello world', (ce) => {
      const textNode = ce.firstChild;
      const range = document.createRange();

      range.setStart(textNode, 0);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello world');
      expect(offset).to.equal(0);
    });
  });

  it('should return text node and middle offset when focus is in middle of text', () => {
    setupCaret('hello world', (ce) => {
      const textNode = ce.firstChild;
      const range = document.createRange();

      range.setStart(textNode, 5);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello world');
      expect(offset).to.equal(5);
    });
  });

  it('should return text node and length when focus is at end of text', () => {
    setupCaret('hello world', (ce) => {
      const textNode = ce.firstChild;
      const range = document.createRange();

      range.setStart(textNode, 11);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello world');
      expect(offset).to.equal(11);
    });
  });

  it('should return [element, 0] when element focus is at index 0 before <br>', () => {
    setupCaret('<br>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 0);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const ce = window.document.getElementById('test-contenteditable');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(ce);
        expect(offset).to.equal(0);
      });
    });
  });

  it('should return [element, childNodes.length] when element focus is after <br>', () => {
    setupCaret('<br>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 1);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const ce = window.document.getElementById('test-contenteditable');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(ce);
        expect(offset).to.equal(1);
      });
    });
  });

  it('should descend to text node when element focus is at index 0 before text', () => {
    setupCaret('<div>hello</div>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 0);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello');
      expect(offset).to.equal(0);
    });
  });

  it('should descend to text node when element focus is at middle index between elements', () => {
    setupCaret('<div>first</div><div>second</div>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 1);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('second');
      expect(offset).to.equal(0);
    });
  });

  it('should descend to end of last text when element focus is at childNodes.length', () => {
    setupCaret('<div>hello</div>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 1);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello');
      expect(offset).to.equal(5);
    });
  });

  it('should return [element, 1] when caret is after <br> in abc<br>def', () => {
    setupCaret('abc<br>def', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 1);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const ce = window.document.getElementById('test-contenteditable');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(ce);
        expect(offset).to.equal(1);
      });
    });
  });

  it('should return [element, 1] when caret is after first <br> in abc<br><br>def', () => {
    setupCaret('abc<br><br>def', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 1);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const ce = window.document.getElementById('test-contenteditable');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(ce);
        expect(offset).to.equal(1);
      });
    });
  });

  it('should return [element, 1] when caret is after trailing <br> in abc<br>', () => {
    setupCaret('abc<br>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 1);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const ce = window.document.getElementById('test-contenteditable');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(ce);
        expect(offset).to.equal(1);
      });
    });
  });

  it('should return [div, 0] when caret is before <br> in <div><br></div>', () => {
    setupCaret('<div><br></div>', (ce) => {
      const div = ce.querySelector('div');
      const range = document.createRange();

      range.setStart(div, 0);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const div = window.document.querySelector('#test-contenteditable div');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(div);
        expect(offset).to.equal(0);
      });
    });
  });

  it('should return [parent, childNodes.length] when last child is <br> and focusOffset equals childNodes.length', () => {
    setupCaret('text<br>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, ce.childNodes.length);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const ce = window.document.getElementById('test-contenteditable');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(ce);
        expect(offset).to.equal(2);
      });
    });
  });

  it('should descend to start of inline element text when caret is before <b>hello</b>', () => {
    setupCaret('<b>hello</b>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 0);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello');
      expect(offset).to.equal(0);
    });
  });

  it('should return text node when caret is at start of inline element text', () => {
    setupCaret('<b>hello</b>', (ce) => {
      const b = ce.querySelector('b');
      const textNode = b.firstChild;
      const range = document.createRange();

      range.setStart(textNode, 0);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello');
      expect(offset).to.equal(0);
    });
  });

  it('should return text node when caret is at end of inline element text', () => {
    setupCaret('<b>hello</b>', (ce) => {
      const b = ce.querySelector('b');
      const textNode = b.firstChild;
      const range = document.createRange();

      range.setStart(textNode, 5);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello');
      expect(offset).to.equal(5);
    });
  });

  it('should descend to end of inline element text when caret is after <b>hello</b>', () => {
    setupCaret('<b>hello</b>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 1);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello');
      expect(offset).to.equal(5);
    });
  });

  it('should descend to deepest text in nested inline <b><i>hello</i></b>', () => {
    setupCaret('<b><i>hello</i></b>', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 0);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('hello');
      expect(offset).to.equal(0);
    });
  });

  it('should return [element, index] when caret is before empty element <b></b>', () => {
    setupCaret('text<b></b>more', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 1);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const ce = window.document.getElementById('test-contenteditable');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(ce);
        expect(offset).to.equal(1);
      });
    });
  });

  it('should return [element, index] when caret is before contenteditable=false child', () => {
    setupCaret('text<span contenteditable="false">X</span>more', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 1);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const ce = window.document.getElementById('test-contenteditable');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(ce);
        expect(offset).to.equal(1);
      });
    });
  });

  it('should handle Firefox-style focusOffset beyond childNodes.length', () => {
    setupCaret('text', (ce) => {
      const range = document.createRange();

      range.setStart(ce, ce.childNodes.length + 5);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      expect(node.nodeType).to.equal(Node.TEXT_NODE);
      expect(node.textContent).to.equal('text');
      expect(offset).to.equal(4);
    });
  });

  it('should return [contenteditable, 0] when empty contenteditable has no children', () => {
    setupCaret('', (ce) => {
      const range = document.createRange();

      range.setStart(ce, 0);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });

    cy.window().then((window) => {
      const ce = window.document.getElementById('test-contenteditable');

      callGetCaretNodeAndOffset().then(([node, offset]) => {
        expect(node).to.equal(ce);
        expect(offset).to.equal(0);
      });
    });
  });

  it('should return native input element when focus is in <input>', () => {
    cy.window().then((window) => {
      const input = window.document.createElement('input');

      input.type = 'text';
      input.value = 'test';
      input.id = 'test-input';
      window.document.body.appendChild(input);
      input.focus();
      input.setSelectionRange(2, 2);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      cy.window().then((window) => {
        const input = window.document.getElementById('test-input');

        expect(node).to.equal(input);
        expect(offset).to.equal(2);
      });
    });
  });

  it('should return native textarea element when focus is in <textarea>', () => {
    cy.window().then((window) => {
      const textarea = window.document.createElement('textarea');

      textarea.value = 'test\nvalue';
      textarea.id = 'test-textarea';
      window.document.body.appendChild(textarea);
      textarea.focus();
      textarea.setSelectionRange(5, 5);
    });

    callGetCaretNodeAndOffset().then(([node, offset]) => {
      cy.window().then((window) => {
        const textarea = window.document.getElementById('test-textarea');

        expect(node).to.equal(textarea);
        expect(offset).to.equal(5);
      });
    });
  });
});
