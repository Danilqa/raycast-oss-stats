<img src="./media/widget.png" alt="The Project Stats widget in Raycast: three projects with their stars and npm downloads" width="100%" />

# OSS Stats

<img align="right" width="92" height="92" title="OSS Stats logo" src="./assets/extension-icon.png" />

> 📈 A Raycast widget with the GitHub stars and npm downloads of your open-source projects.

- **Widget**: one row per project at the top of Root Search.
- **All-time npm downloads**: every year since 2015, added up.
- **GitHub stars** for each repository.
- **No token needed**, and the stats refresh at most twice a day.

## ⚡ Install

OSS Stats is not in the Raycast Store yet. Install it from source. You need Node 22 or later.

```bash
git clone https://github.com/Danilqa/raycast-oss-stats.git
cd raycast-oss-stats
npm install
npm run dev
```

Raycast adds the extension. You can stop the command then: the extension stays installed.

## 🎠 How to use

1. Run **Add Project** and type an npm package or a GitHub repository. You can add up to 12.
2. Run **Manage Widgets**, find **Project Stats** and press Enter.

The widget shows your projects with their stars and all-time downloads. It needs Raycast 2.16 or later.

## 🧐 Docs

- [Using OSS Stats](docs/usage.md): projects and the widget.
- [Data and limits](docs/data-and-limits.md): where the numbers come from and how often they refresh.
- [GitHub token](docs/github-token.md): an optional token for a higher GitHub limit.
- [Development](docs/development.md): how to build and test the extension.
