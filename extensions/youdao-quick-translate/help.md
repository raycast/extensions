**Requires a Youdao account and paid Text Translation API access.** Youdao currently offers CNY 50 in trial credit for new accounts. After the trial, standard Chinese–English translation is billed at CNY 48 per million characters on the pay-as-you-go plan. See [official pricing](https://ai.youdao.com/DOCSIRMA/html/trans/price/wbfy/index.html) for current terms and prepaid options.

1. Sign in to the [Youdao AI console](https://ai.youdao.com/console/) and create an application with the [Text Translation API](https://ai.youdao.com/DOCSIRMA/html/trans/api/wbfy/index.html) enabled.
2. Enter the application ID (应用 ID) as **AppKey** and the application secret (应用密钥) as **AppSecret**.
3. Optionally assign `yd` as the command alias under Settings → Shortcuts. Type `yd`, press Space, then type a word.

Queries are sent to Youdao after a 350 ms pause, including partial text. Requests may incur charges.
