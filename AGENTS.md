# AGENTS.md

OSS Stats is a Raycast extension that shows the GitHub stars and all-time npm downloads of up to 12 open-source projects: the Add Project and Manage Projects commands and the Project Stats widget. The README and `docs/` say what it does for its users, and `docs/data-and-limits.md` lists the hosts it contacts. This file says how the code is laid out and written.

## Commands

Run them from the repo root. The Raycast Store builds with npm, so the project keeps npm and `package-lock.json`, and `.npmrc` saves exact versions.

```bash
npm install
npm run validate   # Prettier check, ESLint with no warnings, knip, tsc and the unit tests
npm run build      # ray build into dist/: compiles the entry points, then type-checks with node_modules/.bin/tsc
npm run lint       # ray lint: the manifest, the icons, ESLint and Prettier, as the Store checks them
npm test           # vitest; src/stats/live.test.ts calls the real services only with LIVE=1
```

`npm run dev` (`ray develop`) installs the extension in the Raycast app of this Mac. Run it only when asked.

## Structure

Every kind of file has one home and one name.

```
src/
  add-project.tsx  manage-projects.tsx  widgets/project-stats.tsx
                     The entry files Raycast names in package.json. Each default-exports a component that renders its page.
  pages/             One file per command or widget: add-project.tsx, manage-projects.tsx, project-stats.tsx. A page puts projects and stats together. No barrel.
  preferences.ts     The extension's preferences: the GitHub token.
  projects/          What a project is and where it is kept: types, constants, project-id, project-input, repository-url,
                     requests (the npm registry and a repository's package.json), resolve-project, storage (projects:v1) and mocks.
  stats/             The numbers of a project: types, requests (npm downloads, GitHub, ungh.cc), downloads, stars, refresh-policy,
                     refresh-metric, refresh-stats, refresh-summary, project-rows, project-row-accessories, add-tracked-project,
                     storage and stored-stats (stats:v1) and mocks.
    components/      Component folders that more than one page uses, with their barrel index.ts.
    hooks/           use-*.ts hooks, with their barrel index.ts.
  utils/             Helpers that know no business, one file per topic: api, date-time, number-format, error, json, deadline, unreachable, mocks.
```

A file imports only the levels before its own: `utils/` → `preferences.ts` → `projects/` → `stats/` → `pages/` → the entry files. The `@typescript-eslint/no-restricted-imports` blocks in `eslint.config.mjs` enforce the order on import and export declarations, type imports included, and reject a relative path that climbs back into a folder, such as `./../stats` or `../projects/../stats`. They also keep React and Raycast out of `utils/` and let only `*.test.ts` and `mocks.ts` files import a `mocks.ts`. They do not see a dynamic `import()`. Inside a folder, files import each other by relative path. Other folders import a concept folder's components and hooks through its barrel.

### Where a new thing goes

- A new command or widget gets its entry file where `package.json` names it, and its page in `pages/`. The entry file stays one line of JSX.
- A rule, a type or a request about projects goes in `projects/`, in the file named after its concept. One about stats goes in `stats/`. Something that needs both goes in `stats/`, the higher level, as `add-tracked-project.ts` does.
- A component that two pages use gets a folder in the `components/` of the concept it shows, and a line in that `index.ts`. A component only one page uses stays in the page.
- A hook goes in the `hooks/` of its concept as a `use-*.ts` file.
- A helper that knows no business goes in `utils/`, in the file of its topic. A new topic gets a new file.
- A change to what is stored keeps `projects:v1` and `stats:v1` readable: `stored-stats.ts` checks every stats entry it reads and drops what is malformed, and `loadProjects` skips a project without an id and a name.

## Code style

