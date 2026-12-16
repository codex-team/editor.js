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
    cy.readFile('dist/editorjs.mjs').then(async (source: string) => {
      const url = URL.createObjectURL(new Blob([ source ], { type: 'text/javascript' }));

      try {
        const module = await import(/* @vite-ignore */ url);

        expect(module.default).to.be.a('function');
        Object.entries(expected).forEach(([key, value]) => expect(module).to.have.property(key, value));
      } finally {
        URL.revokeObjectURL(url);
      }
    });
  });

  it('keeps the UMD constructor and exposes the same mutation names', () => {
    cy.window().then((win) => {
      expect(win.EditorJS).to.be.a('function');
      Object.entries(expected).forEach(([key, value]) => expect(win.EditorJS).to.have.property(key, value));
    });
  });
});
