import $ from '../../../../src/components/dom';

/**
 * Dom line-aware merge glue + classic getNodeByOffset end-of-previous behaviour
 */
describe('Dom line-aware offsets', function () {
  it('getMergeGlueOffset counts text plus breaks before the last line', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br><br>';
    expect($.getMergeGlueOffset(root)).to.equal(4);

    root.innerHTML = 'abc<br>';
    expect($.getMergeGlueOffset(root)).to.equal(3);

    root.innerHTML = '<div><br></div><div>abc</div><div><br></div>';
    expect($.getMergeGlueOffset(root)).to.equal(5);

    root.innerHTML = 'xyz';
    expect($.getMergeGlueOffset(root)).to.equal(3);
  });

  it('getNodeByLineAwareOffset prefers end of previous line at offset 3 in xyz<br>abc', function () {
    const root = document.createElement('div');

    root.innerHTML = 'xyz<br>abc';

    const result = $.getNodeByLineAwareOffset(root, 3);

    expect(result.node?.textContent).to.equal('xyz');
    expect(result.offset).to.equal(3);
  });

  it('getNodeByLineAwareOffset prefers start of next line at offset 4 in abc<br>Next', function () {
    const root = document.createElement('div');

    root.innerHTML = 'abc<br>Next';

    const result = $.getNodeByLineAwareOffset(root, 4);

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
});
