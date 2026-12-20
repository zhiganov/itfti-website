---
name: ItFtI
description: One red seal impression on near-white paper. Impact to Funding and Funding to Impact, joined.
colors:
  seal-red: "#890405"
  seal-red-deep: "#5e0203"
  red-wash: "#f0e4e2"
  paper: "#f7f5f2"
typography:
  display:
    fontFamily: "Zilla Slab, Rockwell, Roboto Slab, serif"
    fontSize: "clamp(2.2rem, 1.5rem + 3vw, 4.6rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Zilla Slab, Rockwell, Roboto Slab, serif"
    fontSize: "clamp(1.6rem, 1.3rem + 1.3vw, 2.4rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Zilla Slab, Rockwell, Roboto Slab, serif"
    fontSize: "clamp(1.25rem, 1.1rem + 0.6vw, 1.6rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "clamp(1rem, 0.96rem + 0.2vw, 1.125rem)"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.06em"
  footer-display:
    fontFamily: "Zilla Slab, Rockwell, Roboto Slab, serif"
    fontSize: "clamp(3rem, 6.8vw, 6rem)"
    fontWeight: 700
    lineHeight: 1.02
  footer-display-phone:
    fontFamily: "Zilla Slab, Rockwell, Roboto Slab, serif"
    fontSize: "clamp(2.4rem, 9vw, 4rem)"
    fontWeight: 700
    lineHeight: 1.02
  footer-wordmark:
    fontFamily: "Zilla Slab, Rockwell, Roboto Slab, serif"
    fontSize: "4rem"
    fontWeight: 700
    lineHeight: 1
  footer-note:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
  app-button:
    fontFamily: "Zilla Slab, Rockwell, serif"
    fontSize: "1.0625rem"
    fontWeight: 700
    lineHeight: 1.2
  app-button-small:
    fontFamily: "Zilla Slab, Rockwell, serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.2
  badge:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 2
rounded:
  none: "0px"
spacing:
  page-gutter: "clamp(20px, 5vw, 88px)"
  grid-gap: "36px"
components:
  slab:
    backgroundColor: "{colors.seal-red}"
    textColor: "{colors.paper}"
    typography: "{typography.title}"
    rounded: "{rounded.none}"
    padding: "0.6em 1.05em 0.65em"
  slab-hover:
    backgroundColor: "{colors.seal-red-deep}"
    textColor: "{colors.paper}"
  slab-ghost:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.seal-red}"
    typography: "{typography.title}"
    rounded: "{rounded.none}"
  slab-ghost-hover:
    backgroundColor: "{colors.seal-red}"
    textColor: "{colors.paper}"
  letter-block:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.seal-red}"
    rounded: "{rounded.none}"
    size: "52px"
  letter-block-current:
    backgroundColor: "{colors.seal-red}"
    textColor: "{colors.paper}"
  inline-code:
    backgroundColor: "{colors.red-wash}"
    textColor: "{colors.seal-red}"
    rounded: "{rounded.none}"
  app-button:
    backgroundColor: "{colors.seal-red}"
    textColor: "{colors.paper}"
    typography: "{typography.app-button}"
    rounded: "{rounded.none}"
    padding: "12px 22px"
    height: "44px"
  app-button-hover:
    backgroundColor: "{colors.seal-red-deep}"
    textColor: "{colors.paper}"
  app-button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.seal-red}"
    typography: "{typography.app-button}"
    rounded: "{rounded.none}"
    padding: "12px 22px"
    height: "44px"
  app-button-small:
    typography: "{typography.app-button-small}"
    padding: "8px 16px"
    height: "44px"
  text-button:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.seal-red}"
    typography: "{typography.app-button-small}"
    rounded: "{rounded.none}"
    padding: "8px 0"
    height: "44px"
  badge:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.seal-red}"
    typography: "{typography.badge}"
    rounded: "{rounded.none}"
    padding: "2px 6px"
  funding-preview:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.seal-red}"
    rounded: "{rounded.none}"
    padding: "12px 16px"
---

# Design System: ItFtI

## Overview

**Creative North Star: "The Seal Walked"**

The site is one impression of the ItFtI seal. The seal itself is the only frame: it leads the home page at full size, and nothing else on the page is boxed in red. Its language carries through in thick red rules, framed letter blocks and filled slab buttons.

There is one ink and one paper. The page is red on near-white; the shared footer reverses that same pair into paper on red. Shape is square. Depth is flat. The seal marks the brand in the header and share cards; the home hero shows the product instead.

Status is told by line form, not by colour. A solid rule means it is built and usable today. A dashed rule means a draft not yet adopted, or something planned. In the app, a badge may state one short fact about a record, but never whether it is built, a draft or planned.

**Key Characteristics:**
- One ink, one paper, no second colour.
- The seal is the only frame; no border around the viewport.
- Slab serif headlines, plain sans body.
- Square corners, thick rules, no shadows for depth.
- One fixed 12-column grid on every page.
- One plain header on every page, matching the app's.

## Colors

One red on one paper. Tints are not used except for a code wash.

