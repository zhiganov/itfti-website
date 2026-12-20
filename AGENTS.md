# AGENTS.md

Notes for AI agents working in this repository.

- [PRODUCT.md](PRODUCT.md): who ItFtI is for, its purpose and product principles.
- [DESIGN.md](DESIGN.md): the visual and interaction design system.
- [README.md](README.md): how the site and the profile app are built and run. The changelog rule lives under "Website changelog".

A new app capability ships with its connector tool, or with an itfti-server issue for it.

## Working with the owner

- **Ask only about words people see.** New wording that users will read needs the owner's approval before it's built. Put the exact proposed words in the question. Text only an AI assistant reads (tool descriptions, agent-facing errors) doesn't need approval: decide it yourself.
- **Check before proposing.** Read the real case or do quick research first, then offer options. Don't offer guesses.
- **Test a design against real data,** not only made-up examples. A fixture that is tidier than the real thing hides problems.
- **Read the diff of anything a helper agent built** before opening its pull request. Its report and passing tests aren't a review.
- **Say what wasn't tested live.** If a change couldn't be checked against production, say so in the pull request.

## Live checks

A new connector tool or app write is checked once against production with a test account before its issue closes. Never use the owner's real accounts for write tests. If a live check isn't possible, note it on [itfti-server#17](https://github.com/zhiganov/itfti-server/issues/17).
