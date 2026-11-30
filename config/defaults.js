/**
 * Built-in Saulesaptieka connection defaults (private team extension).
 * Used when nothing is saved in extension storage.
 * To rotate: change EVESELIBA_IMPORT_TOKEN in Saulesaptieka .env, config:clear,
 * then update importToken here, bump manifest version, commit and redistribute.
 */
globalThis.EVeselibaDefaults = {
  saulesaptiekaBaseUrl: 'http://saulesaptieka',
  importToken: '0582a4f06b8d7c08acca3d1d7b765718fac781b41371cd95',
};