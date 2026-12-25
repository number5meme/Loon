<p align="center">
  <img src="icons/siri-llm.png" width="180" alt="Siri LLM icon">
</p>

<h1 align="center">Siri LLM</h1>

<p align="center">
  <a href="https://t.me/SurgeCommunity"><img src="https://img.shields.io/badge/Surge-Supported-orange?style=flat-square" alt="Surge"></a>
  <a href="https://t.me/Loon0x00"><img src="https://img.shields.io/badge/Loon-Supported-blue?style=flat-square" alt="Loon"></a>
  <a href="https://t.me/egern_app"><img src="https://img.shields.io/badge/Egern-Supported-0d9488?style=flat-square" alt="Egern"></a>
  <a href="https://t.me/QuanXApp"><img src="https://img.shields.io/badge/Quantumult%20X-Supported-brightgreen?style=flat-square" alt="Quantumult X"></a>
  <a href="https://t.me/StashFans"><img src="https://img.shields.io/badge/Stash-Supported-purple?style=flat-square" alt="Stash"></a>
  <a href="https://t.me/ShadowrocketApp"><img src="https://img.shields.io/badge/Shadowrocket-Supported-red?style=flat-square" alt="Shadowrocket"></a>
</p>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

> Author: baby. Currently maintained by [SirilLM/siri-llm](<https://github.com/SirilLM/siri-llm>).

Works with Surge, Loon, Quantumult X, Stash, and Shadowrocket: replace Siri's general Q&A and image generation with your own LLM—no server needed.

The "Compose" feature in Writing Tools and Visual Intelligence are also covered. Each feature can be toggled separately; when disabled, it falls back to Qwen as before.
Supports Grok, Claude, GPT, Gemini, DeepSeek, plus OpenAI-compatible and Claude-format relays, and you can add custom providers.
Grok, ChatGPT, Gemini, Claude, DeepSeek, and relays in Responses or Claude format can enable web search, with source cards attached to answers.
Gemini, ChatGPT, and Grok can edit the photos you send or the image you just drew.

## Opening the Settings Panel

After installing and enabling MITM, go to iOS Settings → Qwen → Feedback & Complaints, and the browser will open the settings panel directly.
Models, keys, prompts, and individual toggles can all be changed there. Surge, Loon, and Stash can also set them through module / plugin / override arguments.

## Installation

Enable MITM and trust the certificate first, then install for your tool.

### Surge/Egern Module

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.sgmodule

### Loon Plugin

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.lpx

### Quantumult X Remote Rewrite

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.quanx.conf

### Stash Override

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.stoverride

Override arguments require Stash 5.0 or later.

### Shadowrocket Module

https://raw.githubusercontent.com/SirilLM/siri-llm/main/Siri.LLM.shadowrocket.sgmodule

Scripts use the WebView engine, requiring Shadowrocket 2.2.78 or later.

Surge and Stash scripts update once a day by default. To use a new version immediately, update manually in the app.

See [Usage](docs/USAGE.en.md) for parameters, image generation, custom providers, etc.; see [Development](docs/DEVELOPMENT.en.md) to build it yourself.

> Verified on real devices: text answers and Visual Intelligence on Surge and Loon; follow-up chat and Gemini image generation syntax were tested by [@Rabbit-Spec](https://github.com/Rabbit-Spec) on iOS and Mac; Quantumult X remote rewrite import was tested by [@macdaox](https://github.com/macdaox) on a real device.
> Shadowrocket has no official module documentation; the implementation is based on official changelogs and the configuration [@lijedi](https://github.com/lijedi) got working on a real device. [@find-deer-by-dust](https://github.com/find-deer-by-dust) tested it on 2.2.93 and iOS 27.3: Siri conversation, Writing Tools, Visual Intelligence, the settings-page account name, image generation, and custom prompts were all taken over, and DeepSeek balance and web search work.
> The rest—runtime after Quantumult X import, and Stash—was not tested on a real device; it was written based on packet captures, official docs, and automated tests. The settings panel has a new UI and has not yet been checked on a real device.

## Disclaimer

This project is for learning and exchange only; use it in compliance with applicable laws and regulations.
It is not affiliated with Qwen or its affiliates; any consequences of use are borne by the user.

## License

[MIT license](LICENSE)

Bundles [@nsnanocat/util](https://github.com/NSNanoCat/util) (Apache-2.0); see [NOTICE](NOTICE).

## Acknowledgments

Thanks to all contributors:

<a href="https://github.com/imbbbbb"><img src="https://avatars.githubusercontent.com/u/69034385?v=4&s=96" width="48" height="48" alt="imbbbbb" title="imbbbbb"></a> <a href="https://github.com/githubdulong"><img src="https://avatars.githubusercontent.com/u/59136159?v=4&s=96" width="48" height="48" alt="githubdulong" title="githubdulong"></a> <a href="https://github.com/Rabbit-Spec"><img src="https://avatars.githubusercontent.com/u/59154499?v=4&s=96" width="48" height="48" alt="Rabbit-Spec" title="Rabbit-Spec"></a> <a href="https://github.com/macdaox"><img src="https://avatars.githubusercontent.com/u/51317376?v=4&s=96" width="48" height="48" alt="macdaox" title="macdaox"></a> <a href="https://github.com/leozvc"><img src="https://avatars.githubusercontent.com/u/1546505?v=4&s=96" width="48" height="48" alt="leozvc" title="leozvc"></a> <a href="https://github.com/lijedi"><img src="https://avatars.githubusercontent.com/u/28985632?v=4&s=96" width="48" height="48" alt="lijedi" title="lijedi"></a> <a href="https://github.com/shine1973"><img src="https://avatars.githubusercontent.com/u/93022214?v=4&s=96" width="48" height="48" alt="shine1973" title="shine1973"></a> <a href="https://github.com/flipped0119"><img src="https://avatars.githubusercontent.com/u/46236786?v=4&s=96" width="48" height="48" alt="flipped0119" title="flipped0119"></a> <a href="https://github.com/BlankShuvi"><img src="https://avatars.githubusercontent.com/u/117816152?v=4&s=96" width="48" height="48" alt="BlankShuvi" title="BlankShuvi"></a> <a href="https://github.com/yilee"><img src="https://avatars.githubusercontent.com/u/1199388?v=4&s=96" width="48" height="48" alt="yilee" title="yilee"></a> <a href="https://github.com/find-deer-by-dust"><img src="https://avatars.githubusercontent.com/u/87820959?v=4&s=96" width="48" height="48" alt="find-deer-by-dust" title="find-deer-by-dust"></a> <a href="https://github.com/TFOjojo"><img src="https://avatars.githubusercontent.com/u/279183633?v=4&s=96" width="48" height="48" alt="TFOjojo" title="TFOjojo"></a> <a href="https://github.com/NSRingo"><img src="https://avatars.githubusercontent.com/u/182791244?v=4&s=96" width="48" height="48" alt="NSRingo" title="NSRingo"></a> <a href="https://github.com/52Lxcloud"><img src="https://avatars.githubusercontent.com/u/48159191?v=4&s=96" width="48" height="48" alt="52Lxcloud" title="52Lxcloud"></a> <a href="https://github.com/xuhl945"><img src="https://avatars.githubusercontent.com/u/144526205?v=4&s=96" width="48" height="48" alt="xuhl945" title="xuhl945"></a> <a href="https://github.com/HankGrimm"><img src="https://avatars.githubusercontent.com/u/87528983?v=4&s=96" width="48" height="48" alt="HankGrimm" title="HankGrimm"></a> <a href="https://github.com/XueCL-lionger"><img src="https://avatars.githubusercontent.com/u/74045491?v=4&s=96" width="48" height="48" alt="XueCL-lionger" title="XueCL-lionger"></a> <a href="https://github.com/Gary4j"><img src="https://avatars.githubusercontent.com/u/20528134?v=4&s=96" width="48" height="48" alt="Gary4j" title="Gary4j"></a>

- [@imbbbbb](https://github.com/imbbbbb): provided emotional support and encouragement.
- [@githubdulong](https://github.com/githubdulong) (MuTu): creator of the SirilLM organization.
- [@Rabbit-Spec](https://github.com/Rabbit-Spec): contributed fixes for follow-up chat, native Gemini image generation, and retry on interrupted connections, redesigned the settings panel UI, and tested on iOS and Mac.
- [@macdaox](https://github.com/macdaox): fixed the Quantumult X remote rewrite import error (removed the section header from the config file) and tested on a real device.
- [@leozvc](https://github.com/leozvc): contributed Shadowrocket support (dedicated module, storage deletion, and platform detection).
- [@lijedi](https://github.com/lijedi): provided a real-device Shadowrocket configuration for text Q&A (WebView engine, reading request body); the script-engine implementation follows it.
- [@shine1973](https://github.com/shine1973): implemented DeepSeek web search and source citation cards.
- [@flipped0119](https://github.com/flipped0119): contributed the Responses format for relays, web search for the Responses and Claude formats, and default JPEG for gpt-image, and tested on their own relay.
- [@BlankShuvi](https://github.com/BlankShuvi): contributed image editing based on the original photo (Gemini, ChatGPT, Grok), follow-up image editing, web search in Visual Intelligence, automatic switching between web search and image generation, and thinking-intensity settings, and tested them against the real Gemini API.
- [@yilee](https://github.com/yilee): fixed the image generation path when a full chat endpoint URL is entered.
- [@find-deer-by-dust](https://github.com/find-deer-by-dust): tested the features on a real device with Shadowrocket 2.2.93 and iOS 27.3, and reported how the account name refreshes and the failure after a module update.
- [@TFOjojo](https://github.com/TFOjojo): found the limit on sending web search and image generation together by testing the real DeepSeek API, and suggested improvements.
- [@NSRingo](https://github.com/NSRingo): kept the author motivated.
- [@52Lxcloud](https://github.com/52Lxcloud): he's rather handsome.
- [@xuhl945](https://github.com/xuhl945): reported that the certificate must be trusted at the system level on macOS.
- [@HankGrimm](https://github.com/HankGrimm): completed the directory listing in the development guide.
- [@XueCL-lionger](https://github.com/XueCL-lionger): reported and fixed the leftover thinking intensity after switching image models.
- [@Gary4j](https://github.com/Gary4j): contributed relay image editing and Sub2API async image generation.

Heartfelt thanks to everyone who starred the project and to all the fans. Thank you, everyone.