### Primary
- **Seal Red** (#890405): all text, rules, borders and button fills. The only ink.
- **Deep Seal Red** (#5e0203): hover state for links and filled slabs only.

### Neutral
- **Seal Paper** (#f7f5f2): page ground, and text on red fills.
- **Red Wash** (#f0e4e2): background of inline `code` only.

### Named Rules
**The One Ink Rule.** Seal red and paper are the whole palette. The shared footer reverses them into paper on red. Do not add a second colour, a grey, or a gradient. The one exception is dated and owner-approved: the app's December layer on public reading pages (see The December layer).

**The No Texture Rule.** Do not imitate ink bleed, stamp grain or paper texture. The seal is the real asset; the page does not fake its material.

**The Line Form Rule.** Status is carried by rule style. Solid 8px rule: built and usable today. Dashed 8px rule: draft not yet adopted, or planned. Never use colour for status. A badge never says built, draft or planned: the rule says it.

## Typography

**Display Font:** Zilla Slab 500 and 700 (with Rockwell, Roboto Slab, serif)
**Body Font:** Libre Franklin 400, 500, 600 (with system-ui, sans-serif)
**Label/Mono Font:** system monospace stack, only for code.

**Character:** A sturdy slab like a stamped block, set against a calm grotesque. The slab carries the seal's weight.

### Hierarchy
- **Display** (700, 2.2rem to 4.6rem fluid, 1): the h1 only.
- **Headline** (700, 1.6rem to 2.4rem fluid, 1): h2 section heads.
- **Title** (700, 1.25rem to 1.6rem fluid, 1): h3, lane heads, button text, lead lines. Zilla Slab 500 at 1.3 line height is used for the large pull sentence.
- **Body** (400, 1rem to 1.125rem fluid, 1.55): paragraphs and lists, capped at 68ch.
- **Label** (600, 11px, 0.06em, uppercase): small captions.

### Named Rules
**The Slab Heads Rule.** Headings are Zilla Slab 700, tight at line-height 1, balanced wrap. Body is never slab.

**The No Kicker Rule.** No small caps label above a heading.

## Layout

A fixed 12-column grid with a fluid gap (16px to 36px) is shared by all pages. Only content changes. The home hero places copy in columns 1 to 6 and the conversation exhibit in 7 to 12. Section heads sit in columns 1 to 4 (sticky) with the body in 5 to 12. At 900px and below, everything stacks to one column with a 28px row gap.

Pages are laid out as courses: stacked bands with 48px to 88px vertical padding, divided by a 4px red rule. The page gutter is 20px to 88px (5vw). Content stops at 1600px wide and centres.

Tables and definition lists use 2px red row rules and tabular numerals.

## Elevation & Depth

Flat. No box-shadows at all. Depth comes from thick rules and filled blocks. Hover changes fill, not elevation. Active slabs move 1px down.

### Named Rules
**The Flat Slab Rule.** Surfaces never lift. Weight is shown with rule thickness (2px, 4px, 8px).

## Shapes

Square. Radius is 0 everywhere. Borders are 2px (rows), 3px to 4px (blocks, frames, ghost buttons) and 8px (status rules, two-sided panels). Dashed is used only for draft or planned status, and for disabled controls ("not now").

## Components

### Buttons
- **Slab:** filled seal red, paper text, Zilla Slab 700 at title size, padding 0.6em 1.05em 0.65em, no radius. Hover fills deep red. Active moves down 1px. One primary slab per view.
- **Slab ghost:** paper ground, 4px red border, red text. Hover inverts to a red fill with paper text. Used for the second action.
- Transitions are 0.25s with an ease-out curve (cubic-bezier(0.16, 1, 0.3, 1)).

### Homepage Entry Actions
The seal and headline lead into copy for builders. **Use ItF in your app** is the
filled slab and links to the app picker. **Funders: publish with FtI** is a text
link beside it on desktop and below it on phones. The free and open source note
follows both actions. Funding to Impact gets its own course at the end, with its
publishing and format links and a Who funds what button (app.itfti.org/funding).
It speaks to both sides (tag "For builders and funders. Format draft 0.1."): one big
line, "Find funding that fits, or say what you fund."; a paragraph for each side, led
by a bold "Builders." or "Funders."; the example file under the funder part; Who funds
what, which serves both; and, in fine print, "Planned: funders confirm on ATProto what
they funded." (approved 2026-12-20, after a funder-only version dropped builders, who
use FtI's MCP too).

### Links
Red, 2px underline, 0.2em offset. Hover is deep red. Focus is a 3px red outline with a 4px offset.

### Inline code
Red Wash ground, monospace at 0.9em, small padding, no radius.

### Navigation (Site Header)
The seal at 42px and "ItFtI" in Zilla Slab 700 link home on the left. Four text links sit on the right: For builders (`/itf`), For funders (`/fti`), Changelog and App (app.itfti.org). The links are 600 weight, in red with a 2px underline. The current page gets `aria-current="page"`, a 4px underline and 700 weight, as in the app. A 4px red rule closes the header. The FtI subpages count as For funders.

At 720px and below, the links fold behind one menu button at the header's end, as in the app (#170). It is a flat, square 48px button with a 3px red border and three drawn lines, no visible text, the accessible name "Menu", `aria-expanded` and `aria-controls`. It fills red while open. The links open under it as a full-width column of 44px rows between 2px rules. Escape closes the list and returns focus to the button; choosing a link, clicking outside or moving focus outside the button and links closes it. In forced colours the open button shows as ButtonText with a ButtonFace icon. Without JavaScript the links stay hidden on phones; the footer repeats For builders, For funders and Changelog.

Replaced the letter navigation (I, t, F, t, I) on 2026-12-15 (Artem): its letters linked to different places on the homepage and elsewhere, and readers had to learn the code.

### Install Commands
A tab per agent (Claude Code, Codex CLI, OpenCode) as 4px-bordered slab tabs, the selected one filled. Each panel shows the exact shell command from the ItF installation guide on the Red Wash ground with a filled Copy button, then the command to type in the agent. Without JavaScript all three panels show in sequence. Code scrolls sideways on phones rather than wrapping.

Tabs and copy buttons are at least 44px high. At 720px and below, the three agent choices share one equal-width row; labels may wrap within their own column on narrow screens. Copy buttons sit in a 64px top gutter above the scrollable code on phones, including the shared CopyBlock used for JSON and MCP examples.

### Homepage App Picker
Five native radio choices appear as slab tabs above one panel on desktop and as
a stacked list with the selected panel below its choice on phones. Selection
works with a click, tap or the keyboard and needs no JavaScript. Solid rules
mark Claude Code, Codex and OpenCode, which reuse Install Commands. Dashed rules
mark Claude (Early) and ChatGPT (Coming). Claude has setup steps; ChatGPT has a
status message. Labels and rule styles come from the same list, and the
homepage release label and pinned commands share a version value.

### Status Lane
A heading link over a short line, topped by an 8px rule: solid for ItF, dashed for FtI.

### Homepage: What You Can Publish and Your Data
**What you can publish** (id `together`, renamed from Together on 2026-12-20:
a solo builder gets project pages too) lists profiles, projects, guilds,
groups and mentors under solid rules, and matchmaking under a dashed rule.
Its tagline says each record stays in its owner's account; the items say
whose account holds a project, and that Atmosphere groups, hosted by the
Citizen Infra Builders Club, let several people run a project or guild. **Your data, open to other apps**
pairs an ownership list with a list of what other apps can add. Hypercerts and
Bluesky have solid rules. Tangled and other ATProto apps have a dashed rule.
The lists stack on phones and are followed by the account creation link.

### Exhibits
Show real outputs rather than describing them. An exhibit is an image of something ItF or FtI actually produces, made from fictional data and captioned as fictional. An artefact with its own colours keeps them, so it reads as the product, not the page. A screenshot of the app shares the site's type and colours, so on its own it reads as page text. It goes in a window instead: a 3px seal-red border, a solid seal-red bar with the app's address in paper, and a Red Wash offset shadow. The window is one shared frame in `src/styles/global.css` (`.window`, `.window-bar`), used by this exhibit and the hero; its width stops 10px short of its column so the shadow never enters the gutter. Show it at about half size, so its text is smaller than the page's. This window is the one exception to the seal being the only frame; artefacts with their own colours need no frame. Captions are one short sentence.

The home hero shows a fictional conversation with ItF (`src/components/HeroConversation.astro`), in the same window frame with the bar "Your AI assistant, with ItF". Your messages are filled red, ItF's are outlined, each under a small 600-weight label that keeps the brand's casing ("You", "ItF"). It shows both halves of the value: a theory of change built from what the person already does, with its unproven step named as an honest gap, then funds that fit (the FtI side), then a draft request linking the project page. It opens with a real problem ("a council fund wants a theory of change … I don't have one"), not in ItF's own terms. Funders and dates are fictional. The caption says the conversation, Maple Desk and the funds are fictional. It replaced the large seal on 2026-12-15 (Artem).

It plays like a real chat, following the guidance on moving content (WCAG 2.2.2, and the research on auto-rotating carousels):
- **A small fixed window,** 20rem high (18.75rem on phones), so there's no large empty frame and it grows with text size. Each message arrives at the bottom and older ones scroll up. A 10px paper band under the bar is a hard top edge: messages are clipped there, with no fade, so a red bubble never meets the red bar.
- **It plays once, in under five seconds,** one message every 0.9s, and stops on the final exchange. It never loops, and nothing fades out while it's the newest message.
- **A quiet control under the window:** Pause while playing, Play after a pause. It hides once the conversation ends, because the window then scrolls by hand; Replay was dropped on 2026-12-15 (Artem). Its description is the window's title (`aria-describedby`), so it says what it pauses without more visible text.
- **It starts when the window is half on screen,** so a phone that scrolls to it still sees it play. If the window is already on screen at load, the first message waits 1.2s, so the headline is read first.
- **Once it stops,** finished or paused, the window scrolls by hand. It is then a region named by its bar title (`aria-labelledby`) with `tabindex="0"`, so keyboard users can scroll it, and nothing is lost at 200% text. While it plays it can't be scrolled or focused.
- **With reduced motion,** or without JavaScript, the finished conversation shows at once from the top, there's no control, and the window is the same named, scrollable region.
- **Screen readers** get the whole conversation from a visually hidden list. The animated copy is hidden from them, so scripted messages aren't announced.

The homepage exhibit, `public/examples/project-fictional.webp`, is a browser
capture of the app's Maple Desk test fixture. It gets a short course of its own.
The excerpt shows support from the fictional Lantern Guild, one fictional
Hypercerts review under **What others say**, and the complete theory-of-change
diagram. It ends before the text alternative and uses no live published record.

### Homepage: the problem and Questions
The problem sits in its own course with no heading, one large sentence: "Builders lose time on vague funding pages. Funders read applications that were never a fit." Its old heading, "The maze", was dropped on 2026-12-15 (Artem).

The homepage ends with **Questions**, a short FAQ after the FtI course (#questions). Each question is a `details` element under a 2px seal-red top rule, with a bottom rule after the last. The summary has the same drawn plus and minus marker as the words list on `/how-it-works`, a 44px minimum height, and the answer is indented to the question text, at most 62ch wide. All start closed and work without script. Answers are one to three short sentences and follow the work and impact rule. The six questions and answers were approved by Artem on 2026-12-15; new ones need his approval first.

### How It Fits Together
Its own page, `/how-it-works` (#194, Artem 2026-12-15), linked from **Your data, open to other apps** on the homepage and from the footer. It was first placed on the homepage and moved because it was too heavy there. Its job is to show which parts talk to which, not a sequence of steps; the first version (six cards with arrows) was rejected for that reason.

- **The drawing:** hand-authored inline SVG (`src/components/FitsTogether.astro`), full width under the page intro, 1000 × 620 user units. Three bands, each headed by a small label: **WHERE YOU WORK** (your AI assistant, with the ItF plugin inside it), **ItFtI** (kept in the brand's casing: the connector MCP server, the index, the app, the FtI discovery MCP server), and **THE OPEN NETWORK** (your ATProto account, other ATProto apps, funders).
- **The assistant box** names the assistants plainly (Claude Code, Codex, OpenCode, Claude, ChatGPT), with no status labels (Artem, 2026-12-15).
- **The emphasis:** your ATProto account is the one filled box, red with paper text, listing the records it holds and "Yours. It outlasts ItFtI." Everything else is a 2.5px outline.
- **Arrows** carry their meaning in upright labels: publish/you approve, writes records, changes stream in, serves, edit · read, evidence of your work (other apps to the app), any app can use your records (your account to other apps), search funding, funders’ files with sources, discover projects · check updates (two-way between the app and funders: funders use the app), ItF drafts an application, then you send it, with a link to your page (two labels on the bottom arrow: the assistant never contacts funders). There's no legend.
- **Sizes:** text is sized in user units so that at 901px, the narrowest width that shows the drawing, labels render at 11.3px or more and arrow labels at 11.8px or more. Titles are Zilla Slab 19, other text 14, arrow labels 14.5.
- **Links:** App (app.itfti.org), FtI discovery and Funders (`/fti`), and Your ATProto account (the app's account creation) are links, each named by its box title, with the site's 3px focus outline.
- **Accessibility:** the SVG is a `role="group"` with an `aria-label` stating the claim, so its links stay reachable; drawn text outside the links is hidden from screen readers. The caption repeats the claim in two sentences. A collapsed "The diagram in words", marked by a drawn plus that turns into a minus when open, gives every relation as a sentence.
- **Forced colours:** the drawing uses CanvasText on Canvas; the account box inverts to a CanvasText fill with Canvas text, and arrowheads follow.
- **Glosses:** under the words, at every width, a small definition list in hint size (0.9rem) explains MCP server, Index and ATProto in one line each (Artem, 2026-12-15).
- **Phones:** the drawing needs a wide screen. Below 900px it is hidden, and the same relations show as a numbered list under the caption.
- **The close:** the page ends on a ruled row like the homepage's entry actions: **Use ItF in your app** as a slab (app.itfti.org/#use-ai), then the text links **Funders: publish with FtI** (`/fti`) and **Open the app**.

### Changelog
`/changelog` (redesigned 2026-12-15, Artem) reads from `src/data/changelog.json`, newest first. The intro has the h1 in the rail and, in the main column, one lede line and one line pointing to the plugin's release notes. Entries are grouped by day: each day is a course with a 4px top rule, its date as an h2 at headline size in columns 1 to 4, sticky at 24px on desktop. The day's changes sit in columns 5 to 12 as an ordered list, capped at 40rem, split by 2px rules: an h3 at title size, the summary, and a 0.9rem 600 link line. A link to a GitHub pull request is labelled as one ("Pull request #160"; another repository is named first, "itfti-server pull request #87"); other links keep their own label. Days and entries carry ids (the ISO date; the slugged title) so one change can be linked. There is no area label. Summaries use typographic quotes. At 900px and below everything stacks, the date stops sticking, and link lines are 44px tall. At large text sizes the intro stacks too (a container query at about 40em of body text), so "Changelog" never breaks mid-word.

### Link Previews

Link previews are 1200 × 630 PNGs and use the [approved share-card
mockups](og-drafts/2026-12-14-round-1/contact-sheet.png). The home card sets paper
type and the seal on a red field. Other cards use red on paper, a small seal
and an 8px rule: dashed for Funding to Impact, solid elsewhere. Titles use up
to three lines and summaries up to two. Theory cards set “Where it ends” in
the diagram’s double-rule box. Unclaimed project cards say “(unofficial)” in
the title and “Added by” in the byline. Reconstructed theories keep
“(a reconstruction)” in the title. Bundled fallback fonts draw other scripts
and keep emoji in the card's single ink. The December layer stays on the app pages.

### Shared Footer
The close is a full-width seal-red field, outside the inset page wrapper, with paper text and generous spacing. A seven-column oversized statement sits opposite CIBC's four-column introduction; the same 12-column grid and gutters remain. At 900px and below, these stack in reading order. A lower ruled course carries the ItFtI wordmark and the builder, funder, contribution opportunities and changelog links. Licence notes close the section; there is no personal byline.

Footer display type uses its own local roles above, not a larger global heading scale: 3–6rem on desktop and 2.4–4rem on phones, with 14px secondary notes. The support action is a square paper slab with red text; paper focus outlines remain visible against the field. All ordinary footer links inherit paper, including hover, and selection reverses to red on paper. No new colour, shadow, texture, raster asset or client script is introduced.

### App (app.itfti.org)
The app shares the site's ink, paper, slab heads and square controls. It runs daisyUI 5 on Tailwind 4 with one theme, "itfti" (`app/src/app.css`): every daisyUI colour is the seal red on paper, radius 0, depth 0, no noise. Only the pieces the app uses are built: buttons, badges, collapsing sections, join, modal and loading. There is no Tailwind preflight and no daisyUI reset. `app/src/styles.css` stays the base layer for layout and type: inputs with a 2px border at least 48px high, a 1280px content width, sections divided by 2px or 4px rules, and context panels topped by an 8px rule.

Pages don't pick daisyUI classes. They use the helpers in `app/src/dom.js`: `button(label, { kind, size })` and `buttonLink(href, label, …)` with kind primary, secondary, quiet or danger and size `sm`; `buttonGroup(...)`; `badge(text)`; `collapse(title, …)`; and `notice(text, error)`.

Copy is short (owner-approved 2026-12-13, "fewer words, more buttons"). An action is a button. A fact about a record is a badge. An explainer is folded in a collapsing section. Say "work" for what someone did and "impact" only for change backed by evidence (PRODUCT.md, Brand Commitments: Work and impact).

#### Buttons
- **Every button** is Zilla Slab 700 at 1.0625rem, line height 1.2, with a 3px border, 12px 22px padding and at least 44px high. Small (`sm`) is 1rem with 8px 16px padding, still at least 44px. Focus is a 3px ink outline at a 4px offset. Colour changes take 0.25s on the site's ease-out curve.
- **Primary** is the ink slab: paper text, deep red on hover. **Secondary** is paper with the 3px ink border; hover fills it with ink. **Danger** draws the same as secondary, since every theme colour is the ink; it marks the confirming step of a removal.
- **Quiet** is a text button: no border, no fill and no side padding, so it lines up with the column. It is underlined 2px at 0.22em and turns deep red on hover.
- **Disabled** stays in full ink on paper with a 3px dashed border; a quiet button gets a dashed underline. Never faded.
- **The byline's Edit** is a quiet button set in the byline's own type at 600 weight. It stays inline; its 12px block padding gives a 44px target without making the line taller.
- **A button group** wraps, with gaps of 8px by 12px. When it holds a quiet button the column gap is 24px.

#### Badges
**The Badge Rule.** A badge states one short fact about a record or a field: who stated it ("Stated by the project", "Linked by Name (@handle)"), its state ("New", "Hidden", "Moved", "Offered", "Published") or a form fact ("Required", "Optional"). A badge is never a link or a button. Whether something is built, a draft or planned is still told by line form, never by a badge.
- A 1px ink rule, no fill, no colour, no icon. Libre Franklin 600 at 0.8125rem, line height 2, padding about 2px 6px, square.
- It is inline and wraps like words; each line keeps its own tight rule, never a wide box.
- It sits at least 12px from a control.

#### Notices
A notice is text between two 2px rules, with 16px above and below the words. An error notice is an alert in 600 weight between 4px rules, so it reads as an error without a colour (The One Ink Rule). Loading says "Loading…".

A failed draft import shows in the import form, right after **Import draft**, not at the page top, and takes focus. It starts with a bold "Couldn’t import." and then the reason. When the rest of the draft can still come in, such as a reconstruction on a page the account runs, a small secondary button follows the notice ("Import without the theory"). Progress and success still show as before.

#### Collapsing sections
One style everywhere: the daisyUI collapse with a chevron, built on `details` and `summary`, so it works without script. The title is as wide as its label, with no side padding; the chevron sits right after the label. The label is underlined 2px like a link. The hit area is at least 44px high. The content has no side padding. A section that already holds a value opens by itself.

#### Load failures
A part of a page that can't be read says so in a few words, such as "Couldn't load." or "Couldn't load funding.", followed by a small secondary "Try again" button.

#### Diagrams, disabled controls and states
- **Theory-of-change diagrams** follow The One Ink Rule. Every node is paper with an ink rule; node kinds differ by rule weight, style and shape, not fill: activities and outputs 1px, outcomes 2px, conditions dashed, and impacts 3px with double side bars, the end point. Boxes show a short label; the full label opens on tap, click or Enter. Line style carries support (thick supported, plain partly supported, dotted the rest), so words sit only on assessed links and conditions. Edge labels sit on paper with a little room around the words. The shared generator's light fills are mapped to ink in the app (`inkDiagram` in `app/src/theory-diagram.js`).
- **Disabled controls** stay in full ink, never a faded tint. A dashed rule says "not now" (The Line Form Rule): a 3px dashed border on buttons, a dashed underline on quiet buttons. Placeholders are ink in italic.
- **A report's state** (Withdrawn, Corrected) is a bold word on its own line, above the report's title.
- **List items** wrap like paragraphs (`text-wrap: pretty`), so a single word isn't left on a last line. Theory claims keep a 62ch measure.

#### Theory section
A theory of change reads like a short report. On an unclaimed page it is headed "Theory of change, reconstructed by [holder]". The app calls a theory of change written by someone other than the project "reconstructed by [name]" in headings and bylines, and "a reconstruction" where a short noun is needed (Artem, 2026-12-12). In order:
1. The title (h3), then on a reconstruction a bold line: "Reconstructed by [holder]. Not confirmed by [Project]."
2. A hint line: "Published [date] · [period]".
3. "Main uncertainty:" in bold, then the count by support in words ("14 links, none checked against evidence yet."), with the hint "The author's judgement, not measurements." when any link is labelled.
4. The diagram: a key of only the kinds and lines it uses, "It runs from what the project does to the change it hopes for. Tap a box to read it in full.", then "Where it ends:" naming the impact with a quiet "Show the end" button when the diagram scrolls. It opens at the start.
5. "All links as text (N)", a collapsing section: one short line per link in the diagram's words; each unfolds to its full wording, how, assumptions and evidence. It is the diagram's text alternative and opens by itself if the diagram can't be drawn.
6. "How it was made", a collapsing section, on a project's or guild's own theory that has a `method`: the method text. Nothing is published that the page and the preview don't show. A reconstruction keeps "How it was reconstructed".
7. On a reconstruction, "How it was reconstructed", a collapsing section: who, the record's method, the sources it cites. Asking for an unclaimed page is in the page's notice, not here (see Unclaimed page attribution).

Visible support words are supported, partly supported, not enough evidence, evidence conflicts and not checked yet. Prose here keeps a 60ch measure.

##### Flywheel
A theory of change record whose `focus` is `flywheel` says how the project's effort compounds: steps whose links loop back (ttW#210, #211). No `focus`, or any other value, is an impact theory and reads exactly as above.
- **On the project page** the current theory of change comes first, then its "Earlier versions", then the current flywheel, then "Earlier versions of the flywheel". Each has its own support count, diagram and "All links as text". The same view rules apply to each kind. A version page (`/toc/[key]`) takes its theory's heading.
- **Heading:** "Flywheel: how each turn reinforces the next"; a reconstruction adds ", reconstructed by [name]", as for a theory of change.
- **Guide:** no "It runs from what the project does to the change it hopes for."; in place of "Where it ends", the line "Each step makes the next one stronger, and the last feeds back into the first, so every turn amplifies the effort." There is no "Show the end". The key has an impact row ("Impact", not "where it ends") only when the flywheel has an impact step.
- **The loop:** when the steps (every node but conditions) and their links form one simple cycle of three or more, it is drawn as inline SVG, not Mermaid (`loopDiagram` in `app/src/theory-diagram.js`, geometry in `app/src/flywheel.js`). The steps sit evenly round a circle, the first at the top, turning clockwise; each turn is an arc of the circle with an arrowhead. Boxes and lines follow the diagram rules above: paper boxes with an ink rule by kind, thick supported, plain partly supported, dotted the rest. A turn's words sit just inside the circle beside their arc, on paper. Each condition is a dashed box outside the circle, beyond the step it leans on and within the circle's width, with a line to that step. Boxes work as in the general diagram: focusable buttons named by kind and full label, a tooltip, and the full label below on tap, click, Enter or Space. Between 560px and 720px the boxes are narrower and the type 13px rather than 14px. The drawing is never scaled down. No two boxes overlap: a condition that meets another box moves up or down, away from the middle, until it is clear. A flywheel with more than three conditions beside one step gets the general diagram, and two links from one condition to the same step are drawn as one line.
- **The tall loop:** when the diagram's space is under 560px wide (phones), the same loop is drawn tall instead, so nothing scrolls sideways: the steps stacked in one column as wide as the space less a 30px lane on the left, a straight arrow down from each step to the next with its words to its left, and the way back from the last step up the lane to the first, styled by that link's support, its words turned along it. Each condition is a dashed box under the step it leans on, in the right half, with a line up into the step. Words on links never share room: a turn's stay left of its arrow, clear of the lane; a condition's stay right of the arrow, no wider than its box, on its line, or just above its box for a second or third condition under one step, whose line goes round the boxes above it. Words too long for their room take more lines and the gap grows. The width is taken in steps of 8px so a small change doesn't redraw it. The same boxes, interactions, forced colours and description apply. In forced colours the loop is drawn in system colours. The region is named "Flywheel diagram".
- **Any other shape** (a branch, a chain that doesn't close, two loops, a condition that leans on nothing) falls back to the general Mermaid diagram, which draws links that loop back, with the same heading, guide line and region name.
- **Labels in the loop** (both drawings) are wrapped by estimated width, not by count: a CJK character counts as two letters and a capital as about one and a half, and a word too long for a line (text without spaces, a URL) is broken. A line that still measures wider than its box is drawn narrower to fit. A redraw keeps the selected box selected and the focused box focused.
- **In the editor** the theory tab lists flywheels under "Flywheel versions", after "Theory of change versions", only when there are any. A draft with `focus: "flywheel"` publishes a flywheel; its preview carries a "Flywheel" badge beside "Preview". Editor words follow the kind of the draft or record: a flywheel is reviewed under "Preview your flywheel" and published with "Publish flywheel", waits as "Waiting: your flywheel" with its own "Flywheel" row in "What your draft brought", and is listed as "Flywheel: [title]" in "Left in your account"; a failed write reads "Flywheel to publish: [title]" with "Retry flywheel only" and "Discard the pending flywheel".

#### Record dates
Dates are en-GB long dates in UTC, such as "4 December 2026". Each is a `time` element carrying the ISO datetime.

#### Provenance byline
A hint line (0.875rem) under a project's h1: "Published by [account link]. Updated [date]." The holder also sees a quiet "Edit" button at its end. On an unclaimed page the disclosure replaces it. That aside says who made the page and that the project hasn't claimed it, and closes with a 2px rule. The date stays on one line. Under the byline the project's summary comes first, then its status in hint size, then the "Supported by" line when there is one.

#### Supported by
A hint line 4px under a project's status (under the summary when it has no status) on its public page (#162): the guilds whose ongoing `org.itfti.supports` record names the page, from the index (`api.supportsFor`, `/api/supports`). Each record is checked again in the app; suppressed accounts and ended supports never show.
- "Supported by Lantern Guild and Open Facilitation Library." One guild: "Supported by A."; three: "Supported by A, B and C."; more than three: "Supported by A, B and 2 other guilds." Each name links to its guild page (`guildPath`: the handle form only when the app verified the handle; the index's handles are never trusted for addresses). A guild without a name is named "@handle", or "Unnamed account".
- Then, in the same line: "The project hasn’t confirmed this." It is left out only when every guild named is the account holding a claimed page.
- It is read alongside the rest of the page and drawn when the index answers, without moving focus. If the index can't be reached, answers badly or lists nothing ongoing, there is no line and no error.
- Not on theory-version pages (`/toc/[key]`), the moved-page view, the editor's preview, guild pages or link previews.

#### Organisation line
When the account holding a page runs the project, or on its profile page, and the account has a Hypercerts organisation profile with a legal name, one group follows the byline (on a profile page, the bio in the name column). Both lines are hint size:
- "Organisation: [legal name] · [type] · [place] · founded [year]". Parts the profile leaves out are left out. The legal name is cut at about 120 characters, at a word. Up to three types show: the lexicon's own examples in plain words ("social enterprise", "NGO"), anything else as its author wrote it. The place is the location's name, or the country for a country code.
- "From Certified. Not checked by ItFtI." "Certified" links to the organisation's page on certified.app (`https://certified.app/[did]`).

The founding year is a `time` element, kept on one line with "founded".

The group has no gap to the byline, and the usual 24px before the summary. The page waits up to about a second for it, so it's usually in the first paint; a slower answer fills in later. With no profile, no legal name, or an unlisted profile, there is no line. Unclaimed pages and funder pages never show one.

#### Organisation section in the profile editor
"Organisation", the last section of Edit your profile (#136). It's once per account, because an organisation profile belongs to the account. It sits after a 4px rule, apart from the profile's own review, and is published on its own:
- **The heading** is "Organisation" with an "Optional" badge, then one hint: "Funders use this to check eligibility."
- **Fields:** "Legal name" with a "Required" badge (hidden from screen readers; the field is `aria-required`), "Type of organisation" (a select with sentence-case labels; "Not given" when empty), "Founded" (a year, 1000 to this year, no placeholder), and "Where it's based" (a country select).
- **Preview and approval,** as in Per-record publishing:
  - an h3 "This is how it will read on your pages", then the Organisation line in a dashed rule
  - when the account has no Certified public profile, a hint under the dashed rule, outside it: "Also creates your public name on Certified: [name]."
  - "I approve this organisation profile for anyone to read." before "Save organisation profile". Its error sits right under the box.
- **Errors show once, under their field.** The status notice carries only saves and failures.
- **Without the permission,** the notice asks to sign in again. "Sign in again" is the only live control. The values typed come back on return, with focus on the section. Unsaved profile edits are confirmed before leaving.
- **When a profile exists,** a quiet "Remove organisation profile" button asks in place, below a 2px rule, with a danger "Remove organisation profile" button and a secondary "Keep it".
- **Disabled controls stay in full ink with a dashed border,** the checkbox included, as Disabled controls says.

#### About this record
The colophon closes every project page, after the same 4px rule as the other sections; its text keeps an 850px measure. A claimed page says "Published by [publisher]. Not certified by ItFtI." An unclaimed page says "Published by Name (@handle), the account that made this page, not by the project. Claims and linked reports belong to their authors; ItFtI does not certify them." A claimed page gives the update date once, in its byline; an unclaimed page has no byline, so the colophon gives it. Then quiet "Source record", "Permanent link" and "Refresh" buttons, with the hint "Keeps working if the handle changes." under them, and the record URI at 0.8125rem folded under "Record address". On a profile page the line "Updated [date] · Not certified by ItFtI" is followed by "About this record" as a collapsing section, which also has "Permanent link" and its hint; the project list is placed before it, so provenance still closes the page.

#### Page addresses
Project and profile pages are addressed by handle: `/project/[handle]/[key]` and `/profile/[handle]`. The DID form still opens the page; once the handle is known, the address bar shows the handle form instead. "Permanent link" is the DID form, which survives a handle change, and opening it keeps the DID in the address. Records always store DIDs. A handle that no longer resolves gets "Couldn't load." and "No account has the handle @[handle] now. Handles can change, so this link may be out of date. Ask whoever shared it for a new one."

#### Unclaimed page attribution
- The account that made an unclaimed page is named "Name (@handle)", the handle linking to its ItFtI profile, in the notice, the theory byline ("Reconstructed by Name (@handle). Not confirmed by [Project].") and About this record. A display name alone can be set to anything, such as the project's own name.
- The notice says "Name (@handle) made this page. [Project] hasn't claimed it.", adding "and didn't write the theory of change below" when there is one. Then "Run [Project]? Ask for this page to be handed to you." with a small secondary "Email us" button: an email to ItFtI that names the page.
- Project links and reports on an unclaimed page carry a "Linked by Name (@handle)" badge under their heading. The support link isn't shown at all: nobody should give through a route the project didn't set. The editor says so under the field when "I don't run this project" is ticked: "Pages for projects you don't run don't show a support link."
- "Reconstructed by others" opens with a "Not confirmed by [Project]" badge, and each byline names the project.
- Link previews carry provenance in the title, since many cards show only the title: "[Project] (page by @handle) · ItFtI" and "[Theory] (a reconstruction) · ItFtI". A description starts "Page made by Name (@handle), not by [project]." An account is never named by its DID.

#### Viewer-aware prompts
Public pages show visitors the record and nothing about what's missing. The account that holds a page gets next steps on it, keyed to the device's signed-in hint (`itfti.signedInDid`). The hint isn't a sign-in: owner text is only links and prompts, nothing private, and every change goes through the editor's real sign-in. Without the hint, pages show the visitor view.
- **Edit** is a quiet "Edit" button at the end of the project byline (named "Edit this project" for screen readers) and under an unclaimed page's notice ("Edit this page"). A profile has a small secondary "Edit profile" button under its name and handle.
- **Owner panels** use one form, the context panel: 8px top rule, the page's measure (68ch, or 850px on profiles), `aria-label="For you only"`, opening with a bold "Only you see this." and ending with the hint "You: @handle", so a stale hint on a shared computer explains itself. The theory prompt, the contributor prompt and the lists below all use it.
- **What's missing** is one panel, not a prompt in each empty slot: "Only you see this." and a group of small secondary buttons ("Add funding", "Link a report", "Add a support link", "Add a project"). On a project page it sits after the project's details, where Funding would sit, before Contributors; on a profile, before Projects. The buttons open the editor on the right tab and field (`#funding`, `#reports`, `#support`), and the profile's on its reports or support field.
- **A missing profile**, seen by its own account, says "Only you see this. Not published yet." with one primary button, "Create your profile".
- **Load failures** in a page's parts follow Load failures above.

#### Managing pages with Claude or ChatGPT
- **On the home page**, between the intro and "Looking for someone's profile?", a section under a 4px rule (owner-approved 2026-12-14, #172): the h2 "Manage your pages with Claude or ChatGPT", a "New: not fully tested" badge under it, a lede, then the Install Commands slab tabs "Claude", "ChatGPT" and "Terminal agents" (the project editor's tab styles: filled when selected, at least 44px, arrow keys, Home and End; two to a row at 560px and below). Its content is at most 860px wide.
- **Claude** follows the plugin route (approved 2026-12-14): add the marketplace `zhiganov/impact-to-funding` (inline code with a small "Copy" button), turn on the ItF profile plugin, then Connect next to ItFtI and sign in. A hint gives the custom connector address as the fallback for accounts that can't add plugins. **ChatGPT** is numbered steps. The address `https://mcp.itfti.org/mcp` is inline code with a small secondary "Copy address" button beside it, which reads "Copied." for two seconds (also said in a polite status). If copying fails, nothing changes and the address stays selectable. ChatGPT ends with a hint on which plans can change pages. **Terminal agents** is one sentence and a small secondary "Install ItF" button to itfti.org/itf#install, opening in a new tab.
- A hint under a 2px rule closes the section: "Nothing is published until you approve it."
- **Getting there:** the profile editor's side panel and Your projects (beside "New project") have a secondary "Manage with Claude or ChatGPT" button to `/#use-ai`. The heading holds that id and takes focus on arrival, with the outline only after keyboard use. "Draft with your agent" and "Get ItF" stay as they are.

#### Project editor tabs
- The editor has no side panel. Under the title: "Back to your projects" and "Open public project" as a link row. At the end, after a 2px rule: "Public once published." and "Signed in as @handle".
- One slab tab per record type: Details, Theory of change, Funding, and Handover and removal (only once the project exists). They use the Install Commands tabs: 4px-bordered, the selected one filled, at least 44px high, arrow keys, Home and End. At 560px and below they sit two to a row with shared borders, and an odd last tab takes the whole row; words never break mid-word.
- Each tab publishes only its own record, with its own review and approval, so each view has one primary slab. A preview opens with a "Preview" badge. When other tabs hold drafts, the details preview adds "Details only. Other drafts publish from their tabs." and the result is "Published." followed by a badge for each waiting part, such as "Waiting: your theory of change" and "Waiting: 2 funding entries".
- A result is said where the action happened: import and its discards inside "What your draft brought", a discard in a tab at the top of that tab, and focus moves there.
- A tab with work waiting says so in its name, in body type after a middle dot: "Theory of change · 1 draft", "Funding · 2 drafts", "Details · from your draft". On phones the mark sits on its own line.
- Switching tabs never redraws: forms keep what was typed.
- On a new project, Theory of change says "Publish the details first." and keeps its waiting draft.
- The Theory of change tab lists every version that belongs to the page, including ones the page doesn't show (a reconstruction while the page says the account runs the project), marked with a "Hidden" badge whose title says "Not shown on the page while it says your account runs the project." Removal and handover cover them too. A details preview that would hide versions says so first: "This hides 1 theory version."

#### Drafts in the editor
- The import sits above the tabs as a collapsing section, "Import a draft from ItF", open on a new project and closed on an existing one. It says "Each part goes to its own tab. You review each before publishing.", offers a quiet "Get ItF" button and a primary "Import draft".
- After an import, "What your draft brought" (h3, inside a 2px dashed rule) lists each part: its name in bold, a state badge ("Updated" or "Waiting"), then quiet buttons: "Review" (named for its part) and, for details, "Discard". Each Review button opens its tab and moves focus there. Buttons, not hash links, so the page keeps the draft.
- A waiting theory of change shows first in its tab, inside a 2px dashed rule: "Waiting: [title], from your draft", with "Review and publish" and "Discard". If it no longer fits the page (a reconstruction on a page the account runs), the reason shows under it, and its review is refused; the details still publish.
- Waiting funding drafts are listed under "Waiting from your draft (N)", with an "On this device" badge, above the published entries and any open form. Each row is drawn as the project page would show it, without links, inside a 2px dashed rule, says "Awarded" when it is, and says "Evidence: [site]" or "No evidence link yet." After one is published, one notice: "Funding entry published. Next waiting: [funder] · Review", with focus on Review.
- Imported details, a waiting theory and a new project's funding are kept on this device until each is published or discarded, like funding drafts. They count as unsaved work for the leave warning and survive signing in again. While signing in again, for funding or for the project, the drafts and published entries stay in view with every control disabled except Sign in again.

#### Handing a page over
- **The holder's section** is the Handover and removal tab, before Remove this project. Your projects links to it with `#handover`, which opens that tab. Idle, it shows the account lookup, with the three steps folded under "How a handover works". Once offered, it says "They'll see it when they sign in. We don't email them: send this link." and gives the start link in a read-only field with a "Copy link" button. A quiet "Withdraw offer" button follows.
- **A step that can't be undone** opens below a 2px rule, starts with "You can't undo this." in bold, and receives focus before its button can be pressed. Cancel paths return focus to the control that reopens the step. Errors from these steps show inside the section, not at the top of the page.
- **Offer and start-from panels** (the public prompt to the offered account, the new owner's "Starting from" panel, and the new owner's status note) are context panels: an 8px top rule, 68ch measure, no bottom rule. Choices inside them are radio rows with a bold label and a hint line under it.
- **Starting from an offered page** keeps the old page's "I don't run this project" setting, with a hint: unticked if your account runs the project, ticked if you don't run it either. Ticked, the theory can only come across as the new holder's reconstruction or be left out.
- **A theory of change and a flywheel are chosen separately.** The "Starting from" panel has one choice group for each the offered page has, headed "Theory of change: [title]" and "Flywheel: [title]", newest version of each. Each offers the same three choices in its own words (publish as the project's own, or as your reconstruction on a page you don't run; keep as the holder's reconstruction, where it was one; leave out) and its own "Read it" link. Each adopted one waits in the Theory of change tab with its own review and approval; the tab mark counts them ("2 drafts").
- **Your projects** lists "Waiting for you" (pages you offered that the other account has started from, each with a "Mark [page] moved" button to the editor's handover step) and "Offered to you" (pages offered to your account, each with "Start your page from [page]"), above Published projects. Published projects carry an "Offered" or "Ready to move" badge where it applies. Both come from the public index, so the editor checks each step again.
- **A moved page** says "This page moved", then a primary "Go to [page]" button and the hint "Now held by [holder]". In the holder's editor, records the move left behind are listed under "Left in your account" ("Hidden everywhere. You can remove them."), each with a quiet Remove button. Your projects lists moved pages under their own "Moved" heading, each with a "Moved" badge.
- **The offered account** sees a panel on the public page: "[Holder] offered you this page." in bold, a "Start your page from it" button, and "Don't want it? Tell [holder]."
- **About this record** on a page started from another names it in the second paragraph: "Moved here from [page] ([holder])." It appears only once the holder has marked the old page moved.

#### Funding list
A Funding section with up to two h3 sub-heads: Awarded, then Other applications. Each entry is one list item:
- The funder name in bold. An awarded entry links to the funder page (`/funder/<host>`); other outcomes link to the funder's website, because a funder page lists awarded entries only.
- A hint-size details line, each part after a middle dot: programme · year · kind · amount. Amounts are whole currency units.
- An entry not awarded says its outcome in words on its own hint line: Waiting for a decision, Not funded or Withdrawn.
- An Evidence link on its own line. A screen-reader-only span adds the entry's name, such as "for Riverside Trust, 2025". A cited record is described under it (see Cited records).

On a claimed page a "Stated by the project" badge sits under the heading. Outcome is told by grouping and words, never colour.

#### Cited records
Funding evidence and report links can cite a public ATProto record (#130). The link keeps its own text ("Evidence", the report title) and its own style. Once the page has loaded, the record is described under it:
- **One hint-size line, weight 400**, on its own line: "Bluesky post by @handle", "Pull request on Tangled by @handle: [title]", "Post on [publication]: [title]" or "Event: [name]". Then " · " and the date, as in Record dates, kept on one line. An event adds " · [place, or Online]". A no-break space goes before each dot, so a line never starts with one.
- **An open dataset** (a Matadisco record, #138) reads "Dataset: [title] · [publisher] · [licence]", then the date. The title, publisher and licence come from the record's CKAN block where it has one. The link goes to the dataset's own page. A dataset shows what was measured, never what the project caused.
- **In a theory link's evidence,** when any item is a cited record, the items are listed one per line under "Evidence:", so no separator starts a line.
- **A Bluesky post's first line** follows as a quotation (`q`): the 2px ink rule on its left, 14px in, hint size, cut at a word boundary. Nothing else frames it.
- **The account** is its @handle, then its display name, then "Unnamed account". A DID is never shown in its place.
- **A record that can't be read** keeps its link and says on the same hint line: "This record couldn't be loaded. It may have been deleted."
- The line says what the record is, never what it proves.

In the funding editor, the evidence field takes a web link, a Bluesky post or Smoke Signal event link, or an at:// address. Its hint says so in one sentence. When the field is left it is checked, and the same line, or "We couldn't find that record. Check the link and try again.", shows under it. The editor's preview leaves out a link the check refused.

#### What others say
A section right after Funding, "What others say" (#140). It holds Hypercerts records that point at the page, read from Hypercerts' public API:
- **A badge under the heading:** "Not checked by ItFtI".
- **Each item is one body-size line that says what the record is and who signed it:**
  - "Review published by [publisher] · [date]", plus " · evaluators named: …" only when they aren't just the publisher. The summary follows as a quotation, as in Cited records, within the 68ch measure.
  - "[Kind] added by [name] · [date]: [title]". The kind is the record's own (Evidence, Report, Update, Testimonial, Audit, Methodology), never more. The title links to the attachment's web link when it has one.
  - "[name] acknowledged this page · [date]".
- **Under each item, tight against it:** a hint "Published by [name] via Hypercerts". "Hypercerts" links to the original record and carries a screen-reader-only label naming the item.
- **Dates and names** follow Record dates and Cited records: a no-break space before each dot, never a DID. Handles stay whole unless longer than the line: hyphens in them don't break.
- **The newest five show,** then a small secondary "Show all N" button. It appends the rest and moves focus to the first new item.
- **The page holder's own records,** hidden accounts, comments and declined acknowledgements are left out.
- **With nothing to show, or when the API can't be read,** there is no section at all.


#### Before it goes public
A section after Contributors on a project page held by an Atmosphere group (#117): the contributions and needs members keep in the group's `org.itfti.work` space, which only members can read. The page holder counts as a group when its server's own identity names an `AtgrpGroupHost`; for any other holder there's no section at all. Renamed from "Shared work" on 2026-12-20: it's where a project or guild gets something ready together before it goes public, such as the next ask (itfti-brain `docs/research/2026-12-20-atmosphere-groups-for-fundraising.md`). Few words, buttons for actions (asked 2026-12-13: less text in the UI). The section is a region named "For members only" for screen readers.
- **States:** signed out: "Members only." and a secondary "Sign in" button that returns to the page. Not a member: "Members only." Signed in before the space permission existed: an "Allow access" button that signs in again. A member with nothing: "Nothing shared yet." An error: "Couldn't load." and a "Try again" button.
- **The list:** a hint, "**Members only** · each item stays in its author's account · not encrypted, so don't share secrets" (the last part approved 2026-12-20, #229: Spaces give access control, not confidentiality), then lines in What others say's pattern with short dates: "What we did · @handle · 13 Dec 2026: role (Kind, status)" or "What we need · @handle · date: summary", with "(met)" or "(withdrawn)" for needs that aren't open. A no-break space before each dot; handles use non-breaking hyphens; newest first; long text cut at a word.
- **Retry:** "Try again" is disabled while it loads. Focus goes to the heading when the retry works, and to the error line (an alert) when it fails again.
- **Adding (members):** two secondary buttons under the list, "Add what you did" and "Add what's needed". Each opens one short form in place of the buttons: "What you did", "Kind", "Status" (Still doing it, Done, Some time ago); or "What's needed" and "Until" (a date, three months ahead by default). "Share" (primary) and "Cancel". The new item shows first and takes focus. A failed share keeps what was typed: "Couldn't share." and "Try again".
- **Own items:** small text buttons under the member's own lines, "Remove" and, on their open needs, "Mark met", each with the item named for screen readers. "Remove" asks in place: "Remove" (primary) and "Keep it". Other members' items carry no controls. A failed change says "Couldn't save."
- **Expired needs** (past their "Until") don't show.
#### Unclaimed attribution
On an unclaimed page the badge is replaced by a sentence at body size: "Stated by [holder]. Not confirmed by [Project]." Provenance is said in words, never shortened into a hint. Only entries with an evidence link show. The editor's preview uses the same sentence.

#### Funder page
`/funder/<host>` gathers what projects say about one funder. It is never the funder's own page:
- The h1 is the funder's name as projects give it. Names from projects that run their own page count first, then the most common, so one record can't rename a funder.
- The lede comes straight after, as a notice: "From what projects say. Not written by the funder." Then two small secondary buttons: "Website" to the funder's site, and "All funding" to Who funds what.
- "Projects it funded, as they say" lists awarded entries only. Each row follows the project list item: the name link and status, the first summary line, then "Funding: programme · year · kind", who states it, and the Evidence link.
- A claimed row says "Stated by @handle." in hint size. An unclaimed row shows only with evidence and says "Stated by Name (@handle)" at body size, with a "Not confirmed by the project" badge.
- No amounts, no totals, no ranking. More rows load with a "More" button.
- It closes with "Something missing or wrong?", a collapsing section with three small secondary buttons: "Publish a funder file", "Report a mistake" and "Add funding to your project".

#### Who funds what
`/funding` lists awarded funding across ItFtI, as projects or public sources say (#220; public sources are seeded as itfti.org, see app/README.md). It reads the server's index (`/api/funding`); nothing on it is written by funders.
- The h1 "Who funds what", then the lede as a notice: "Awarded funding, as projects or public sources say. Not written by funders." (approved 2026-12-20) Then two small secondary buttons, "Download CSV" and "Download JSON", for the whole list, each row with its record address.
- Three filters in a row: "Funder", "Year", "Kind", each starting at "All". Funders are A to Z by name; nothing shows counts. A change reloads the list and keeps the filters in the address (`/funding?funder=…`).
- Each row: "Funder → Project" (both links; the arrow is hidden from screen readers, which hear "funded"), then a hint line of programme · year · kind · amount, then "Stated by @handle" and the Evidence link after a middle dot. An unclaimed project's row shows only with evidence, says "Stated by Name (@handle)" at body size and carries the "Not confirmed by the project" badge.
- Amounts show as the project stated them. No totals, no ranking, no sorting by money (decided 2026-12-19). It closes with a hint: "Only funding published on ItFtI. Amounts as stated, never added up."
- "No funding matches." when a filter finds nothing; "Couldn't load." with a "Try again" button when the index fails. More rows load with a "More" button.
- The site footer links to it as "Who funds what".

#### Project list item
Used on profile and area pages. The project name as a link, then its status in hint size after a middle dot. Below, the first non-empty line of the summary, capped at 68ch. On area pages a hint line names the holder: "By Name (@handle)", with a "Not by the project" badge for an unclaimed page. More rows load with a secondary "More" button under the list; focus moves to the first new row.

#### Guild page
`/guild/[handle]` shows one account's guild (#162): its `org.itfti.group` record at key `self` and its `org.itfti.supports` records, read from the account's own server. It follows Page addresses (the DID form switches to the handle; "Permanent link" keeps the DID) and is laid out like a project page:
- **The h1** is the guild's name, or its @handle when it gives none. The tab reads "[Name] · Guild · ItFtI".
- **The byline** is a hint line: "Guild by Name (@handle). Updated [date].", the account linking to its profile.
- **Then** the summary, area tags, "Guild links", "Reports & learning" and "Support" with a primary "Support this guild" button, as on a project page.
- **The guild's theory of change** (#178) comes next, drawn by the project page's own code, except that the diagram's guide says "It runs from what the guild does to the change it hopes for.": the newest theory of change, its "Earlier versions", the newest flywheel and "Earlier versions of the flywheel" (see Theory section and Flywheel), from the account's `org.itfti.theoryOfChange` records whose `project` is the guild record (`at://[did]/org.itfti.group/self`). A guild's theory is always its own (view `stated`): reconstructions by others aren't shown or published for guilds, and there is no "Reconstructed by others". It sits after the guild's details and before the supports because it is the guild's own account of its work, as a project page's theory follows its details; the supported projects then read as where that work goes. With none, visitors see nothing; the holder (by the signed-in hint) sees the owner panel "Only you see this. No theory of change yet." with "Add a theory of change", which opens the guild's theory page. An earlier version opens at `/guild/[handle]/toc/[key]`: the guild's name as h1, a "View guild page" link and the version's theory section, or "No stated theory of change at this address." when the key isn't one of the guild's own theories. Its link preview is titled "[theory title] · [guild name] · ItFtI", described by "Uncertainty: [the theory's uncertainty]", or else the first line of the guild's summary, with the handle address and the guild's share card; an address that isn't one of the guild's own stated theories keeps the generic preview.
- **"Projects it supports"** (h2), then the hint "The guild says it supports these. The projects haven't confirmed it." Each row is a project list item linked to its page, then "Covers: [what]" and the period ("Since March 2026" or "March 2026 to June 2026") in hint size. An ended support has an "Ended" badge on its period line. Ongoing rows come first, then ended ones, newest first within each. A page that can't be found or read shows the project's name unlinked with "Page not found."; a support that names no project page shows its name only. With none: "No projects listed yet."
- **About this record:** "Published by Name (@handle). Not certified by ItFtI.", then Source record, Permanent link and Refresh, as on a project page.
- An account without a guild record gets "No guild here" and "This account hasn't published a guild page."

Supports are one-sided: the page says "supports", never "part of", "member" or "approved by".

#### Publishing a guild
The account's holder publishes its guild from Your projects (#162). Sign-in also asks for `repo:org.itfti.group` and `repo:org.itfti.supports`; an earlier sign-in sees "This needs a new approval." with an "Allow access" button on the guild editor and the support form, and signing in again returns to the same page. Each record follows the per-record publishing pattern, and nothing is written before its approval box is ticked. Writes validate the record against its lexicon first, swap on the loaded CID, and read the record back; a lost reply is settled by that read, never by writing again (`app/src/api.js`, `putGroup`, `deleteGroup`, `createSupport`, `putSupport`, `deleteSupport`).
- **"Your guild"** (h2) is the first section of Your projects, above "Published projects". Without a guild: the hint "For a group that supports several projects." and a small secondary "Create a guild". With one: its name in slab type, linked to its guild page, then small secondary "Edit guild", "Add a theory of change" and "Add a project it supports". Its supports follow as rows between 2px rules at a 68ch measure: the project name (linked to its page when it names a project page), an "Ended" badge when ended, then quiet "Edit", "End support" (only while ongoing) and "Remove", each naming its project for screen readers.
- **Ending and removing a support** ask in place, in the row: "End support for [project]? The guild page will show it as ended." with a danger "End support", or "Delete this support from your account?" with a danger "Remove"; both with a secondary "Keep it", which returns focus to the row's button. Ending writes status "ended" and an end date of the first day of this month (UTC), unless it already ended earlier. The result is a notice at the top of the section ("Published to your account." or "Removed from your account."), which takes focus.
- **The guild editor** (`/projects/guild`) is headed "New guild" or "Edit guild", with "Back to your projects" (and "View guild page" once it exists) as a link row. Its fields are the project editor's: Name, Summary, Areas of impact, "Guild links", "Reports & learning" and a Support link, in a 68ch column. "Review before publishing" opens "Preview your guild": a "Preview" badge, then the guild drawn by the guild page's own code inside a 2px dashed rule, then the approval box and "Publish guild" or "Publish changes". After publishing: "Published." with a small secondary "View guild page". A quiet "Remove guild" first reads the guild's theory versions (current and earlier, theories of change and flywheels; "Loading…", or "Couldn't load." with "Try again", and the guild can't be removed until they are listed). With any, the question lists them first: "This also removes its theory of change: [title]" (or "its flywheel: [title]"), or "This also removes its N theories of change and flywheels:" and a list of the titles. Then "Delete your guild page from your account? Its supports stay until you remove them." with a danger "Remove guild" and a secondary "Keep it". Removing deletes each theory version, swapping on its CID, and then the guild record; if a theory can't be deleted, it stops there, says why and keeps the guild, so no theory is left without its guild. A sign-in without `repo:org.itfti.theoryOfChange` gets "This needs a new approval." with "Allow access" before the question. Afterwards Your projects says "Removed from your account." and offers "Create a guild" again, with the supports still listed.
- **The guild's theory of change** (`/projects/guild/theory`, #178) opens from a small secondary "Add a theory of change" in "Your guild", between "Edit guild" and "Add a project it supports", and from the guild page's owner panel. It is headed "Theory of change", with "Back to your projects" and "View guild page" as a link row, then, while no draft waits, the project editor's add-theory guide ("Add a theory of change", "Write it with ItF, then import it here.", and "Ask it:" with "Prepare an app.itfti.org draft with our stated theory of change for our guild [name], guildUri [guild record address]."), then the project editor's "Import a draft from ItF" collapsing section (open while no draft waits), without its first line and with the fields "Guild draft JSON" and "Choose a guild draft". Only an `itf.project-draft/0.1-local` draft with a `guildUri` for this account's guild comes in; anything else is refused in the import form ("Couldn't import." and the reason), and the project editor refuses a guild draft the same way. A `guildUri` by handle whose lookup fails gets "Couldn't check the guild address in this draft. Try again."; a handle that no account has, or another account's, gets "The draft must point to the guild in your signed-in account." An imported theory waits in the 2px dashed rule ("Waiting: [title], from your draft", "Review and publish", "Discard"), kept on this device until it is published or discarded. "Review and publish" opens "Preview your theory of change": the "Preview" badge (and "Flywheel" for a flywheel), then the guild's name and the theory section drawn by the guild page's own code in the dashed rule, then the approval box and "Publish theory of change". Publishing creates one `org.itfti.theoryOfChange` (view `stated`) whose `project` is the strong reference of the current guild record; if the guild record changed since the page loaded, nothing is written and the page asks to reload. Sign-in needs the guild's approval and `repo:org.itfti.theoryOfChange`; otherwise "This needs a new approval." with "Allow access". Below, "Theory of change versions" and, when there are any, "Flywheel versions" list the guild's versions with "Remove version", which asks "Delete this version from your account?" with "Delete this version" and "Keep this version", as in the project editor.
- **The support form** (`/projects/guild/support/new`, or `/<key>` to edit) is headed "Add a project it supports" or "Edit support". The project is picked from "One of your projects" or named by "Or paste a project page link" (help "Any app.itfti.org project page."); choosing one clears the other. A pasted link, by handle or DID, is resolved and its page read, and the record stores the project's name, DID and a DID-based `at://` address. Then "What the support covers" (help "Such as maintenance help and peer review."), and "Since" and "Until" months side by side ("Leave empty while it continues."). A support is ongoing unless Until is before this month; an ended support stays ended until its Until is cleared. Until is stored as the month's last moment. "Review before publishing" shows the row exactly as the guild page draws it, in the dashed rule, then the approval box and "Publish support".
- Errors sit under their field, tied with aria-describedby and aria-invalid, and take focus. Unsaved changes in either form bring the usual leave warning.

#### Text buttons
Row actions are quiet buttons (see Buttons): Edit, Remove, Review, Discard, Refresh, Source record, Permanent link, Sign out and suggested tags. No border, fill or side padding. Zilla Slab 700 in ink with a 2px underline at 0.22em offset, 8px vertical padding at small size, at least 44px high. In a button group they wrap with a 24px column gap. Each one names its row for screen readers, such as "Edit Riverside Trust, 2025". Primary and secondary buttons are kept for a form's own actions and for adding a record.

#### Accounts and account search
An account is named by its display name, then its @handle, then "Unnamed account". A DID is never shown in place of an account; it appears only inside a record's own address under "About this record".

Wherever someone finds a person (homepage lookup, sign-in, handover, contributors), the field is one account search (`app/src/account-search.js`), a combobox over Bluesky's public typeahead:
- Suggestions show a 32px square photo in a 2px ink frame, the display name in 600 and the @handle. An account without a photo shows its initial in paper on an ink square. Unverified handles (handle.invalid) are never offered. A typed DID still works but is never suggested.
- The list opens in the flow under the field (2px rule, 2px rules between rows), so it never covers the help line or the next button. The highlighted row is a solid ink fill; hover and arrow keys move the same highlight. While newer results load, the list keeps its rows under a dashed rule and the status says "Searching…".
- Enter takes the highlighted or the only match. With several and none highlighted, it highlights the first and says how many there are. With the list open, the focus ring sits inside the field.
- Keys follow the ARIA combobox pattern: Home and End move to the first and last suggestion while the list is open; Escape hides the list but keeps it, ArrowDown brings it back with the first highlighted and Alt+ArrowDown without a highlight; a second Escape, with the list closed, clears the field.
- Choosing acts at once: the homepage opens the profile, sign-in continues to sign-in, handover checks the account, contributors adds the person. Help lines stay short, such as "Such as name.bsky.social, or type your name." or "Only people who agreed. Type a name or handle."
- On a phone the field scrolls to the top when its suggestions would open under the keyboard.
- Errors follow the form rule: under the field, 600 weight, tied with aria-describedby and aria-invalid, focus on the field.
- Handover's "Offer this page to [account]?" repeats the chosen suggestion's photo and name; a handle typed without a suggestion is named as before, without a photo.
- Each field has one live region, its status line under the help. The contributor picker's own messages ("Added …", "Removed …") use it too, so the two never speak over each other.
- Contributors are a list of people, each with photo, name, handle and a quiet Remove button. The small secondary Add button sits beside the search field at its height, as on the homepage lookup; suggestions open under the field alone, and below 340px Add wraps under the field. A person is checked as they are added ("Checking…" in the hint line), then stored by DID. A handle that can't be checked keeps its row with the problem in words.

#### Named as a contributor
A profile lists the other accounts' project pages that name this person as a contributor, under "Named as a contributor", after the person's own Projects. A body-size sentence says: "These projects name this person as a contributor. Where they've confirmed it, their part is shown." On an account without an ItFtI profile, a second sentence says the list comes from other people's project pages.
- Rows are project list rows. A row the person has confirmed shows their part as its main line, "Confirmed: [what they did]" in 600 weight at body size, with kind · status · dates as a hint under it. An unconfirmed claimed row adds the hint "Named by the project; not confirmed." An unclaimed page's naming is said in full at body size: "Named by @holder, which made this page. The project hasn't claimed it." with @holder linked to their profile, as area pages link accounts.
- A long list shows 12 rows at a time, as area pages do: a secondary "More" button adds the next 12 and moves focus to the first new row, then hides once all are shown.
- While the person's Projects and this list are read, one "Loading…" hint holds their place; both sections appear together once both reads finish, so the page moves once.
- The project page's Contributors list opens with a badge, "Named by the project" or, on an unclaimed page, "Named by Name (@handle)". It shows the same "Confirmed:" line and details under a person's name, only for parts that point at that page.
- The person named, signed in on this device, sees a context panel under the list (8px top rule, aside labelled "For you only", opening "Only you see this."). Each project is a row with its name in bold, then "Confirm your part in [project]" (small secondary button), or "Change your part" and "Remove your part" (quiet buttons) once confirmed, then "Ask to hide me on [project]" (an email whose body carries the page and their profile). A closing hint explains hiding: ItFtI stops showing them on that project's page and on this list; the project's own record isn't changed. Hidden pairs live in `app/src/moderation.js` (`hiddenContributors`).
- **Other contributions:** parts the person published for projects that don't name them, on their profile only. Each row: the project (linked when it's a page), what they did at body size, details as a hint, then provenance said in full at body size: "Described by them. [Project] doesn't list them as a contributor." If the project page has moved or is gone, only "Described by them." Parts for hidden or taken-down pages don't show.
- If the index can't be read: "Couldn't load contributions." and a small secondary "Try again" button.

#### Your part in a project
`/contributions/new?project=` is where a signed-in person publishes, changes or removes their part (an `org.itfti.contribution` record in their own account whose `project.uri` is the project page's address). It follows the per-record publishing pattern: h1 "Your part in [project]" with a quiet Sign out, then a lede. When the project names them: "Say what you did for [project]." with a "Confirmed on the project page" badge; otherwise "[project] doesn't list you. Your part shows on your profile only." Then fields (What you did, up to 120 characters; Kind of work; Status: Still doing it / Done / Some time ago; More detail, up to 500, help "Optional"; From and Until months). "Preview" (h2) shows the part inside a 2px dashed rule, drawn by the same code as the public row: confirmed on a page that names them, otherwise as Other contributions would show it. Errors sit under their field, tied with aria-describedby and aria-invalid, and take focus; the approval box's error sits under the box. Once published the page shows a "Published" badge with the project link, then the part without the dashed rule, a "Confirmed" or "Other contributions" badge, and its actions: a secondary "Change", a quiet "Remove" and a quiet "See on your profile". Removing asks in place, "Remove your part in [project]?", with a danger "Remove" and a secondary "Keep"; a link with `&remove=1` opens that question directly. Confirming needs its own approval, so earlier sign-ins see "This needs a new approval." and an "Allow access" button before they can publish.

#### Notifications
`/notifications` lists what involves the signed-in account, read from the public index, in five groups, each a work section under its h2:
- **Waiting for you:** pages offered to you ("Start your page from [project]") and pages that started from yours ("Mark [project] moved"), as small secondary buttons.
- **Waiting for someone else:** hint "Nothing to do yet." Offers you already started from ("Open your page" and a "Waiting for [account]" badge), and your offers the other account hasn't started yet (an "Offered to [account]: not started" badge).
- **People who say they worked on your projects:** for pages you hold. See below.
- **Projects that list your reconstruction:** other projects showing a theory of change you reconstructed, with its title; no button.
- **Projects that name you:** a small secondary "Your profile" button under the heading. The project name is the link, with "Confirm your part in [project]" until you have. An unclaimed page adds a "Made by Name (@handle)" badge.

Handover rows use the same steps as Your projects (`app/src/handovers.js`). Rows sit between 2px rules at a 68ch measure, each with its date as a hint. An event this device hasn't shown before starts with a "New" badge; seen events are remembered by event, not date, so an edit doesn't make one new again. The page is headed by the h1 and a quiet Sign out button, and focus lands on the h1. It closes with "About this list", a collapsing section saying the list comes from the index, and the hint "Kept on this device only. We don't send emails."

##### People who say they worked on your projects
People who published an `org.itfti.contribution` record pointing at a page you hold, which the page doesn't name yet (#202). The index serves them (`/api/contributions?holder=`); the app checks each record again and checks the live page, so a person the page now names, a moved page, a hidden contributor or a taken-down account doesn't show.
- Hint under the h2: "Each person published this from their own account. Your page doesn't name them yet."
- Each row: "[Name] (@handle) says they worked on [project]: [role]." The name links to the person's profile, so a display name alone can't pass for someone else; with no display name the row starts with the @handle. The project is a link too, with the date under it, then a small secondary "Name them as a contributor" and a quiet small "Dismiss". Both carry the person and project in their accessible names.
- A failed read of this list isn't shown as nobody: a status line says "Couldn’t load people who say they worked on your projects." with a small secondary "Try again", and "Nothing needs you right now." is left out. A person dismissed for a page stays dismissed if they publish their part again (the key is the page and the person).
- "Name them as a contributor" opens the editor at `?contributor=[DID]#contributors`: the person is added to Contributors as choosing them from the search would, focus lands on the field, and nothing is published until the holder reviews and publishes.
- "Dismiss" hides the row on this device only (kept by event, like seen events) and leaves "Dismissed. You can still name them from the editor." in its place, which takes focus. A dismissed record never shows as confirmed and doesn't come back here.
- New rows count toward the navigation's number. If the index can't be read, the group doesn't show and nothing says so.

In the editor, under the Contributors field, "Say they worked on this" (600 weight) lists the same people for that page, dismissed ones included: "[Name] ([handle]): [role]" with a small secondary "Add" ("Add [Name]" for screen readers). Add works like picking someone from the search, with the same status line, and focus moves to the next Add. People already in Contributors drop out of the list as they're added and come back if removed. With nobody to suggest, or an unreadable index, there's no list.

The events themselves are plain data (`app/src/notification-events.js`, `notificationEvents`), so itfti-server can list the same events; `app/src/notifications.js` draws them.

The navigation marks the current page with `aria-current="page"` and a 4px underline instead of 2px. The navigation shows "Notifications" only on a device with a signed-in account. New events add a badge with the count after the word ("new" for screen readers), counting new events that need a step or name you. Any project write clears the cached count, and a count read that started before the page was seen is dropped.

At 720px and below, where the links no longer fit in one row beside the logo, they fold behind one menu button at the header's end: a flat, square 48px button with a 3px ink border and three drawn lines, no visible text, the accessible name "Menu", `aria-expanded` and `aria-controls`. It fills with ink while open. The links open under it, inside the header's rule, as a full-width column of 44px rows between 2px rules, in the same link style. Escape closes the list and returns focus to the button; choosing a link, clicking outside or changing route closes it. While closed, the button repeats the Notifications count badge after the lines. Wider screens keep the row of links and no button.

#### Per-record publishing
Each funding entry is its own public record, published on its own, not with the project review. The editor shows how one record is published:
- The form opens with its h3 focused. Each required field has a "Required" badge after its label, hidden from screen readers since the field itself is required. On a page for a project the account doesn't run, one hint also says "The funder, its website, the outcome and an evidence link are required. Everything else is optional." No asterisks.
- Labels sit above fields and help sits below. Amount and currency share a row (2fr to 1fr, 16px gap), on phones too.
- Rarely needed fields sit in a collapsing section. It opens when it already holds a value.
- "This is how it will read on the project page" (slab h4), then a live preview inside a 2px dashed rule (12px 16px padding). It is drawn by the same code as the public page, attribution included. Dashed means draft: The Line Form Rule at panel weight.
- An explicit approval checkbox (22px, red accent): "I approve this entry for anyone to read." Publishing without it shows an error and moves focus to the box.
- An error appears directly under its field: 600 weight, 6px above, tied to the field with aria-describedby and aria-invalid. Focus moves to that field. Progress and results go to a live notice between 2px rules.
- Remove asks in place, with "Remove entry" and "Keep entry" buttons. Keep returns focus to the row's Edit button. Cancel returns it to Edit, or to Add funding for a new entry.

#### The December layer
A dated, owner-approved exception to The One Ink Rule (`app/src/festive.css`).
The `festive` class on `html` turns it on from 1 December through 6 January.
It appears on public project, guild, profile and area pages in the app. Editors,
sign-in views and the marketing site keep the regular layout.

- **Garland:** hangs below the header rule. At a 1152px rule width, two copies are
  each 576 × 88px. Below 640px, use the phone image once across the rule. Reserve
  space below the header so the title clears the greenery.
- **Treeline:** stands on the footer rule. At a 1152px rule width, two copies are
  each 576 × 176px and the second is mirrored. Below 640px, use one phone image
  at its natural 720:438 aspect ratio. Reserve space above the footer for the trees.
- **Snow:** about 50 flakes on a desktop viewport, 4–10px across, in white with a
  blue-grey edge (`#b7c2c9`). Snow falls behind the content and stands still with
  reduced motion.

The linocut art uses pine (`#24583b`), dark pine (`#173d28`), seal red (`#890405`)
and white snow. The four PNGs in `app/public/festive/` are the approved images
from [`festive-drafts/2026-12-14-round-2/final/`](festive-drafts/2026-12-14-round-2/final/).
All decoration uses same-origin CSS backgrounds on pseudo-elements and takes no clicks.

## Do's and Don'ts

### Do:
- **Do** use only #890405 on #f7f5f2, with #5e0203 for hover. Exhibits of real outputs keep their own colours.
- **Do** mark what is built with a solid 8px rule, and drafts or planned work with a dashed 8px rule.
- **Do** use the real seal logo asset wherever the brand appears; don't enlarge it into a hero image (Artem, 2026-12-15).
- **Do** keep every page on the shared 12-column grid.
- **Do** keep corners square and depth flat.
- **Do** let the seal be the only frame on the page.
- **Do** keep copy honest about status: ItF is experimental; FtI is draft 0.1 with no funder adoption yet.

### Don't:
- **Don't** add a second colour, grey ramp, tint or gradient.
- **Don't** imitate ink texture, bleed or paper grain.
- **Don't** put a kicker or eyebrow label above a heading.
- **Don't** use cards, rounded corners or soft shadows.
- **Don't** use colour to show status, and don't use a badge where a solid or dashed rule already says it.
- **Don't** redraw the seal by hand. Use the traced asset.
