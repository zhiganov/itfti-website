# Make itfti-website the platform's home

**Status:** done 2026-12-11, apart from removing ItF's pointer files after v0.10.0 ships (impact-to-funding#234). Decided by Artem: the lexicons and platform designs belong to the platform (app + server), not to the ItF skill.

## Why

The record lexicons and the platform's design docs grew up in `impact-to-funding` (the skill). Three repos now keep lexicon copies, and they have drifted: on 2026-12-11 itfti-server's `org.itfti.project.json` differed from the app's and the skill's. The handover work (ItF#217) brought them back in line later that day, but only because one change edited all three by hand; the next one may not.

## What moves

| From `impact-to-funding` | To `itfti-website` |
|---|---|
| `tools/itfti-records/lexicons/` (12 files, incl. draft-only `group`, `supports`, `contribution`, `need`, `decision`, `concern`, `work`) | `app/lexicons/` becomes the source; draft-only lexicons go to `app/lexicons/draft/` |
| 8 docs: `project-pages-design`, `funder-pages-design`, `project-handover-design`, `projects-and-guilds-records`, `itf-records-sketch`, `guilds-itfti-atproto`, `guild-workflow-assessment`, `guild-curation-assessment` | `docs/design/` |
| 2 fictional examples: `examples/guilds-itfti-atproto.md`, `examples/guild-curation.md` | `docs/design/examples/` |
| Issues #177, #102 | transferred (same owner): now #117 and #118 |

`org.itfti.profile` has no copy in the skill; it already lives only in the app and itfti-server, so the drift checks in step 3 cover it there.

**Stays in the skill:** the project draft guide, the draft checker (`draft.mjs`), `toc-mermaid.mjs`, their tests, and `individual-project-contributions` and `platform-handoff` (ItF guidance, not platform design).

## Order

1. ~~**Reconcile the drift** first: diff the server's `org.itfti.project.json` against the app's, and settle which is right.~~ Done 2026-12-11: every lexicon the three repos share is identical, so there was nothing to settle.
2. ~~**Copy into itfti-website** (lexicons, docs, examples), fix relative links inside them, one PR.~~ Done 2026-12-11 in #116: `docs/design/`, `docs/design/examples/`, `app/lexicons/draft/`. Issue numbers that mean impact-to-funding are written `ItF#N`.
3. **Drift checks:** a script in the skill and one in itfti-server that compare their copies with itfti-website's `app/lexicons/` (by commit-pinned URL or a vendored copy plus hash), run in CI. Done 2026-12-11: impact-to-funding#227 and itfti-server#55 (both merged, CI green). Each fetches `main` rather than a pinned commit and also runs daily, so a change here shows up in their CI the next morning.
4. **Leave stubs in `impact-to-funding`:** each moved doc becomes a one-line pointer for a release, so old links and release notes still resolve. Update ItF's docs index. Done 2026-12-11: the 10 files are pointers, and the index links here. Remove the pointers after the next ItF release.
5. **Update inbound links** elsewhere: about 30 files across the skill, the app, the server, itfti-brain and harmonica-brain. Done 2026-12-11: 21 links in 13 files (harmonica-brain had none).
6. ~~**Transfer #177 and #102.**~~ Done 2026-12-11: now #117 and #118; the old links redirect.
7. ~~Note the move in ItF's next release notes.~~ Done 2026-12-11 in the v0.9.1 draft, which became v0.10.0 (impact-to-funding#235).
8. **After v0.10.0 ships (impact-to-funding#234):** delete the 10 pointer files in impact-to-funding. Nothing in the five repos links to them any more, and ItF's docs index already points here.

## Open

- ~~Whether to publish the lexicons on the network under itfti.org.~~ Decided 2026-12-13: yes, in #155, and published the same day to the itfti.org account (7 lexicons).
