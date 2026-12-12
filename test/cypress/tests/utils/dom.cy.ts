import $ from '../../../../src/components/dom';
import {
  extractVisualLinesPrefix,
  getMergeGlueOffset,
  getNodeByLineAwareOffset,
} from '../../../../src/components/utils/caret-dom-helpers';

/**
 * Dom line-aware merge glue + classic getNodeByOffset end-of-previous behaviour
 */
describe('Dom line-aware offsets', function () {
  it('getMergeGlueOffset counts text plus breaks before the last line', function () {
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

  it('getNodeByLineAwareOffset prefers end of previous line at offset 3 in xyz<br>abc', function () {
    const root = document.createElement('div');

    root.innerHTML = 'xyz<br>abc';

    const result = getNodeByLineAwareOffset(root, 3);

    expect(result.node?.textContent).to.equal('xyz');
    expect(result.offset).to.equal(3);
  });

  it('getNodeByLineAwareOffset prefers start of next line at offset 4 in abc<br>Next', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br>Next';

    const result = getNodeByLineAwareOffset(root, 4);

    expect(result.node?.textContent).to.equal('Next');
    expect(result.offset).to.equal(0);
  });

  it('getNodeByOffset keeps end-of-previous at an inline-tag boundary', function () {
    const root = document.createElement('div');

    root.innerHTML = '<b>abc</b>def';

    const result = $.getNodeByOffset(root, 3);

    expect(result.node?.textContent).to.equal('abc');
    expect(result.offset).to.equal(3);
  });

  it('getNodeByOffset keeps end of previous for same-parent adjacent text nodes', function () {
    const root = document.createElement('div');
    const first = document.createTextNode('abc');
    const second = document.createTextNode('def');

    root.appendChild(first);
    root.appendChild(second);

    const result = $.getNodeByOffset(root, 3);

    expect(result.node).to.equal(first);
    expect(result.offset).to.equal(3);
  });

  it('extractVisualLinesPrefix pulls the first div line and leaves the rest', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>abc</div><div>def</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>abc</div>');
    expect(root.innerHTML).to.equal('<div>def</div>');
  });

  it('extractVisualLinesPrefix cuts before a bare following div line', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<div>def</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('<div>def</div>');
  });

  it('extractVisualLinesPrefix removes a leading empty br line only', function () {
    const root = document.createElement('div');

    root.innerHTML = '<br>abc';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<br>');
    expect(root.innerHTML).to.equal('abc');
  });

  it('extractVisualLinesPrefix consumes soft-break terminator without leaving it in the fragment', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br>def';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('def');
  });

  it('extractVisualLinesPrefix strips empty inline shell after cut inside <b>', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br><b>de</b>f';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('<b>de</b>f');
  });

  it('extractVisualLinesPrefix cuts before terminator br inside a shared div', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>a<br>b</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>a</div>');
    expect(root.innerHTML).to.equal('<div>b</div>');
  });

  it('extractVisualLinesPrefix cuts first soft-break line before a following div', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>a<br>b</div><div>c</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>a</div>');
    expect(root.innerHTML).to.equal('<div>b</div><div>c</div>');
  });

  it('extractVisualLinesPrefix drops terminator br nested in an inline tag', function () {
    const root = document.createElement('div');

    root.innerHTML = '<b>ab<br>c</b>d';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<b>ab</b>');
    expect(root.innerHTML).to.equal('<b>c</b>d');
  });
});
