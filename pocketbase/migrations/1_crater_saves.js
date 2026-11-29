/// <reference path="../pb_data/types.d.ts" />
// Cloud saves for Crater: one record per user. The apps platform's deploy copies this file into PocketBase's
// pb_migrations (as with Spellfall). Owner-only API rules; the page's pbStore() is the only client.
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId('crater_saves');
      return;
    } catch (_) {}

    const users = app.findCollectionByNameOrId('users');
    const mine = 'user = @request.auth.id';
    const c = new Collection({
      type: 'base',
      name: 'crater_saves',
      listRule: mine,
      viewRule: mine,
      createRule: "@request.auth.id != '' && user = @request.auth.id",
      // The owner may edit their record but not hand it to another user.
      updateRule: mine + ' && (@request.body.user:isset = false || @request.body.user = @request.auth.id)',
      deleteRule: mine,
      fields: [
        { type: 'relation', name: 'user', required: true, collectionId: users.id, maxSelect: 1, cascadeDelete: true },
        // When this state was saved on a device (ms since the epoch); the newest copy wins on load.
        { type: 'number', name: 'savedAt', required: true, onlyInt: true },
        // Save format version (the page's migrate() upgrades older ones).
        { type: 'number', name: 'version', required: true, onlyInt: true },
        { type: 'json', name: 'state', required: true, maxSize: 2097152 },
        { type: 'autodate', name: 'created', onCreate: true },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_crater_saves_user ON crater_saves (user)'],
    });
    app.save(c);
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('crater_saves'));
    } catch (_) {}
  },
);
