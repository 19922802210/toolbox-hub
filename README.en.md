# Toolbox Hub · 工具箱中枢

English | [简体中文](README.md)

> **First time here?** See [Getting started and acceptance](docs/GETTING-STARTED.en.md): `bash scripts/preview.sh` to look around, `bash scripts/accept.sh` to run every check.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

A collection of ready-to-use open-source tools by Xiaoding Studio: two WeChat Mini Programs that call Tencent CloudBase AI the officially supported way, plus a set of offline-first web tools for property-management offices and everyday work.

- **No server required.** Web tools run by double-clicking `index.html`; data stays in your own browser. The mini programs talk only to your own CloudBase environment.
- **No keys in the repository.** Configuration goes through committed `config.example.*` templates or in-app settings; real values stay on your machine.
- **Look first, configure later.** Every module has a demo mode with fictional sample data. Real calls happen only after you configure them.

Every module ships a Chinese / English interface and bilingual documentation.

## Modules

| Module | Folder | Type | What it does | Status |
|---|---|---|---|---|
| All-in-One Toolbox | [`miniapp-toolbox/`](miniapp-toolbox/) | WeChat Mini Program | AI chat, image generation and copywriting, 19 local tools, optional industry template packs, home personalization; phase-2 cloud sync (experimental, off by default, cloud functions deployed by hand after you confirm) | Available |
| CloudBase AI Mini Program Starter | [`cloudbase-miniapp-ai-starter/`](cloudbase-miniapp-ai-starter/) | Mini Program template | Clone it, fill in your CloudBase environment ID, and you have a working AI mini program; ready to split into its own repository | Available |
| Property Office Desk | [`property-office-desk/`](property-office-desk/) | Offline web app | Rosters, attendance, archive-box ledger and night checks, Excel export, A4 landscape printing, 4 presets, zh / en UI | Available |
| Shift Scheduler | [`shift-scheduler/`](shift-scheduler/) | Offline web app + CLI | Constraint-based rostering with minimal conflict sets and one-click relaxations when no roster exists; Excel export | Available |
| Brand Studio | [`brand-studio/`](brand-studio/) | Offline web app | Logo SVG editor (60 icons, 10 templates, 6 generated designs), brand palette (5 schemes, 50–900 shades, WCAG contrast with nearest passing color), SVG / PNG / icon ZIP / brand kit export | Available |
| AI Chat Workbench | [`ai-chat-workbench/`](ai-chat-workbench/) | Offline web app | Bring your own endpoint and key (stored locally, optionally session-only), compare 2–4 models side by side, demo mode, Markdown export | Available |
| Patrol PWA | [`patrol-pwa/`](patrol-pwa/) | PWA | Offline patrol check-ins (QR / code / list), photo issues to work orders, SVG statistics, QR labels; data in IndexedDB | Available |
| Knowledge Base | [`knowledge-base/`](knowledge-base/) | Offline web app | Markdown notes, `[[wiki links]]` with backlinks, link graph, full-text search, version history, Obsidian-compatible import / export | Available |
| Mall Tycoon | [`mall-tycoon/`](mall-tycoon/) | Web game | Month-by-month mall management sim: leasing and renewals, footfall model, staff and equipment, marketing with diminishing returns, fire inspections and major accidents, P&L with SVG charts, 27 random events, 3 save slots plus autosave, all formulas public | Available |

Status: **Available** = merged into `main` and self-tested; **In review** = a pull request is open; **Planned** = not started. Progress and test notes live in [PROGRESS.md](PROGRESS.md); the wrap-up acceptance report (what is done, test results, unfinished or degraded items, what you need to do) is [docs/ACCEPTANCE.en.md](docs/ACCEPTANCE.en.md).

**Supporting tools** (for module developers, not standalone products):

| Name | Folder | Purpose |
|---|---|---|
| Toolbox Hub Design System | [`design-system/`](design-system/) | Shared color, type, spacing and radius tokens, web and mini program components, light and dark themes; every module's palette comes from here |
| Mini program previewer | [`tools/wx-preview/`](tools/wx-preview/) | Renders mini program pages approximately in a browser and takes screenshots when WeChat DevTools is not available (all mini program README screenshots come from it; real devices have the final say) |

## Quick start (about 10 minutes)

### Web tools

1. Get the code: `git clone`, or **Code → Download ZIP** on GitHub and unzip it.
2. Open the module folder and open `index.html` in a recent Chrome, Edge, Firefox or Safari. No network needed.
3. On first launch, click "load demo data" to explore; clear it before real use.

Features that need a Service Worker (for example installing the patrol PWA and its offline cache) require `http://localhost`. Run `npm run serve` in the module folder (Node built-ins only, nothing to install) or use any static file server.