- File names are kebab-case. Object types are interfaces, and there are no enums and no inline type literals. A component's props interface is `<Component>Props`. Every `.ts` and `.tsx` file of `src/`, tests aside, stays at 200 lines or fewer. ESLint enforces these.
- Types are imported with `import type`. Imports go packages first, then relative paths, each in path order.
- A function or method that returns a boolean is named `check<…>`, type guards too: `checkIsDue`, `checkIsRecord`. Its result goes into an `is…` or `has…` variable.
- Code that branches on the members of a union uses a `switch` whose `default` passes the value to `throwUnreachable`, so a new member fails the type check. A plain two-way condition stays an `if` or a ternary.
- An `if` whose branches each hold one statement that fits on one line has no braces.
- In source, a duration of a minute or more is a product of `MINUTE_MS` and `HOUR_MS` from `utils/date-time.ts`, and a shorter one is written in milliseconds, such as `20_000`. The refresh intervals, the request budgets and the widget's poll interval live in `stats/refresh-policy.ts`. A duration that belongs to one place stays there as a named constant: `TIMEOUT_MS`, the timeout of every request, in `utils/api.ts`, and `REFRESH_ACTION_WAIT_MS`, how long the widget's Refresh Stats waits, in `pages/project-stats.tsx`.
- HTTP goes through `get` in `utils/api.ts`, on `fetch`, and its failures are the error classes there. Responses and stored data are checked by hand-written guards over `unknown`. There are no type assertions.
- An option that a caller may pass as `undefined` is typed `?: T | undefined`. A stored field stays `?: T`, and the code leaves it out rather than writing `undefined`.
- Unit tests sit next to their code as `*.test.ts` and run on vitest. `@raycast/api` has no runtime outside Raycast, so a test that needs `LocalStorage` mocks it with `makeLocalStorage` from `utils/mocks.ts`. A builder that test files of one folder share lives in that folder's `mocks.ts`, such as `makeNpmProject` and `storeProjects` in `projects/mocks.ts`. A builder that one test file uses stays in that file.
- `npm run knip` fails on a file that nothing loads, an export that nothing imports and a dependency that nothing uses. An export used only in its own file loses its `export`, and code that nothing uses is deleted.
- Do not write comments by default. Write one short line only for a "why" the code cannot say.

## House rules that do not apply here

These come from the author's Kombinat repo and are left out on purpose.

- **pnpm, a workspace and a catalog.** The Raycast Store builds with npm and `package-lock.json`.
- **Default exports.** Raycast loads each command and widget from the default export of its entry file, so the three entry files keep one. knip's Raycast plugin does not know widgets, so `knip.json` lists `src/widgets/*.tsx` as an entry and ignores its export.
- **ESLint `lint` as the whole lint.** `npm run lint` stays `ray lint`, which the Store runs, and the house rules sit on top of `@raycast/eslint-config` in `eslint.config.mjs`. `validate` runs `eslint . --max-warnings 0` instead of `ray lint`, because `ray lint` also checks the `author` field against Raycast's user list.
- **Kombinat's Prettier options.** The project keeps Raycast's defaults, a width of 120 and double quotes.
- **zod, ts-pattern and ky.** No runtime dependency beyond Raycast's own: hand-written guards, `switch` with `throwUnreachable` in place of `match`, and `fetch`.
- **No `switch`.** It is the form for unions here, see Code style.
- **TypeScript 7 next to 6.** typescript-eslint and `@raycast/eslint-config` support TypeScript up to 6.0, and `ray build` type-checks with `node_modules/.bin/tsc`, so `typescript` is 6.0 alone.
- **No `useCallback` and React Compiler.** `ray build` bundles with esbuild and has no React Compiler, so `use-project-stats.ts` keeps `useCallback` for stable effect dependencies. The `react-hooks` compiler rules still run.
- **No `Error` subclasses.** The request errors in `utils/api.ts` stay classes, which callers tell apart with `instanceof`.
- **Branded ids from zod.** A project id stays a `string`, made only by `projectId`.
- **node:test.** The tests use vitest, whose module mocks stand in for `@raycast/api`.
- **Wrapping promise handlers in `void`.** `no-misused-promises` does not check JSX attributes, because a Raycast action handler returns its promise, which Raycast may wait on.
- **`null` for absence.** Stored data uses absent keys, as `projects:v1` and `stats:v1` always have.
