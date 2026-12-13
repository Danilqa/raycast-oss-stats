# OSS Stats

Track npm downloads and GitHub stars for your open-source projects.

OSS Stats shows the GitHub stars and all-time npm downloads of up to 12 projects you choose. A project can be an npm package, a GitHub repository, or both. When you add a package, OSS Stats also tracks the GitHub repository named in its `repository` field. When you add a repository, it also tracks the npm package named in the repository's `package.json`, if that package is published from the same repository.

## Commands

- **Add Project** adds an npm package name (such as `node-file-router`), an npm page link, or a GitHub repository (`Danilqa/node-file-router` or its URL), and loads its stats.
- **Manage Projects** lists your projects with their stars and downloads. From there you can open a project's repository or npm page, copy its install command, refresh the stats, add a project, change the order, or remove a project.

## Widget

**Project Stats** shows one row per project, in the order set in Manage Projects, with its stars and all-time downloads. Hover a number to see the exact count. A row whose last refresh failed keeps its last numbers and shows a warning icon; hover it to see what failed and when the numbers are from.

Click a row to open its repository, or its npm page when it has no repository. The card's actions open Manage Projects or Add Project and refresh the stats.

To add the widget, open Raycast, run **Manage Widgets**, find **Project Stats** and press Enter. The card appears at the top of Root Search while the search bar is empty. Widgets need Raycast 2.16 or later.

## GitHub token

The **GitHub Token** preference is optional. Without it, GitHub allows 60 requests per hour from your network; with it, 5,000. For public repositories the token needs no scopes. You can create one at [github.com/settings/tokens](https://github.com/settings/tokens).

## Data and limits

- Downloads come from the [npm downloads API](https://github.com/npm/registry/blob/main/docs/download-counts.md) (`api.npmjs.org`). Stars come from the [GitHub REST API](https://docs.github.com/en/rest/repos/repos#get-a-repository) (`api.github.com`). When the GitHub API rate limits you and no token is set, stars come from [ungh.cc](https://ungh.cc), a public cached proxy for GitHub, until the limit resets.
- Adding a project also contacts `registry.npmjs.org`, to read a package's repository link, and `raw.githubusercontent.com`, to read a repository's `package.json`.
- Stats refresh automatically at most twice a day. Opening Manage Projects, the widget's background runs, and a visible card all follow the same rule, so how often they run doesn't change how often OSS Stats uses the network. After a failed request, automatic refreshes wait an hour before trying that number again, or 12 hours when the package or repository was not found.
- **Refresh Stats** fetches a number again only if it was last fetched or tried at least 10 minutes ago.
- A refresh that takes longer than 20 seconds stops, and the numbers it didn't finish are retried later. Add Project allows up to 60 seconds for a project's first load.
- When the npm downloads API or the GitHub API answers that it is rate limited, OSS Stats sends that API nothing until the limit resets, not even from Refresh Stats.
- All-time downloads are the sum of each calendar year's downloads. npm's download data starts in January 2015, so earlier downloads aren't counted. The first load of a package makes one request per year since 2015; later refreshes fetch only the years that can still change, usually just the current one.
