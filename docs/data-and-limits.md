# 📊 Data and limits

## Where the numbers come from

- Downloads come from the [npm downloads API](https://github.com/npm/registry/blob/main/docs/download-counts.md) (`api.npmjs.org`).
- Stars come from the [GitHub REST API](https://docs.github.com/en/rest/repos/repos#get-a-repository) (`api.github.com`).
- When the GitHub API rate limits you and no token is set, stars come from [ungh.cc](https://ungh.cc), a public cached proxy for GitHub, until the limit resets.
- Adding a project also contacts `registry.npmjs.org`, to read a package's repository link, and `raw.githubusercontent.com`, to read a repository's `package.json`.

## All-time downloads

All-time downloads are the sum of each calendar year's downloads. npm's download data starts in January 2015, so earlier downloads are not counted.

The first load of a package makes one request per year since 2015. Later refreshes fetch only the years that can still change, usually just the current one.

## When stats refresh

- Stats refresh automatically at most twice a day. Opening Manage Projects, the widget's background runs and a visible card all follow the same rule. So how often they run does not change how often OSS Stats uses the network.
- After a failed request, automatic refreshes wait an hour before they try that number again, or 12 hours when the package or repository was not found.
- **Refresh Stats** fetches a number again only if it was last fetched or tried at least 10 minutes ago.
- A refresh that takes longer than 20 seconds stops, and the numbers it did not finish are retried later. Add Project allows up to 60 seconds for a project's first load.

## Rate limits

When the npm downloads API or the GitHub API answers that it is rate limited, OSS Stats sends that API nothing until the limit resets, not even from Refresh Stats.

Without a token, GitHub allows 60 requests per hour from your network. See [GitHub token](github-token.md) to raise it.
