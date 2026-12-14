import {
  extractFirstVisualLine,
  getMergeGlueOffset,
  getNodeByLineAwareOffset,
  getVisualLines,
  normalizeTrailingEmptyLineAfterSoftBreak,
  type DomVisualLine
} from '../../../../src/components/utils/caret-dom-helpers';
import {
  isCharacterRendered,
  rangeHasRenderedContent
} from '../../../../src/components/dom';

/**
 * Expected shape of one {@link DomVisualLine} in getVisualLines cases
 */
type ExpectedVisualLine = {
  text: string;
  caret: 'root' | 'br' | 'div';
  hasTerminator: boolean;
};

/**
 * Assert getVisualLines(root) matches the expected line summaries
 * @param root - contenteditable fixture
 * @param expected - per-line text, caretTarget kind, terminatorBr presence
 */
function expectVisualLines(root: HTMLElement, expected: ExpectedVisualLine[]): void {
  const lines = getVisualLines(root);

  expect(lines).to.have.length(expected.length);

  expected.forEach((want, index) => {
    const line: DomVisualLine = lines[index];
    const text = line.textNodes.map((entry) => entry.node.textContent ?? '').join('');

    expect(text, `line ${index} text`).to.equal(want.text);

    if (want.caret === 'root') {
      expect(line.caretTarget, `line ${index} caretTarget`).to.equal(root);
    } else if (want.caret === 'br') {
      expect(line.caretTarget, `line ${index} caretTarget`).to.not.equal(null);
      expect((line.caretTarget as HTMLElement).tagName, `line ${index} caretTarget`).to.equal('BR');
    } else {
      expect(line.caretTarget, `line ${index} caretTarget`).to.not.equal(null);
      expect((line.caretTarget as HTMLElement).tagName, `line ${index} caretTarget`).to.equal('DIV');
    }

    if (want.hasTerminator) {
      expect(line.terminatorBr, `line ${index} terminatorBr`).to.not.equal(null);
      expect((line.terminatorBr as HTMLElement).tagName, `line ${index} terminatorBr`).to.equal('BR');
    } else {
      expect(line.terminatorBr, `line ${index} terminatorBr`).to.equal(null);
    }
  });
}

