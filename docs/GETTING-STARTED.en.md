# Getting started and acceptance

[简体中文](GETTING-STARTED.md)

Follow these three steps the first time you use the repository and, within ten minutes, you will have seen every project and run the whole acceptance suite. You need Node 22.13 or later; previewing mini programs on a real device also needs [WeChat DevTools](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html).

## 1. Take a look (web preview)

```bash
git clone <repository URL> && cd <directory>
bash scripts/preview.sh          # then open http://127.0.0.1:8080/
```

The home page lists every project. Web tools open and work right away, and their data stays in this computer's browser. Mini programs are approximately rendered in the browser by `tools/wx-preview` (run `cd tools/wx-preview && npm install` first); that is not a device. On a remote machine use SSH port forwarding instead of exposing the port.

## 2. Acceptance in one command

```bash
bash scripts/accept.sh                       # every project
bash scripts/accept.sh --only patrol-pwa     # just one
bash scripts/accept.sh --quick               # unit tests only, no browser
bash scripts/accept.sh --dry-run             # list what would run, run nothing
bash scripts/accept.sh --no-install          # if something is missing, say how to install it instead of downloading
```

The first run installs `playwright-core`, downloads Chromium (about 150 MB) if there is no browser, and fetches Noto Sans SC if there is no CJK font. To stay in control add `--no-install`, or set `WXP_CHROMIUM=/path/to/chrome`. Results go to `acceptance-report.md`; exit code 0 means everything passed.

| Project type | What is checked |
|---|---|
| Web tools (7) | Unit tests; browser end-to-end (opens, operates, imports and exports, every button has a click handler); light / dark / system theme at 390×844 phone and 1280×800 desktop, and the choice survives a reload |
| Mini programs (3) | Unit tests; every tappable element is clicked in `tools/wx-preview`, and a missing handler or error fails |
| Repository | Module rules, sanitize scan |

Timing problems that only show up on slow machines can be reproduced with `ACCEPT_CPU_THROTTLE=8 npm --prefix design-system run test:theme` (slows the page CPU 8x; the responsive check takes it too).

To run one kind only: a web tool's end-to-end test is `npm run test:e2e` in its own folder; the theme check is `npm --prefix design-system run test:theme`.

## 3. Mini programs: download, import, your AppID, run

1. **Download**: step 1 already cloned the repository; the mini programs are in `miniapp-toolbox/` and `cloudbase-miniapp-ai-starter/`. No `npm install` and no "Build npm" needed.
2. **Import**: WeChat DevTools → Import project → choose one of the folders (the one with `app.json`). The committed `project.config.json` has no AppID (no hard-coded guest id): enter your own in the import dialog, or pick "test account" to see the whole demo without one.
3. **Use your own AppID**: copy it from the WeChat MP console (Development → Development settings), then

   ```bash
   node scripts/set-appid.js <your AppID>            # use your own; changes all three mini programs
   node scripts/set-appid.js --reset                       # back to the empty repository default
   ```

   This edits only your local `project.config.json` and tells git to ignore the change, so your AppID is not committed. Reopen the project in DevTools afterwards.
4. **Run**: click "Compile". **Demo mode is the default**: all data is local sample data and CloudBase is never called. To use your own CloudBase, copy `config.example.js` to `config.js` and fill in your environment ID (`config.js` is in `.gitignore` and never committed). A test account does not support CloudBase, so this needs your own AppID.

## Phones and touch

Every web tool was checked on a phone (390×844) and a desktop (1280×800): the page never sways sideways, tab bars and navigation that do not fit can be swiped horizontally, and on phones buttons, tabs, selects and icon buttons have a tap area of at least 36 px. Run it with `npm --prefix design-system run test:responsive`; it is also part of `bash scripts/accept.sh`.

## Theme

Every web tool and the mini program demo follow the same rule: light / dark / system, **system by default**, the choice saved on this device; while on system, switching the OS between light and dark updates the page immediately. The theme button cycles through the three, with a monitor, sun and moon icon.

## What we borrowed

Methods only, no code copied. These projects are MIT-licensed (`awesome-cloudbase-examples` has no license file, so we only looked at how its docs are organized and took nothing from it).

| Project | Practice borrowed | How we use it |
|---|---|---|
| [tdesign-miniprogram](https://github.com/Tencent/tdesign-miniprogram) (MIT) | A three-step quick start in the README (install → declare → use), one table of develop / build / test commands, an example mini program that imports straight into DevTools with its AppID and plugin prerequisites stated, dark mode and theming documented on their own | The three-step structure and the checks table in this document; the import steps state the test account and demo mode; the theme rules get their own section |
| [ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) (MIT) | The CLI offers `--dry-run` to preview before acting; it does not install software for the user and says what is missing; design data is managed in tables with a status (active / supplemental / deprecated) | The acceptance script gained `--dry-run` and `--no-install`; it says how big a download is before fetching; design tokens stay generated from one place, `design-system/tokens.js` |

Not studied in depth yet: `vant-weapp` (project configuration) and `weapp-vite` (auto-import and tooling). Our mini programs have no npm dependencies and no build step, so neither applies right now; they are left for when we need them.
