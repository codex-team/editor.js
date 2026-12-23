import $ from '../../../../src/components/dom';

/**
 * Classic getNodeByOffset end-of-previous behaviour
 */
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
