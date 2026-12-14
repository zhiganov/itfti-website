# Draft lexicons

Record shapes designed but not yet used by the app or the server: `group`, `supports`, `need`, `decision`, `concern` and `work`. They moved here from `impact-to-funding` on 2026-12-11. The published lexicons are one folder up; a lexicon moves there when the app starts using it, as `contribution` did. `work` is published from here too, because group hosts need it to grant the space type (see `scripts/publish-lexicons.mjs`).

`group` and `supports` describe a guild and the projects it supports. They were brought up to date on 2026-12-14 for a guild in an ordinary account, the first one being the Open Facilitation Library's: `group` carries the guild's own name, summary and links there, and `supports` names a project the way contribution records do (`org.itfti.defs#projectRef`, with the uri of its `org.itfti.project` record), because one account can hold several projects. `tests/draft-lexicons.test.js` keeps them valid against the published definitions they use.