### WeChat Mini Programs

1. Install [WeChat DevTools](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html).
2. Import `miniapp-toolbox/` or `cloudbase-miniapp-ai-starter/`. Without an AppID, choose the test account; the project starts in demo mode and every page works.
3. For real AI calls, copy the module's `config.example.js` to `config.js` and fill in your own AppID and CloudBase environment ID. `config.js` is git-ignored. See each module's README for details.

### Development

Requires Node.js 22.13 or later:

```bash
npm ci          # installs ESLint and Prettier (development only)
npm run check   # lint + format check + sanitization scan + module conventions + all unit tests
```

The quality bar is in [docs/QUALITY.en.md](docs/QUALITY.en.md); check failures, sanitization false positives and CI questions are answered in [docs/DEV-FAQ.en.md](docs/DEV-FAQ.en.md).

## Compliance

- The mini programs call CloudBase AI only from inside the mini program: the base library's `wx.cloud.extend.AI` on the client, and, where a cloud function is needed, a function invoked by the mini program that makes the AI request with the calling user's identity.
- **This project does not provide, and will not accept,** API gateways, reverse proxies, access-token forwarding, or anything that repackages mini program quota as an external OpenAI-compatible API.
- The tokens and image credits gifted by the Mini Program Growth Plan count only for three sources: the mini program base library, cloud functions / CloudBase Run invoked by the mini program, and the CloudBase console. Other sources (for example HTTP API calls with an API key) do not consume the gifted quota; they are billed against your CloudBase plan or fail.
- Web modules such as the AI Chat Workbench call third-party endpoints with keys you provide. They have nothing to do with the Growth Plan quota; the provider bills you under its own terms.
- Rules change. The official Tencent Cloud docs are authoritative: [Mini Program Growth Plan](https://docs.cloudbase.net/ai/ai-inspire-plan), [usage guide](https://docs.cloudbase.net/ai/ai-inspire-plan-guide). More detail in [docs/COMPLIANCE.en.md](docs/COMPLIANCE.en.md).

## Privacy

- No backend of our own, no analytics, no third-party CDN. Web tools work offline.
- Data stays on your device: browser localStorage / IndexedDB or mini program local storage. Every module offers JSON backup export and import.
- Demo data is fictional.
- A sanitization scan (`npm run sanitize`) runs locally and in CI; see [scripts/sanitize-scan.js](scripts/sanitize-scan.js).

## FAQ

**Do I need a server or a paid plan?** No. Web tools run locally and the mini programs' demo mode never contacts the cloud. Real AI calls use the quota of your own CloudBase environment; this project never enables paid services for you.

**Is my data uploaded?** No. Apart from AI requests you start yourself (sent to the environment or endpoint you configured), everything stays on your device.

**How do I move data to another computer or browser?** Export a JSON backup in the old browser and import it in the new one. On the same computer, `file://` pages and `http://localhost` pages have separate storage.

**Why do some features not work when I double-click `index.html`?** Browsers only allow Service Workers on `http(s)` pages, so PWA installation and offline caching need `npm run serve`. Everything else works from `file://`.

**Can I run the mini programs without an AppID?** Yes, with the DevTools test account; the app runs in demo mode. Real AI calls need your own AppID and CloudBase environment.

**Can I use this commercially?** The code is MIT-licensed. Publishing a mini program still requires you to meet WeChat's platform rules (service category, entity qualification, content safety and generative-AI filing requirements).

**Why no "turn my quota into an OpenAI API" feature?** It violates the Growth Plan's source rules and can get the quota suspended. We won't build it or merge it.

**Can I copy just one module?** Yes. Each module folder runs on its own.

## Roadmap

- **v0.1.0 (to be released):** first usable version of every module above, with shared lint, formatting, sanitization scan, module checks and CI; the All-in-One Toolbox ships an experimental phase-2 cloud sync (off by default; its cloud functions are not deployed). The draft release notes are in [docs/RELEASE-v0.1.0.md](docs/RELEASE-v0.1.0.md); the repository owner publishes them by hand after review.
- **v0.2.0:** deploy and verify mini program phase 2 in a real CloudBase environment (item by item per `miniapp-toolbox/docs/phase2/test-plan.en.md`) and add countdown sync; walk through both mini programs in WeChat DevTools and on devices; more templates and industry packs.
- **Later:** driven by issues. Feature requests are welcome in [Issues](../../issues).

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/CONVENTIONS.en.md](docs/CONVENTIONS.en.md), and follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Xiaoding Studio. Third-party libraries and their licenses are listed in each module's README.