describe('getVisualLines', function () {
  const cases: Array<{ title: string; html: string; expected: ExpectedVisualLine[] }> = [
    {
      title: 'should return one line when the root is plain text',
      html: 'abc',
      expected: [ {
        text: 'abc',
        caret: 'root',
        hasTerminator: false,
      } ],
    },
    {
      title: 'should treat a trailing soft break as a terminator when the root is abc<br>',
      html: 'abc<br>',
      expected: [ {
        text: 'abc',
        caret: 'root',
        hasTerminator: true,
      } ],
    },
    {
      title: 'should return two lines with an empty last line when the root is abc<br><br>',
      html: 'abc<br><br>',
      expected: [
        {
          text: 'abc',
          caret: 'root',
          hasTerminator: true,
        },
        {
          text: '',
          caret: 'br',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should split on a soft break when the root is abc<br>def',
      html: 'abc<br>def',
      expected: [
        {
          text: 'abc',
          caret: 'root',
          hasTerminator: true,
        },
        {
          text: 'def',
          caret: 'br',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should return one empty line when the root is a sole br placeholder',
      html: '<br>',
      expected: [ {
        text: '',
        caret: 'br',
        hasTerminator: false,
      } ],
    },
    {
      title: 'should return one empty line when the root has no children',
      html: '',
      expected: [ {
        text: '',
        caret: 'root',
        hasTerminator: false,
      } ],
    },
    {
      title: 'should return two empty lines when the root is br<br>',
      html: '<br><br>',
      expected: [
        {
          text: '',
          caret: 'br',
          hasTerminator: false,
        },
        {
          text: '',
          caret: 'br',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should keep a leading empty line when the root is br then text',
      html: '<br>abc',
      expected: [
        {
          text: '',
          caret: 'br',
          hasTerminator: false,
        },
        {
          text: 'abc',
          caret: 'br',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should split through inline markup when a soft break sits inside a tag',
      html: '<b>ab<br>c</b>d',
      expected: [
        {
          text: 'ab',
          caret: 'root',
          hasTerminator: true,
        },
        {
          text: 'cd',
          caret: 'br',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should return one line per flat div when the root has sibling div lines',
      html: '<div>abc</div><div>def</div>',
      expected: [
        {
          text: 'abc',
          caret: 'div',
          hasTerminator: false,
        },
        {
          text: 'def',
          caret: 'div',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should keep bare text as its own line when followed by a div',
      html: 'abc<div>def</div>',
      expected: [
        {
          text: 'abc',
          caret: 'root',
          hasTerminator: false,
        },
        {
          text: 'def',
          caret: 'div',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should flatten nested wrapper divs into inner visual lines',
      html: '<div><div>abc</div><div>def</div></div>',
      expected: [
        {
          text: 'abc',
          caret: 'div',
          hasTerminator: false,
        },
        {
          text: 'def',
          caret: 'div',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should keep an empty div line between text divs',
      html: '<div>abc</div><div><br></div><div>def</div>',
      expected: [
        {
          text: 'abc',
          caret: 'div',
          hasTerminator: false,
        },
        {
          text: '',
          caret: 'br',
          hasTerminator: false,
        },
        {
          text: 'def',
          caret: 'div',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should ignore whitespace text nodes between div lines',
      html: '<div>abc</div>\n<div>def</div>',
      expected: [
        {
          text: 'abc',
          caret: 'div',
          hasTerminator: false,
        },
        {
          text: 'def',
          caret: 'div',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should split a soft break inside a div and keep the following div line',
      html: '<div>a<br>b</div><div>c</div>',
      expected: [
        {
          text: 'a',
          caret: 'div',
          hasTerminator: true,
        },
        {
          text: 'b',
          caret: 'br',
          hasTerminator: false,
        },
        {
          text: 'c',
          caret: 'div',
          hasTerminator: false,
        },
      ],
    },
    {
      title: 'should treat a trailing br after a div as an empty visual line',
      html: '<div>abc</div><br>',
      expected: [
        {
          text: 'abc',
          caret: 'div',
          hasTerminator: false,
        },
        {
          text: '',
          caret: 'br',
          hasTerminator: false,
        },
      ],
    },
  ];

  cases.forEach(({ title, html, expected }) => {
    it(title, function () {
      const root = document.createElement('div');

      root.innerHTML = html;
      expectVisualLines(root, expected);
    });
  });
});

describe('getMergeGlueOffset', function () {
  it('should count visible text plus one per visual line break before the last line', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br><br>';
    expect(getMergeGlueOffset(root)).to.equal(4);

    root.innerHTML = 'abc<br>';
    expect(getMergeGlueOffset(root)).to.equal(3);

    root.innerHTML = '<div><br></div><div>abc</div><div><br></div>';
    expect(getMergeGlueOffset(root)).to.equal(5);

    root.innerHTML = 'xyz';
    expect(getMergeGlueOffset(root)).to.equal(3);
  });
});

describe('getNodeByLineAwareOffset', function () {
  it('should prefer the end of the previous visual line when the offset sits at a line break', function () {
    const root = document.createElement('div');

    root.innerHTML = 'xyz<br>abc';

    const result = getNodeByLineAwareOffset(root, 3);

    expect(result.node?.textContent).to.equal('xyz');
    expect(result.offset).to.equal(3);
  });

  it('should prefer the start of the next visual line when the offset sits just after a line break', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br>Next';

    const result = getNodeByLineAwareOffset(root, 4);

    expect(result.node?.textContent).to.equal('Next');
    expect(result.offset).to.equal(0);
  });
});

describe('extractFirstVisualLine', function () {
  it('should take the first div visual line and leave later lines in the root', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>abc</div><div>def</div>';

    const fragment = extractFirstVisualLine(root);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>abc</div>');
    expect(root.innerHTML).to.equal('<div>def</div>');
  });

  it('should cut before a following div line when the first visual line is bare text', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<div>def</div>';

    const fragment = extractFirstVisualLine(root);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('<div>def</div>');
  });

  it('should remove only a leading empty line and leave the following text', function () {
    const root = document.createElement('div');

    root.innerHTML = '<br>abc';

    const fragment = extractFirstVisualLine(root);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<br>');
    expect(root.innerHTML).to.equal('abc');
  });

  it('should omit the soft-break terminator from the extracted first line', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br>def';

    const fragment = extractFirstVisualLine(root);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('def');
  });

  it('should not leave an empty inline shell when the next line starts inside a tag', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br><b>de</b>f';

    const fragment = extractFirstVisualLine(root);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('<b>de</b>f');
  });

  it('should cut before a soft-break terminator when it sits inside a shared div line box', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>a<br>b</div>';

    const fragment = extractFirstVisualLine(root);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>a</div>');
    expect(root.innerHTML).to.equal('<div>b</div>');
  });

  it('should take the first soft-break line inside a div and leave later lines', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>a<br>b</div><div>c</div>';

    const fragment = extractFirstVisualLine(root);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>a</div>');
    expect(root.innerHTML).to.equal('<div>b</div><div>c</div>');
  });

  it('should drop a soft-break terminator nested inside an inline tag', function () {
    const root = document.createElement('div');

    root.innerHTML = '<b>ab<br>c</b>d';

    const fragment = extractFirstVisualLine(root);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<b>ab</b>');
    expect(root.innerHTML).to.equal('<b>c</b>d');
  });
});

describe('normalizeTrailingEmptyLineAfterSoftBreak', function () {
  /**
   * @param html - initial contenteditable HTML
   */
  function normalizeHtml(html: string): string {
    const root = document.createElement('div');

    root.contentEditable = 'true';
    root.innerHTML = html;
    normalizeTrailingEmptyLineAfterSoftBreak(root);

    return root.innerHTML;
  }

  it('should turn spaced soft-break empty lines into br placeholders', function () {
    expect(normalizeHtml(' <br> ')).to.equal('<br><br>');
  });

  it('should strip a leading collapsed space before a soft break', function () {
    expect(normalizeHtml(' <br>abc')).to.equal('<br>abc');
  });

  it('should replace a trailing collapsed space after a soft break with a br', function () {
    expect(normalizeHtml('abc<br> ')).to.equal('abc<br><br>');
  });

  it('should leave plain spaces and text-only soft breaks unchanged', function () {
    expect(normalizeHtml('   ')).to.equal('   ');
    expect(normalizeHtml('abc<br>def')).to.equal('abc<br>def');
    expect(normalizeHtml('<br><br>')).to.equal('<br><br>');
  });
});

describe('isCharacterRendered / rangeHasRenderedContent', function () {
  /**
   * Mounts HTML in a contenteditable attached to the document so layout is available
   * @param html - contenteditable innerHTML
   */
  function mount(html: string): HTMLElement {
    const root = document.createElement('div');

    root.contentEditable = 'true';
    root.style.cssText = 'white-space:normal;font:16px/1.2 sans-serif;width:400px;';
    root.innerHTML = html;
    document.body.appendChild(root);

    return root;
  }

  afterEach(function () {
    document.querySelectorAll('[contenteditable=true]').forEach((el) => {
      el.remove();
    });
  });

  it('should treat a leading collapsed space as not rendered', function () {
    const root = mount(' abc');
    const text = root.firstChild as Text;

    expect(isCharacterRendered(text, 0)).to.equal(false);
    expect(isCharacterRendered(text, 1)).to.equal(true);
  });

  it('should treat a trailing collapsed space as not rendered', function () {
    const root = mount('abc ');
    const text = root.firstChild as Text;

    expect(isCharacterRendered(text, 3)).to.equal(false);
    expect(isCharacterRendered(text, 2)).to.equal(true);
  });

  it('should treat a space between words as rendered', function () {
    const root = mount('ab c');
    const text = root.firstChild as Text;

    expect(isCharacterRendered(text, 2)).to.equal(true);
  });

  it('should treat nbsp as rendered', function () {
    const root = mount('a&nbsp;b');
    const text = root.firstChild as Text;

    expect(isCharacterRendered(text, 1)).to.equal(true);
  });

  it('should report no rendered content for a slice of only collapsed trailing spaces', function () {
    const root = mount('abc ');
    const text = root.firstChild as Text;
    const range = document.createRange();

    range.setStart(text, 3);
    range.setEnd(text, 4);

    expect(rangeHasRenderedContent(range)).to.equal(false);
  });

  it('should report rendered content for a slice that includes letters', function () {
    const root = mount(' abc');
    const text = root.firstChild as Text;
    const range = document.createRange();

    range.setStart(text, 0);
    range.setEnd(text, 4);

    expect(rangeHasRenderedContent(range)).to.equal(true);
  });
});
