# 🐴 Using OSS Stats

OSS Stats shows the GitHub stars and all-time npm downloads of up to 12 projects you choose.

## Projects

A project can be an npm package, a GitHub repository, or both.

- When you add a package, OSS Stats also tracks the GitHub repository named in its `repository` field.
- When you add a repository, OSS Stats also tracks the npm package named in the repository's `package.json`, if that package is published from the same repository.

## Add Project

Type one of these and press Enter:

- an npm package name, such as `node-file-router`
- an npm page link, such as `https://www.npmjs.com/package/node-file-router`
- a GitHub repository, such as `Danilqa/node-file-router`, or its URL

OSS Stats finds the project and loads its stats.

## Manage Projects

Manage Projects lists your projects with their stars and downloads. From there you can:

- open a project's repository or npm page
- copy its install command
- refresh the stats
- add a project
- change the order
- remove a project

## Project Stats widget

The widget shows one row per project, in the order set in Manage Projects, with its stars and all-time downloads.

- Hover a number to see the exact count.
- When the last refresh of a row failed, the row keeps its last numbers and shows a warning icon. Hover the icon to see what failed and when the numbers are from.
- Click a row to open its repository, or its npm page when it has no repository.
- The card's actions open Manage Projects or Add Project and refresh the stats.

To add the widget, open Raycast, run **Manage Widgets**, find **Project Stats** and press Enter. The card appears at the top of Root Search while the search bar is empty. Widgets need Raycast 2.16 or later.
