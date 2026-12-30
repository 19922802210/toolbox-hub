# 安全策略 / Security Policy

## 报告漏洞

请**不要**在公开的 Issue 里描述安全漏洞。

1. 在仓库页面打开 **Security → Report a vulnerability**（GitHub 私密漏洞报告），写明受影响的模块、复现步骤和可能的影响。
2. 如果该入口不可用，请通过 GitHub 私信联系维护者，只说明「有安全问题需要私下沟通」，细节等建立私密渠道后再发。

我们会在 7 天内回复，确认问题后尽快修复，并在修复发布后致谢（如果你愿意署名）。

## 支持范围

只维护 `main` 分支的最新代码。

## 本项目的安全边界

- 仓库里不存放任何密钥。网页模块里你填写的接口地址与 Key 只保存在你自己的浏览器（localStorage），只发往你填写的地址。
- 小程序只调用你自己的云开发环境；需要云函数的功能以调用者身份发起请求，云函数不开启 HTTP 访问。
- 本项目不提供 API 网关、反向代理或 token 转发。
- 网页模块会对用户输入做转义后再显示，并通过 Content-Security-Policy 禁止加载外部脚本。发现 XSS 或数据泄露风险，欢迎私下报告。

---

## English

Please do **not** report vulnerabilities in public issues. Use **Security → Report a vulnerability** (GitHub private vulnerability reporting) with the affected module, reproduction steps and impact. If that is unavailable, message a maintainer on GitHub and ask for a private channel before sharing details. We aim to respond within 7 days. Only the latest `main` branch is supported.

The repository contains no secrets. Endpoints and keys entered in web modules are stored only in your browser and sent only to the endpoint you entered. The mini programs call only your own CloudBase environment, cloud functions run with the caller's identity and have HTTP access disabled, and the project provides no gateway, reverse proxy or token forwarding.
