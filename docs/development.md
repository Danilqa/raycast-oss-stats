# 🧑‍💻 Development

The project uses npm, because the Raycast Store builds with npm and `package-lock.json`. See [AGENTS.md](../AGENTS.md) for the folder structure and the code style.

```bash
npm install
npm run validate   # Prettier check, ESLint with no warnings, knip, tsc and the unit tests
npm run build      # ray build into dist/
npm run lint       # ray lint: the manifest, the icons, ESLint and Prettier, as the Store checks them
npm test           # vitest
npm run dev        # ray develop: installs the extension in Raycast on this Mac
```

`src/stats/live.test.ts` calls the real npm and GitHub services, about 15 requests. It runs only with `LIVE=1`:

```bash
LIVE=1 npx vitest run src/stats/live.test.ts
```
