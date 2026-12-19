# Design: media mentions on project pages

**Status:** for Artem's approval, 2026-12-19 (reviewed by a builder check; decisions 4 and 5 added the same day). **Repos:** itfti-website (`app/`, lexicons), itfti-server (connector tools), impact-to-funding (draft format and docs).

## Intent

A project page should show recent articles, interviews, podcasts and other coverage about the project. Artem's reason: outside attention is indirect evidence that the work matters to people beyond the project.

**How the page words it.** Coverage shows that someone outside noticed the work. It is attention, not impact. ItFtI's work-and-impact rule (PRODUCT.md, Artem, 2026-12-15) says "impact" is used only for change backed by evidence. So the section and its copy never say or imply that coverage proves impact.

## Decisions (Artem, 2026-12-19)

1. **The holder lists the mentions.** Like links and funding, the account that holds the page adds them, and the page labels them as the project's own list.
2. **Authors later.** A journalist or outlet will later be able to post a mention about a project from their own ATProto account, in the pattern of statements from third parties (#132).
3. **Separate records, like funding entries.** One `org.itfti.mention` record per mention, held in the holder's account and pointing at the project page. The same record type is what an author will later write from their own account, so the format needs no change for the second step.
4. **Unclaimed pages may carry mentions.** Each mention is a link to its source, and the page already says the project hasn't confirmed it.
5. **Visible labels approved:** "In the media", "Add a media mention", "Archived copy" and "More". Any other new copy still needs approval.

## Approaches considered

1. **Separate `org.itfti.mention` records, one per mention (chosen).** This follows `org.itfti.funding`. Author-posted mentions later use the same record from another account. It costs a new lexicon, connector tools and an editor section.
2. **A `mentions` list inside `org.itfti.project`.** Quickest, one optional field. But author-posted mentions would need a second, different record type, and the page would merge two shapes.
3. **Links with a "media" tag.** Nearly free, but links are capped at 8 and have no date or outlet, so "recent" can't be shown or sorted.

## Goals

- A holder can add, edit and remove mentions from the project editor and through the connector.
- A project page shows the newest mentions with title, outlet, date and kind, each linking to the original.
- The record carries everything needed for author-posted mentions later, without a format change.

## Non-goals (this version)

- Finding coverage automatically: no news search, scraping or alerts.
- Author- or outlet-posted mentions (the second step, below).
- A cross-project "in the media" page or index view.
- Fetching the article to fill in its title or check it exists.

## Anti-goals

These would make it a failure even if it worked:
- Copy that presents coverage as impact, or ranks projects by how much coverage they got.
- Ranking or styling mentions by the outlet's prestige.
- Quoting the coverage in ways that put words in an outlet's mouth.
- ItFtI deciding which coverage is relevant. The holder decides, and the page says so.

## The record: `org.itfti.mention`

The lexicon lives in itfti-website `app/lexicons/`, like the others, and is published under itfti.org once the app uses it.

| Field | Type | Notes |
|---|---|---|
| `project` | at-uri, required | The `org.itfti.project` record, matched by URI, as in funding. |
| `url` | uri, required | The article, episode or video. |
| `title` | string, required | Up to 200 graphemes. The title as published. |
| `outlet` | object, required | `name` (required, up to 120 graphemes) and `website` (uri, optional). The website's host, lowercased and without `www.`, is the outlet's key, as for funders. |
| `published` | datetime | When it was published. The editor asks for a date; the time is stored as midnight UTC. |
| `kind` | string, known values | `article`, `interview`, `podcast`, `video`, `broadcast`, `report`, `other`. |
| `language` | string | A BCP 47 language code, for example `sr` or `en`. |
| `archivedUrl` | uri | Optional archived copy (for example the Wayback Machine), because coverage links break. |
| `createdAt`, `updatedAt` | datetime | As in the other records. |

**Where a record counts.** In the holder's account, it is the project's own statement. In another account, it is that account's statement about the project; that is the second step, and pages ignore it until then.

**Left out on purpose (Claude's call):** quotes or excerpts from the coverage. That avoids misquoting and copyright questions, and the link carries the content.

## The project page

The section is called "**In the media**". This label and all other visible text need Artem's approval before building.

- It sits after Funding and before the theory of change. Builder to confirm against DESIGN.md.
- It shows the newest 5 by `published`, newest first, then **More**. Mentions with no date go last.
- Each row: the title as a link to `url`, then outlet · date · kind (and the language, when it differs from the page's), plus an "Archived copy" link when there is one.
- **Who says so**, shown once for the section, as funding does: "Added by the project". On an unclaimed page: "Added by [holder], which made this page. The project hasn't confirmed it."
- When there are no mentions, visitors see nothing. The holder sees an "Add a media mention" prompt in the editor.
- The page reads the holder's own repo, like funding entries on the project page. No index is needed for this version.

## Publishing

- **App:** a "Media mentions" section in the project editor, after Funding: add, edit and remove, with preview, approval and publish, as the editor does for funding entries.
- **Draft format:** `itf.project-draft/0.1-local` gains an optional `mentions` list (up to 20), each becoming its own record after the project is published, exactly like `funding`. ItF's draft checker and `references/project-draft-handoff.md` are updated to match.
- **Connector (itfti-server), per the parity rule:** `mention_list`, `mention_publish` and `mention_unpublish`, modelled on the `funding_*` tools. They're text-only changes, so they can be approved in chat with the publishing grant, or in the browser.
- **Sign-in scope:** add `repo:org.itfti.mention` in the app and the server. Existing sessions are asked to sign in again on their first mention write, as the guild tools do.

## The second step: author-posted mentions (later, not in this build)

- A journalist or outlet writes an `org.itfti.mention` from their own account. The page shows it as "Stated by [account]", separately from the holder's list.
- **To decide then:** whether the holder must choose to show an outside mention (as with readings) to prevent spam; whether an outlet's account can be linked to its website, for example through a handle on the outlet's domain; and whether the server indexes mentions so the page can find them.
- This links to #132 (statements from third parties).

## Calls made after the builder check (Claude's, for Artem to check)

1. **Handover, move and takeover:** mentions behave exactly like funding entries. They come across as drafts to review and publish again, and the old records stay with the old page. Handover, move, takeover and draft import all reuse funding's path.
2. **Sign-in:** `repo:org.itfti.mention` is added to the app's SCOPE and the server's `src/auth/scope.js`. A session without it is asked to sign in again on its first mention write only. `project_publish` asks for the mention scope only when a draft actually contains `mentions`, so existing sessions publishing drafts without mentions keep working.
3. **Release order:** the builder checks whether the PDS accepts writes before the lexicon is published under itfti.org. If it doesn't, the lexicon is published first.
4. **Dates and limits:**
   - No future dates.
   - An undated mention leaves `published` out.
   - Sort by newest first, then by `createdAt`.
   - At most 20 live mentions per project. The editor and the tools refuse the 21st.
5. **URLs:** `url` and `archivedUrl` must be http(s); anything else is refused when writing and not rendered when reading. A duplicate `url` on the same project gets a warning, not a refusal. The outlet's website host is normalised the way funders' are.
6. **Attribution:** reuse funding's attribution helper and its approved pattern ("Added by the project" / "Added by [holder], which made this page"). It speaks for the account that holds the page, whoever operated it.

## Left to the builder

- Exact placement and styling, within DESIGN.md.
- Validation messages, following the funding editor's.
- Tests: the editor flow, the page section's empty, full and More states, unclaimed wording, and the connector tools' refusals (wrong account, stale CID, malformed URL, over the limit).
- A changelog entry, with wording approved by Artem.
