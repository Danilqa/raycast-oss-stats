# OSS Stats

<img align="right" width="92" height="92" title="OSS Stats logo" src="./assets/extension-icon.png" />

> 📈 A Raycast widget with the GitHub stars and npm downloads of your open-source projects.

- **Widget**: one row per project at the top of Root Search.
- **All-time npm downloads**: every year since 2015, added up.
- **GitHub stars** for each repository.
- **No token needed**, and the stats refresh at most twice a day.

## 🎠 How to use

1. Run **Add Project** and type an npm package, such as `node-file-router`, or a GitHub repository.
2. Add more projects the same way, up to 12.
3. Run **Manage Widgets**, find **Project Stats** and press Enter.
4. The card shows at the top of Root Search when the search bar is empty. Widgets need Raycast 2.16 or later.

## 🛠️ Commands

- **Add Project** adds an npm package or a GitHub repository and loads its stats.
- **Manage Projects** lists your projects. From there you can open, refresh, reorder or remove them.

## 📚 Docs

- [Using OSS Stats](docs/usage.md): projects, commands and the widget in detail.
- [Data and limits](docs/data-and-limits.md): where the numbers come from and how often they refresh.
- [GitHub token](docs/github-token.md): an optional token for a higher GitHub limit.
- [Development](docs/development.md): how to build and test the extension.
