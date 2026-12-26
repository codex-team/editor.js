/**
 * Event names should be independent of properties on Object.prototype.
 */
describe('Events API', () => {
  ['constructor', 'toString', '__proto__'].forEach((eventName) => {
    it(`should allow subscribing and unsubscribing to "${eventName}"`, () => {
      cy.createEditor({}).then((editor) => {
        const handler = cy.spy();
        const data = { text: 'example' };

        editor.on(eventName, handler);
        editor.emit(eventName, data);
        expect(handler).to.have.been.calledOnceWithExactly(data);

        editor.off(eventName, handler);
        editor.emit(eventName, data);
        expect(handler).to.have.been.calledOnce;
      });
    });
  });
});
