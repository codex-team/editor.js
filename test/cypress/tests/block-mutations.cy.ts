/**
 * Check the distributed bundles, since source imports bypass the package entry points.
 */
describe('Block mutation exports', () => {
  const expected = {
    BlockAddedMutationType: 'block-added',
    BlockChangedMutationType: 'block-changed',
    BlockMovedMutationType: 'block-moved',
    BlockRemovedMutationType: 'block-removed',
  };

  it('exports the mutation names alongside the default ES constructor', () => {
    cy.window().then((win) => {
      const script = win.document.createElement('script');

      script.type = 'module';
      script.textContent = `import * as bundle from '../../../dist/editorjs.mjs'; window.editorBundle = bundle;`;
      win.document.head.appendChild(script);
    });

    cy.window().its('editorBundle')
      .should((bundle) => {
        expect(bundle.default).to.be.a('function');
        Object.entries(expected).forEach(([key, value]) => expect(bundle).to.have.property(key, value));
      });
  });

  it('keeps the UMD constructor and exposes the same mutation names', () => {
    cy.window().then((win) => {
      expect(win.EditorJS).to.be.a('function');
      Object.entries(expected).forEach(([key, value]) => expect(win.EditorJS).to.have.property(key, value));
    });
  });
});
