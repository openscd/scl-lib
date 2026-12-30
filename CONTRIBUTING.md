# Contributing to scl-lib

Thank you for helping! Bug reports, ideas and pull requests are all welcome.

For anything larger than a small fix, please open an [issue](https://github.com/openscd/scl-lib/issues) first, so that we can agree on the approach. For bugs, a short SCL snippet that shows the problem helps a lot. Please remove any confidential project data from it.

## Getting started

You need Node.js 18 or newer, and Chrome to run the tests.

```sh
git clone https://github.com/openscd/scl-lib.git
cd scl-lib
npm ci
npm test
```

| Command              | What it does                                          |
| -------------------- | ----------------------------------------------------- |
| `npm test`           | Runs all tests in Chrome and reports the coverage     |
| `npm run test:watch` | Runs the tests again whenever a file changes          |
| `npm run lint`       | Checks the code with ESLint and Prettier              |
| `npm run format`     | Fixes what ESLint and Prettier can fix automatically  |
| `npm run build`      | Compiles the library to `dist`, including type checks |
| `npm run doc`        | Builds the API docs to `doc`                          |

CI only runs the tests, and they do not check types. Please run `npm run lint` and `npm run build` yourself before you open a pull request.

## How the code is organised

- Folders are named after the SCL schema type they deal with, e.g. `tExtRef` or `tGSEControl`. Each function has its own file, e.g. `tExtRef/subscribe.ts`.
- Tests are next to the function in `*.spec.ts`. Larger SCL samples go in `*.testfiles.ts`.
- `generator` has functions that generate unique values, and `foundation` has internal helpers.
- `index.ts` is the public API. Only what it exports can be used by others and appears in the API docs.
- Imports of local files need the `.js` extension, e.g. `import { find } from "./find.js"`.

## Writing functions

- **Return edits, do not change the document.** Functions return edits from [`@openscd/oscd-api`](https://github.com/openscd/oscd-api), such as `Insert`, `Remove` and `SetAttributes`. The caller decides whether to apply them, and the editor can undo them.
- **Return everything that belongs to the change.** For example, renaming an IED also updates all references to it. Knowing these rules is the main purpose of this library.
- **Keep the document valid.** Results should follow the SCL schema and IEC 61850-6. Use `getReference` to insert elements in the right order.
- **Do not throw when an edit is not possible.** Functions currently return `null` or an empty array instead. Better error handling is discussed in [#109](https://github.com/openscd/scl-lib/issues/109).
- **Write a TSDoc comment** for everything exported from `index.ts`. The API docs are generated from it.
- **Write tests** for new behaviour. For a bug fix, add a test that fails without the fix. `handleEdit` in `foundation/helpers.test.ts` applies edits, so that you can check the resulting document.

The library runs in OpenSCD plugins, so think twice before adding a dependency.

### NSD data

Information about standard data objects from the IEC 61850-7 namespaces is in `foundation/nsd.json` and `foundation/codecomponents/nsds.ts`. There is no script to update them. Check both when moving to a newer namespace version.

## Commit messages

We use [conventional commits](https://www.conventionalcommits.org/). The scope in brackets is usually the folder you changed, spelled exactly like the folder:

```
fix(tIED): scope LNode deduplication to immediate parent container
feat(tExtRef): add checkOnlyBType to subscribe options
```

- To be more specific, add the function: `fix(tExtRef/subscribe): ...`
- Leave out the scope if the change affects the whole repository: `ci: ...`, `chore: ...`, `docs: ...`
- Mention the issue in the body: `Closes #158`

The type decides the next version number, so please choose it carefully:

| Commit                                                                  | Release |
| ----------------------------------------------------------------------- | ------- |
| `fix: ...`                                                              | Patch   |
| `feat: ...`                                                             | Minor   |
| `feat!: ...`, `fix!: ...` or a `BREAKING CHANGE:` footer                | Major   |
| `docs: ...`, `chore: ...`, `ci: ...`, `test: ...`, `refactor: ...` etc. | None    |

A change is breaking if users have to change their code, e.g. when an export is renamed or removed, or a function returns a different type.

## Pull requests

- Keep each pull request to one topic. We squash merge, so it becomes a single commit on `main`.
- Write the title as a commit message, as above. It becomes the commit message on `main` if the pull request has several commits. With a single commit, GitHub suggests the message of that commit instead.
- Before merging, a pull request needs one approval, all conversations resolved and a branch that is up to date with `main`.
- Do not edit the version in `package.json` or `CHANGELOG.md`. Both are updated by the release.

## Releases

This section is for maintainers. Releases are automated with [release-please](https://github.com/googleapis/release-please):

1. When `main` has changes to release, such as a `fix` or `feat`, release-please opens a pull request named `chore(main): release scl-lib x.y.z` and keeps it up to date. It has the next version and the changelog.
2. Merging it creates the git tag and the GitHub release, and publishes the package to [npm](https://www.npmjs.com/package/@openscd/scl-lib). npm trusts the `release.yml` workflow directly, so there is no token to renew. Renaming that file breaks publishing until the settings on npm are changed too.

The [API docs](https://openscd.github.io/scl-lib/) are published by the `Publish docs` workflow, for each release and for every push to `main` (as `unstable`). To rebuild them, run the workflow manually on GitHub. Do not push to the `gh-pages` branch by hand, as it holds the docs of all versions.

## Licence

This library is licensed under [Apache 2.0](LICENSE). Contributions are made under the same licence.
