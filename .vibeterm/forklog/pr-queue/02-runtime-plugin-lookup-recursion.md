# 02 - Runtime plugin: a package lookup that calls itself until the stack overflows

Status: PREPARED, not filed. Filing needs Damian's word; the coordinator [ses_d63d4bd4cffe1wuhnRs1HsBQAu](https://portal.vibeterm.mini.ts.nowaker.net/session/ses_d63d4bd4cffe1wuhnRs1HsBQAu) asks for it.

- Repository and base: `anomalyco/opentui`, `main` at `56d37916b` (v0.9.19).
- Head: `Nowaker:fix/runtime-plugin-lookup-recursion-upstream`, `ab1ef3786`, one commit above the base.
- Fork commit: `4db5871d9` on `fix/runtime-plugin-lookup-recursion` (the same fix on the fork's v0.6.0 base).
- OpenCode loads `@opentui/core` 0.4.5 from npm with `patches/@opentui%2Fcore@0.4.5.patch`, so tabs get this fix only once that patch carries it too, or OpenCode moves to a release that contains it.
- Source session: [ses_d5e55efceffef1l36Z15xNi4ay](https://portal.vibeterm.hania-arch.ts.nowaker.net/session/ses_d5e55efceffef1l36Z15xNi4ay).
- Before filing: if `main` moved, rebase and run `bun test src/tests/runtime-plugin` in `packages/core` again.

## Title

`core: stop the runtime plugin's import lookup from calling itself without end`

## Upstream body

<!-- BEGIN PR BODY -->
A comment in an OpenCode plugin can cost every session tens of megabytes. Ours ended in `from "this process was`, a line break, and `handed a prompt that mentions navbar.ts"`.

`createRuntimePlugin` looks package names up with `import.meta.resolve`, both in its catch-all `onResolve` hook and while it rewrites the text of a source file. Bun asks `onResolve` hooks about package names whose last dot is followed by a letter, so the lookup ends up in the hook again, which looks up the same name again, and so on until the stack overflows. The `catch` in `resolveFromParent` hides the error, but the memory each level took outside the JS heap stays. It doesn't matter whether the package exists: `import "pkg/file.js"` or a package called `dotted.pkg` does the same.

With this change `resolveFromParent` leaves the answer to Bun when the same name is being resolved already. The import patterns also stop at the end of a line, so quoted text that spans lines in a comment is no longer taken for a specifier.

The new test counts how often Bun asks about each name while a file with a missing name, a name across two lines and an existing `dotted.pkg` is loaded. On main that is over 2,000 times per lookup; with the change it is at most 3, and the text across two lines isn't looked up at all.

Verification:

- `bun test src/tests/runtime-plugin` in `packages/core`: 24 pass. `bun test tests/runtime-plugin` in `packages/solid`: 6 pass.
- Our plugin loaded through the runtime plugin of 0.4.5, with the guard as the only difference: 45 blocks of 40 KiB in use afterwards instead of 1,066, and 55 of 7 KiB instead of 2,178.

This PR is AI generated, but under direct supervision and on request of @Nowaker.
<!-- END PR BODY -->
