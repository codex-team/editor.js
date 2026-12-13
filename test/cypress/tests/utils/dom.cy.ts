import $ from '../../../../src/components/dom';
import {
  extractVisualLinesPrefix,
  getMergeGlueOffset,
  getNodeByLineAwareOffset
} from '../../../../src/components/utils/caret-dom-helpers';

/**
 * Dom line-aware merge glue + classic getNodeByOffset end-of-previous behaviour
 */
describe('Line-aware offsets and visual-line extract helpers', function () {
  it('getMergeGlueOffset should count visible text plus one per visual line break before the last line', function () {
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

  it('getNodeByLineAwareOffset at a line break should prefer the end of the previous visual line', function () {
    const root = document.createElement('div');

    root.innerHTML = 'xyz<br>abc';

    const result = getNodeByLineAwareOffset(root, 3);

    expect(result.node?.textContent).to.equal('xyz');
    expect(result.offset).to.equal(3);
  });

  it('getNodeByLineAwareOffset just after a line break should prefer the start of the next visual line', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br>Next';

    const result = getNodeByLineAwareOffset(root, 4);

    expect(result.node?.textContent).to.equal('Next');
    expect(result.offset).to.equal(0);
  });

  it('getNodeByOffset at an inline-tag boundary should stay at the end of the previous text node', function () {
    const root = document.createElement('div');

    root.innerHTML = '<b>abc</b>def';

    const result = $.getNodeByOffset(root, 3);

    expect(result.node?.textContent).to.equal('abc');
    expect(result.offset).to.equal(3);
  });

  it('getNodeByOffset between adjacent text nodes should stay at the end of the previous node', function () {
    const root = document.createElement('div');
    const first = document.createTextNode('abc');
    const second = document.createTextNode('def');

    root.appendChild(first);
    root.appendChild(second);

    const result = $.getNodeByOffset(root, 3);

    expect(result.node).to.equal(first);
    expect(result.offset).to.equal(3);
  });

  it('extractVisualLinesPrefix should take the first div visual line and leave later lines in the root', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>abc</div><div>def</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>abc</div>');
    expect(root.innerHTML).to.equal('<div>def</div>');
  });

  it('extractVisualLinesPrefix should cut before a following div line after bare text', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<div>def</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('<div>def</div>');
  });

  it('extractVisualLinesPrefix should remove only a leading empty line and leave the following text', function () {
    const root = document.createElement('div');

    root.innerHTML = '<br>abc';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<br>');
    expect(root.innerHTML).to.equal('abc');
  });

  it('extractVisualLinesPrefix should omit the soft-break terminator from the extracted first line', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br>def';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('def');
  });

  it('extractVisualLinesPrefix should not leave an empty inline shell when the next line starts inside a tag', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br><b>de</b>f';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('<b>de</b>f');
  });

  it('extractVisualLinesPrefix should cut before a soft-break terminator inside a shared div line box', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>a<br>b</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>a</div>');
    expect(root.innerHTML).to.equal('<div>b</div>');
  });

  it('extractVisualLinesPrefix should take the first soft-break line inside a div and leave later lines', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>a<br>b</div><div>c</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>a</div>');
    expect(root.innerHTML).to.equal('<div>b</div><div>c</div>');
  });

  it('extractVisualLinesPrefix should drop a soft-break terminator nested inside an inline tag', function () {
    const root = document.createElement('div');

    root.innerHTML = '<b>ab<br>c</b>d';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<b>ab</b>');
    expect(root.innerHTML).to.equal('<b>c</b>d');
  });
});
