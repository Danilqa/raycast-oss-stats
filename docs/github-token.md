# 🔑 GitHub token

The **GitHub Token** preference is optional.

- Without a token, GitHub allows 60 requests per hour from your network. With a token, it allows 5,000.
- For public repositories, the token needs no scopes.
- You can create one at [github.com/settings/tokens](https://github.com/settings/tokens).

When the GitHub limit is reached and no token is set, OSS Stats reads stars from [ungh.cc](https://ungh.cc) until the limit resets. With a token, it waits for the reset instead. See [Data and limits](data-and-limits.md).
