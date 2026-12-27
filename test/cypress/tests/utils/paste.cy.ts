import { canPasteInline, isNativeInputTextTransfer } from '../../../../src/components/utils/paste';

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

describe('canPasteInline', function () {
  it('should allow a text block', function () {
    expect(canPasteInline(elementFromHTML('<p>Hello</p>'))).to.eq(true);
    expect(canPasteInline(elementFromHTML('<p><b>Hello</b></p>'))).to.eq(true);
  });

  it('should allow one nested block per level', function () {
    expect(canPasteInline(elementFromHTML('<ul><li><p>Text</p></li></ul>'))).to.eq(true);
    expect(canPasteInline(elementFromHTML('<table><tr><td>Text</td></tr></table>'))).to.eq(true);
  });

  it('should allow whitespace beside a single nested block', function () {
    expect(canPasteInline(elementFromHTML('<div>  <p>Text</p>  </div>'))).to.eq(true);
  });

  it('should reject content without text', function () {
    expect(canPasteInline(elementFromHTML('<img>'))).to.eq(false);
    expect(canPasteInline(elementFromHTML('<hr>'))).to.eq(false);
  });

  it('should reject text that also contains media', function () {
    expect(canPasteInline(elementFromHTML('<figure><img>Caption</figure>'))).to.eq(false);
  });

  it('should reject two blocks on the same level', function () {
    expect(canPasteInline(elementFromHTML('<ul><li>One</li><li>Two</li></ul>'))).to.eq(false);
  });

  it('should reject a table row with two cells', function () {
    const table = document.createElement('table');

    table.innerHTML = '<tr><td>A</td><td>B</td></tr>';

    const row = table.querySelector('tr') as HTMLTableRowElement;

    expect(canPasteInline(row)).to.eq(false);
  });

  it('should reject text beside a nested block', function () {
    expect(canPasteInline(elementFromHTML('<li>One<ul><li>Two</li></ul></li>'))).to.eq(false);
  });
});

describe('isNativeInputTextTransfer', function () {
  it('should leave text transfer on a native input to the browser', function () {
    const input = document.createElement('textarea');
    const dataTransfer = new DataTransfer();

    dataTransfer.setData('text/plain', 'from clipboard');

    expect(isNativeInputTextTransfer(input, dataTransfer)).to.eq(true);
  });

  it('should keep file transfer on a native input with the Editor', function () {
    const input = document.createElement('textarea');
    const dataTransfer = new DataTransfer();

    dataTransfer.items.add(new File([ 'file' ], 'note.txt'));

    expect(isNativeInputTextTransfer(input, dataTransfer)).to.eq(false);
  });

  it('should keep text transfer on a non-input target with the Editor', function () {
    const target = document.createElement('div');
    const dataTransfer = new DataTransfer();

    dataTransfer.setData('text/plain', 'from clipboard');

    expect(isNativeInputTextTransfer(target, dataTransfer)).to.eq(false);
  });
});
