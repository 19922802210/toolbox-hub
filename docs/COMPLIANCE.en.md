# Compliance

[简体中文](COMPLIANCE.md) | English

How the modules in this repository call AI, which quota they draw on, and what this project will not do. Rules change; **the official Tencent Cloud / WeChat documentation is always authoritative**. The date checked is at the end.

## 1. What this project will not do

- Provide an API gateway, reverse proxy or access-token forwarding.
- Repackage mini program AI quota as an externally callable API (for example an "OpenAI-compatible endpoint").
- Put real keys, AppIDs or environment IDs into code, docs or examples.
- Enable paid services, auto-renewal or pay-as-you-go overage on anyone's behalf.

Issues and pull requests asking for these will be closed.

## 2. Quota source rules of the Mini Program Growth Plan

Since 2026-12-24 the platform governs where calls against the gifted AI resource pack come from. The gifted tokens and image credits count only for three sources:

| Source | Notes |
|---|---|
| Mini program base library | `wx.cloud.extend.AI` on the client. Text needs base library 3.15.1+, images 3.17.4+ |
| Cloud functions / CloudBase Run invoked by the mini program | The AI request must be made **with the calling user's identity** (`cloud.createNewInstance({ user: { event, context } })` in `wx-server-sdk`, which needs 4.0.3-beta.2+ on the 4.x line). Without the user identity the call goes out as an administrator and is not treated as a mini program source |
| CloudBase console | Online debugging and similar |

Other sources (for example HTTP API calls with an API key, or the OpenAI SDK pointed at CloudBase) do not consume the gifted quota. They are billed against the CloudBase plan, or fail if the model is not enabled or the plan cannot cover it.

## 3. Models covered (as of the date checked)

| Phase | Dates | Text models | Image models |
|---|---|---|---|
| Phase 2 | 2026-07-01 to 2026-12-31 | hy4-flash, hy4, deepseek-v4.1-flash, deepseek-v4.1-flash-1017 | hy-image-v3.5-preview |
| Phase 3 | 2027-01-01 to 2027-06-30 | hy4-flash, hy4, deepseek-v4.1-flash-1214 | hy-image-v3.5 |

Also: deepseek-v4.1-flash and deepseek-v4.1-flash-1017 are scheduled to retire on 2027-01-22, and a single text request must stay under 50k input tokens or the platform pauses usage. The mini program modules keep the model list as dated configuration that switches automatically; see their READMEs.

> **The image model needs the repository owner's check before 2027-01-01.** The official Growth Plan page (checked on 2026-12-30) lists only `hy-image-v3.5` as the phase-3 image model; phase 2 is `hy-image-v3.5-preview`. This file used to list both for phase 3, which is now corrected. The usage guide still only documents how to call `hy-image-v3.5-preview` (`modelPath` and response shape), both mini programs and the phase-2 cloud functions still call it, and the image model is not part of the dated configuration. Whether `-preview` keeps using the free image quota in phase 3, and how to call `hy-image-v3.5`, can only be confirmed once the official docs are updated; when the image quota runs out, the CloudBase plan cannot cover image generation and calls fail. After confirming, change together: `services/ai-core.js` (`IMAGE_MODEL`) and `scripts/check.js` (allow-list) in both mini programs, and `miniapp-toolbox/scripts/cloud-shared/models.js` (then run `node scripts/sync-cloud-shared.js`).

## 4. How each module calls AI

| Module | AI calls | Quota |
|---|---|---|
| All-in-One Toolbox, CloudBase AI Starter | `wx.cloud.extend.AI` in the mini program; the optional phase-2 cloud functions call with the user's identity | The Growth Plan quota / plan of your own environment |
| AI Chat Workbench (web) | The browser calls the endpoint you enter in settings; the key stays in your browser | Unrelated to the Growth Plan; billed by that provider |
| Other web modules | No AI calls | — |

## 5. Check before you publish

- The mini program's service category, entity qualification (individual accounts cannot use some AI categories), content safety review and generative-AI filing requirements;
- Your CloudBase plan and resource points, and whether any pay-as-you-go billing you do not want is switched on;
- Privacy policy and user notices.

## References

- [Mini Program Growth Plan](https://docs.cloudbase.net/ai/ai-inspire-plan)
- [Growth Plan usage guide](https://docs.cloudbase.net/ai/ai-inspire-plan-guide)
- [`wx.cloud.extend.AI` in mini programs](https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/extend/ai/client.html)
- [`cloud.ai` in cloud functions](https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/extend/ai/server.html)
- [Retired models](https://docs.cloudbase.net/ai/deprecated-models)

Checked on 2026-12-30. This page paraphrases the official documentation; where they differ, the official docs win.
