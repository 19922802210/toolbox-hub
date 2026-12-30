# Repository settings (suggestions)

[简体中文](repo-settings.md) | English

Only the repository owner can change these on GitHub; this project never changes them automatically. **The repository stays private.** Decide whether to make it public only after every item in the pre-publication checklist below is done and you have reviewed it.

## About

- Chinese: 开箱即用的开源工具集：接入云开发 AI 的微信小程序、物业办公与排班巡检等离线网页工具，无服务器、无密钥、带演示模式。
- English: Ready-to-use open-source tools: WeChat Mini Programs for CloudBase AI plus offline web apps for property offices, rostering and patrols. No server, no keys, demo mode included.
- Website: leave empty (nothing is deployed).
- Releases, Packages, Deployments: leave unchecked.

## Topics (at most 20, suggested order)

```
wechat-miniprogram, mini-program, cloudbase, tencent-cloud, hunyuan, ai,
property-management, facility-management, shift-scheduling, constraint-solver,
pwa, offline-first, indexeddb, knowledge-base, markdown, svg-editor,
simulation-game, vanilla-javascript, chinese, open-source
```

## Feature switches

| Setting | Suggestion | Why |
|---|---|---|
| Issues | On | Collect feedback |
| Discussions | Optional | Turn on when questions pile up |
| Wiki | Off | Docs live in the repository |
| Projects | Off | Not needed yet |
| Private vulnerability reporting | On (Settings → Code security) | SECURITY.md relies on it |
| Dependabot alerts | On | Only development dependencies (ESLint, Prettier) |
| Actions | On, default read-only permissions | CI only runs lint, format, sanitization scan and unit tests |
| Branch protection on `main` | Require PRs and passing CI | Prevent accidental pushes |
| Automatically delete head branches | On | Clean up after merges |
| Pull Requests → Allow merge commits → Default commit message | "Pull request title" | The default "Default message" writes the title as `Merge pull request #N from <account>/<branch>`, which puts the account name into every merge commit. When the account name looks like a phone number, the CI history scan warns about it (a warning, not a failure; see Q-15 in [QUALITY.md](QUALITY.md), Chinese only) |
| Personal settings → Emails → Keep my email addresses private | On | When you click "Merge" on the website, the merge commit uses your account email as the author email; with this on, GitHub uses a noreply address |

## Social preview

Settings → Social preview: upload a 1280×640 PNG with the project name "Toolbox Hub / 工具箱中枢" and a one-line summary on the left, and a collage of 2–3 module screenshots on the right; light background, text at least 48px. Pick screenshots from the modules' `docs/screenshots/`.

## Pre-publication checklist

- [ ] All module PRs are merged and CI passes on `main`.
- [ ] `npm run sanitize -- --deny-file <your private word list>` at the repository root reports zero hits. The word list holds your real environment IDs, mini program original ID, AppID, name, phone number and email, one per line, and **lives outside the repository**.
- [ ] Check the **author metadata in the git history**: the first commit and the merge commits created by clicking "Merge" on the website carry the account email as the author email, and the merge commit titles also contain the account name (`npm run sanitize:history` lists both kinds of warnings). If you do not want them public, enable "Keep my email addresses private" in GitHub settings and decide whether to rewrite history or push to a fresh repository (rewriting history is irreversible; confirm before doing it).
- [ ] Check whether the account name itself contains anything you do not want public (for example a phone number); if so, consider transferring the repository to an organization first.
- [ ] Screenshots contain no real data.
- [ ] The CI badge in the README renders after the repository becomes public.
- [ ] Review `docs/RELEASE-v0.1.0.md` and publish the release manually (this project never publishes releases automatically).
