import $ from '../../../../src/components/dom';
import {
  extractVisualLinesPrefix,
  getMergeGlueOffset,
  getNodeByLineAwareOffset
} from '../../../../src/components/utils/caret-dom-helpers';

/**
 * Dom line-aware merge glue + classic getNodeByOffset end-of-previous behaviour
 */

describe('getMergeGlueOffset', function () {
  it('should count visible text plus one per visual line break before the last line when measuring the merge glue offset', function () {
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

describe('getNodeByOffset', function () {
  it('should stay at the end of the previous text node when the offset sits at an inline-tag boundary', function () {
    const root = document.createElement('div');

    root.innerHTML = '<b>abc</b>def';

    const result = $.getNodeByOffset(root, 3);

    expect(result.node?.textContent).to.equal('abc');
    expect(result.offset).to.equal(3);
  });

  it('should stay at the end of the previous node when the offset sits between adjacent text nodes', function () {
    const root = document.createElement('div');
    const first = document.createTextNode('abc');
    const second = document.createTextNode('def');

    root.appendChild(first);
    root.appendChild(second);

    const result = $.getNodeByOffset(root, 3);

    expect(result.node).to.equal(first);
    expect(result.offset).to.equal(3);
  });
});

describe('extractVisualLinesPrefix', function () {
  it('should take the first div visual line and leave later lines in the root when extracting one visual line', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>abc</div><div>def</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>abc</div>');
    expect(root.innerHTML).to.equal('<div>def</div>');
  });

  it('should cut before a following div line when the first visual line is bare text', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<div>def</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('<div>def</div>');
  });

  it('should remove only a leading empty line and leave the following text when extracting one visual line', function () {
    const root = document.createElement('div');

    root.innerHTML = '<br>abc';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<br>');
    expect(root.innerHTML).to.equal('abc');
  });

  it('should omit the soft-break terminator from the extracted first line when cutting at a soft break', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br>def';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('def');
  });

  it('should not leave an empty inline shell when the next line starts inside a tag', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br><b>de</b>f';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('abc');
    expect(root.innerHTML).to.equal('<b>de</b>f');
  });

  it('should cut before a soft-break terminator when it sits inside a shared div line box', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>a<br>b</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>a</div>');
    expect(root.innerHTML).to.equal('<div>b</div>');
  });

  it('should take the first soft-break line inside a div and leave later lines when extracting one visual line', function () {
    const root = document.createElement('div');

    root.innerHTML = '<div>a<br>b</div><div>c</div>';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<div>a</div>');
    expect(root.innerHTML).to.equal('<div>b</div><div>c</div>');
  });

  it('should drop a soft-break terminator nested inside an inline tag when extracting the first visual line', function () {
    const root = document.createElement('div');

    root.innerHTML = '<b>ab<br>c</b>d';

    const fragment = extractVisualLinesPrefix(root, 1);
    const wrap = document.createElement('div');

    wrap.appendChild(fragment);

    expect(wrap.innerHTML).to.equal('<b>ab</b>');
    expect(root.innerHTML).to.equal('<b>c</b>d');
  });
});
