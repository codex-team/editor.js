import { hasInlinePasteStructure } from '../../../../src/components/utils/paste';

/**
 * Parse HTML into an element
 *
 * @param html - markup of the element to check
 * @returns parsed element
 */
function elementFromHTML(html: string): HTMLElement {
  const parent = document.createElement('div');

  parent.innerHTML = html;

  return parent.firstElementChild as HTMLElement;
}

describe('hasInlinePasteStructure', function () {
  it('should allow inline-only content', function () {
    expect(hasInlinePasteStructure(elementFromHTML('<p><b>Hello</b></p>'))).to.eq(true);
  });

  it('should allow one nested block per level', function () {
    expect(hasInlinePasteStructure(elementFromHTML('<ul><li><p>Text</p></li></ul>'))).to.eq(true);
    expect(hasInlinePasteStructure(elementFromHTML('<table><tr><td>Text</td></tr></table>'))).to.eq(true);
  });

  it('should allow whitespace beside a single nested block', function () {
    expect(hasInlinePasteStructure(elementFromHTML('<div>  <p>Text</p>  </div>'))).to.eq(true);
  });

  it('should reject two blocks on the same level', function () {
    expect(hasInlinePasteStructure(elementFromHTML('<ul><li>One</li><li>Two</li></ul>'))).to.eq(false);
  });

  it('should reject a table row with two cells', function () {
    const table = document.createElement('table');

    table.innerHTML = '<tr><td>A</td><td>B</td></tr>';

    const row = table.querySelector('tr') as HTMLTableRowElement;

    expect(hasInlinePasteStructure(row)).to.eq(false);
  });

  it('should reject text beside a nested block', function () {
    expect(hasInlinePasteStructure(elementFromHTML('<li>One<ul><li>Two</li></ul></li>'))).to.eq(false);
  });
});
