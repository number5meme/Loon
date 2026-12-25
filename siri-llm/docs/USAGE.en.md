# Usage

<p align="center"><a href="USAGE.md">简体中文</a> · <strong>English</strong></p>

For Surge, Loon, Quantumult X, Stash, and Shadowrocket: replace Siri's general Q&A and image generation (normally sent to Qwen) with your own LLM. **No server required.**

Supports Grok, Claude, GPT, Gemini, DeepSeek, and any OpenAI-compatible or Claude-format relay. You can also add any number of [custom providers](#custom-providers) in the settings panel (OpenAI-compatible, OpenAI Responses, Claude format, Azure OpenAI; common services include templates, so you do not need to look up endpoints). API keys and model names can be set in module arguments, or changed and tested in the [settings panel](#settings-panel) opened in a mobile browser; check the Surge panel for status. The script is based on [util](https://github.com/NSNanoCat/util) (`fetch` / `done` / `Storage` / `Console` / `time`).

## How It Works

The module intercepts four kinds of requests, all handled locally on the phone:

| Intercepted request | What it does |
| --- | --- |
| `prod-yabuli.qianwen.com/v1/sessions/responses`, plus `prod-yabuli.qianwen.com/v1/sessions/<session>/responses` for follow-ups (Siri conversation, Writing Tools, Visual Intelligence) | Calls your configured model, then returns the complete result to Siri in Qwen's format; if the model decides to generate an image, calls the image API |
| `oauth2-open.qianwen.com/gateway/oauth2/me` (account info) | Replaces the normally displayed phone number with the current model name and balance |
| `yabuli-sh-prod.oss-cn-shanghai.aliyuncs.com/…/siri-llm/…` (images) | When Siri fetches an image we generated, returns the copy stored locally in Surge without accessing the internet |
| `oauth2-open.qianwen.com/gateway/oauth/banned` ("Feedback & Complaints" in Settings) and `oauth2-open.qianwen.com/siri-llm/…` (settings panel) | Jumps directly to the settings panel and serves the panel page and APIs locally |

- Conversation requests are no longer sent to Qwen.
- The first address carries three request types: Siri conversation, "Compose" in Writing Tools, and camera Visual Intelligence. The module distinguishes them by User-Agent, and each can be toggled independently; see [Takeover Switches](#takeover-switches), [Compose](#compose-writing-tools), and [Visual Intelligence](#visual-intelligence).
- Follow-up questions in Siri go to the address with the session number; the module handles that as well, see [Follow-up Questions](#follow-up-questions).
- Unrecognized requests (wrong format, no messages) are passed through unchanged, with a Surge notification saying the request was handed to Qwen; see [Notifications](#notifications).
- If configuration is incomplete or the model returns an error, the reason is shown line by line in Siri's answer.
- Leading thinking content (`<think>…</think>`; some reasoning models or relays put thinking in the body) is removed automatically and will not be read aloud by Siri. Only at the beginning: sentences mentioning the tag in the middle are untouched.

## Installation

First make sure Surge has MITM enabled and the certificate trusted, and that Siri's traffic goes through Surge.

Apple Intelligence in mainland China supports only English and Simplified Chinese; set the device language and the Siri language to the same one, see [Apple's note](https://support.apple.com/en-us/127035). The system decides this; the module has no control over it.

Install the module in Surge (see [README](../README.en.md#installation) for the link); the script downloads automatically. Scripts update once a day by default; to use a new version immediately, update the module manually in Surge.

For building it yourself or placing scripts in a local config directory, see [Development](DEVELOPMENT.en.md#self-hosting-scripts).

## Loon, Quantumult X, Stash, Shadowrocket

These tools each have a config file; links are in the [README](../README.en.md#installation). Scripts and features are the same as Surge; the rest of this document uses Surge as the example—replace "module arguments", "Surge panel", and "Surge logs" with the equivalent term for your tool. Differences:

| Tool | Arguments | Status |
| --- | --- | --- |
| Surge | Module arguments | Surge panel |
| Loon | Plugin arguments, same syntax as below | Overview page of settings panel |
| Quantumult X | None; settings panel only | Overview page of settings panel |
| Stash | Override arguments (Stash 5.0+), edit in "Arguments" on the override details page, then tap "Save & Apply" | Home screen tile; tap to open settings panel |
| Shadowrocket | None; settings panel only | Overview page of settings panel |

- Scripts must use URLs: Loon, Quantumult X, and Stash cannot use a local config directory like Surge; install Shadowrocket from URLs as well.
- Stash override arguments: the four takeover switches are switches; provider, relay format, and log level are select lists; the rest are text fields. Override arguments require Stash 5.0+.
- In the settings panel, "Restore module arguments" is called "Restore plugin arguments" in Loon, "Restore override arguments" in Stash, and "Restore defaults" in Quantumult X and Shadowrocket.
- For Shadowrocket, install the dedicated `Siri.LLM.shadowrocket.sgmodule`, not the Surge one. It requires 2.2.78 or later, and scripts run in its WebView engine. `Policy` has not been verified on Shadowrocket; leaving it empty is recommended.
- If Shadowrocket stops intercepting after a module update, create the HTTPS decryption certificate again to recover.
- Quantumult X scripts cannot pass requests through unchanged: when a takeover switch is off or a request is unrecognized, the script re-sends the original request to Qwen itself and returns Qwen's answer.

## macOS

It also works on a Mac, with the same installation steps. Two differences:

- **Opening the settings panel**: a Mac has no "Settings → Qwen → Feedback & Complaints" entry; open `https://oauth2-open.qianwen.com/gateway/oauth/banned` in a browser instead.
- **The certificate must be trusted at the system level**: if it is trusted only in the login keychain (user-level trust), Siri reports "千问不可用" (Qwen unavailable) and the panel's request count stays at 0. According to the feedback, the requests to Qwen are actually sent by the system extension `BlackPowderInferenceExtension`, which runs as the system account `_modelmanagerd` (not the logged-in user) and ignores user-level trust.

Set system-level trust from the command line (an administrator password is required, and a confirmation dialog may appear):

```bash
security find-certificate -c "certificate name" -p ~/Library/Keychains/login.keychain-db > ~/ca.pem
sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ~/ca.pem
security dump-trust-settings -d
```

- The certificate name is the one shown in Keychain Access; certificates generated by Shadowrocket start with `Shadowrocket`.
- The trust is set once the last command lists the certificate.
- According to the feedback, choosing "Always Trust" in Keychain Access for the same certificate in the System keychain did not take effect (it still wrote user-level trust), so use the command line.
- System-level trust applies to every account and system component on this Mac. When you no longer need it, revoke it with `sudo security remove-trusted-cert -d ~/ca.pem`.
- After regenerating the certificate, repeat the steps.
- This was encountered and resolved with Shadowrocket for Mac (version 2.2.93, macOS 27.3); other tools' Mac versions are unverified. If they also report "千问不可用", first check that the certificate is trusted at the system level.

## Module Arguments

After installation, tap "Arguments" in Surge's module. To change the model, edit `Provider` (and the corresponding model name).
These arguments can also be changed in the [settings panel](#settings-panel); items saved in the panel take precedence over values set here.

| Argument | Description |
| --- | --- |
| `Provider` | Which provider to use: `grok` / `claude` / `openai` / `gemini` / `deepseek` / `relay` |
| `GrokKey`, `GrokModel` | Grok API key and model name |
| `ClaudeKey`, `ClaudeModel` | Claude API key and model name |
| `OpenAIKey`, `OpenAIModel` | GPT API key and model name |
| `GeminiKey`, `GeminiModel` | Gemini API key and model name |
| `DeepSeekKey`, `DeepSeekModel` | DeepSeek API key and model name |
| `RelayURL`, `RelayKey`, `RelayModel`, `RelayFormat` | General relay: URL, key, model name, and format (`openai`, `responses`, or `anthropic`) |
| `ThinkingLevel` | Chat thinking intensity: leave empty for the built-in auto strategy; accepts model-specific levels or custom text (the settings panel dynamically switches between dropdown options and a free-text input per selected model) |
| `WebSearch` | Web search: `0` (off) by default; set to `1` to enable. Supports built-in Grok / Claude / ChatGPT / Gemini / DeepSeek (`deepseek-flash`), plus Responses and Claude format relays/custom providers, for Siri conversation and Visual Intelligence; see [Web Search](#web-search) |
| `ImageProvider`, `ImageModel`, `ImageThinkingLevel` | Image provider (`grok` / `openai` / `gemini` / `relay`; leave empty to disable image generation), model name, and image thinking intensity (leave empty for auto; Gemini Nano Banana defaults to `minimal`) |
| `SystemPrompt` | System prompt; leave empty for the built-in one |
| `ComposePrompt` | Prompt for Compose (Writing Tools "Compose"); leave empty for the built-in one |
| `VisionPrompt` | Prompt for Visual Intelligence (camera recognition); leave empty for the built-in one |
| `MaxTokens` | Maximum tokens for an answer; leave empty to let the provider decide (Claude defaults to 16000: it thinks first and thinking also consumes this budget, so too small a value can squeeze out the answer) |
| `Timeout` | Maximum wait in seconds, from 10 to 110, default 60. If the connection is closed by the peer (EOF, connection reset, etc.), it retries once if at least 10 seconds remain; if upstream returns 503 (model too busy), it retries after 1 second under the same condition. Timeouts and other errors are not retried |
| `Policy` | Which policy group to use for model requests; leave empty to select automatically by rules |
| `AccountText` | Text shown for the account name on the settings page, see below |
| `EnableChat`, `EnableCompose`, `EnableVision`, `EnableAccount` | Takeover switches: Siri conversation, Writing Tools, Visual Intelligence, and settings-page account name. Default `1` (on); set to `0` to pass through to Qwen. See [Takeover Switches](#takeover-switches) |
| `LogLevel` | Log level, default `WARN` |

- **The API key must be a developer-platform API key.** Web subscription logins for Claude or ChatGPT do not work.
- Default model names are only references; change them to names your account can use.
- Four built-in presets add a default thinking parameter to conversation requests when `ThinkingLevel` is left empty (and can be overridden per model via "Thinking intensity" in the settings panel): Grok (via the Responses API) `grok-4.3` through `grok-4.7` default to `reasoning: {"effort": "low"}` (the default strength takes ten-plus seconds or longer); Gemini 3 / 4 non-`lite` models (such as `gemini-4-neon`) default to `generationConfig.thinkingConfig.thinkingLevel: "LOW"` (default `HIGH` / `MEDIUM` often exceeds Siri and Visual Intelligence non-streaming timeouts; `flash-lite` keeps its default `minimal`); DeepSeek defaults to `thinking: {"type": "disabled"}` (thinking is on by default, and requests with tools must return all historical thinking content or they get a 400; turning it off behaves like the original `deepseek-chat`); ChatGPT's default model `gpt-6-luna` defaults to `reasoning: {"effort": "low"}` (the official default `medium` is slow without streaming; pick a level under "Thinking intensity" for deeper reasoning), and other models such as `gpt-6.2-sol` send nothing. For any other parameters, use a custom provider's "Extra request body arguments".
- Do not use English double quotes in module argument text. Characters such as `& = % +` are safe. (Writing system prompts in the settings panel has no such restriction.)
- Relay URLs should end at `/v1`; if only a domain is given, `/v1` is appended automatically. A complete endpoint URL also works.
- If the relay is self-hosted and does not need a key, `RelayKey` can be empty.
- To use services beyond the built-ins, or several relays at once, add [custom providers](#custom-providers) in the settings panel. They exist only in the panel and have no corresponding module arguments.

### Providers Not Preset by the Module: Use `relay`

These are all OpenAI-compatible APIs. Set `Provider` to `relay`, and fill in the URL and model name according to each provider's documentation (official docs take precedence):

| Provider | Common endpoint |
| --- | --- |
| Qwen (DashScope) | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| Kimi | `https://api.moonshot.cn/v1` |
| Zhipu GLM | `https://open.bigmodel.cn/api/paas/v4` |
| OpenRouter | `https://openrouter.ai/api/v1` |
| Groq | `https://api.groq.com/openai/v1` |
| Mistral | `https://api.mistral.ai/v1` |
| SiliconFlow | `https://api.siliconflow.cn/v1` |
| Volcengine Ark (Doubao) | `https://ark.cn-beijing.volces.com/api/v3` |
| Local Ollama | `http://<your-computer-LAN-address>:11434/v1` |

## Custom Providers

When the built-in providers are not enough, add your own in the settings panel, up to 20: "Model" page → provider dropdown → last item "+ Add provider…" → choose a template → fill in model and key → "Save". Each provider has its own name, URL, key, and model, and can be switched from the dropdown at any time.

**Four interface formats are supported:**

| Format | Request goes to | Authentication |
| --- | --- | --- |
| OpenAI-compatible | `{url}/chat/completions` | `Authorization: Bearer <key>` |
| OpenAI Responses | `{url}/responses`; `store` is always `false`, so the provider does not save conversations for you | Same as above |
| Claude format | `{url}/messages` | Sends both `x-api-key` and `Authorization` (relays differ in what they expect) |
| Azure OpenAI | `{resource-url}/openai/deployments/{deployment}/chat/completions?api-version=…` | `api-key` |

- **URL**: for OpenAI-compatible, Responses, and Claude formats, write the URL up to `/v1`; if only a domain is given, `/v1` is appended automatically. A complete endpoint URL also works. For Azure, use the resource URL (`https://<resource>.openai.azure.com`), optionally followed by `?api-version=…`; without it, `2024-10-21` is used. The model field holds the deployment name.
- **Key** may be empty (self-hosted services may not need one). As with built-in providers, saved keys are never sent back to the page.
- **Templates** (one tap fills in name, format, and URL; you still fill model and key): OpenRouter, SiliconFlow, Qwen (DashScope), Kimi, Zhipu GLM, Volcengine Ark (Doubao), MiniMax (Claude format), Mistral, Groq, Together AI, Fireworks AI, Cerebras, NVIDIA NIM, Hugging Face, ModelScope, local Ollama and LM Studio (replace the URL with your computer's LAN address), plus four blank formats. URLs come from official docs and public data on models.dev.
- **Advanced options** (open "Advanced options", collapsed by default):
  - **Vision capability**: auto (assume it can see images), can see images, cannot see images. With "cannot see images", images are not sent to the model, and Visual Intelligence says so directly.
  - **User-Agent**: some relays only accept certain client User-Agents; replace the default (`SiriLLM/1.0 (Surge)`) here.
  - **Extra request headers**: one "name: value" per line; values must be ASCII/English. OpenRouter, for example, can use `HTTP-Referer` and `X-Title`. Authentication headers set here take precedence over those added by the script.
  - **Extra request body arguments**: a JSON object merged into every request; on conflict, values here win. To disable thinking or adjust reasoning strength for a reasoning model, this is usually where a parameter goes (e.g. `{"enable_thinking": false}`). Check the provider's docs for the exact syntax; the script does not guess.
  - **Length field** (OpenAI-compatible and Azure): when "max answer length" is set, whether to use `max_tokens` or `max_completion_tokens` (GPT-5 and o-series need the latter).
- **Choosing a model**: when requesting a model list, embedding, reranking, speech, and image/video generation models—names that do not look like chat models—are hidden by default; the last list row "Show N more" expands them. When choosing image models, nothing is hidden. Azure cannot list deployments, so there is no "Choose".
- **Image generation**: custom providers with OpenAI-compatible and Responses formats can also generate images (they appear in the image provider dropdown); they use their own URL, key, User-Agent, and headers, with the model name filled in the image section.
- **Delete**: "Delete this provider" at the bottom of the provider card, like other changes, only takes effect after "Save" (its settings and key are removed together); conversations and image generation using it fall back to Grok / no image generation.
- "Restore module arguments" does not delete custom providers (they are not changes to module arguments, and there are no module arguments to restore).
- If a provider says there is a problem with the image (e.g. `unknown variant image_url`), the failure message adds a line saying this model may not support images.

## Takeover Switches

Qwen receives more than Siri requests. Different iOS features identify themselves in the User-Agent; packet captures show three types:

| Feature | User-Agent starts with | Argument | On (default) | Off |
| --- | --- | --- | --- | --- |
| Visual Intelligence (camera recognition) | `VisualIntelligence` | `EnableVision` | Recognize images with your model; the model must support vision | Pass through to Qwen |
| Writing Tools "Compose" | `WritingTools` | `EnableCompose` | Write with your model and provide three refinement suggestions | Pass through to Qwen |
| Siri conversation | `Siri` | `EnableChat` | Answer with your model, with image generation | Pass through to Qwen |
| Settings-page account name | Not a model request; Qwen account info API | `EnableAccount` | Show "model · balance" | Show the original Qwen account |

- Matching is by User-Agent prefix; version numbers do not matter. If that fails, the request body's `response_configuration_group_id` (`siri.…`, `compose_…`, `siri.visualIntelligence…`) is checked. If neither matches, it is treated as Siri conversation.
- All are on by default. Only `0` turns a switch off; empty or any other value counts as on.
- For disabled features, requests go through to Qwen unchanged, with no notification (that is your choice). The settings panel's "Recent requests" records a "Passed through" entry, and "Data" also counts passed-through requests.
- The easiest place to change these is the "Takeover" page in the [settings panel](#settings-panel): each item explains what it does, what on/off means, and how it is identified; the current-status sentence is highlighted.

## Image Generation

Only enabled when `ImageProvider` is set. Flow:

1. Conversation requests include a `generate_image` tool, and the model decides whether the user wants an image. For normal questions the model does not call it and answers as usual.
2. When the model calls the tool, it provides an English image description and a Chinese caption; the script uses the description to call the image API.
3. The returned image (base64 or download URL) is stored in Surge's local storage, and Siri receives an address under a Qwen image host. When Siri fetches it, the module's image script returns it directly.
4. The event format Siri receives matches Qwen's real image response: first a series of `image_generator_call` progress events, then a message with the image and caption.

| `ImageProvider` | Default model | Key used |
| --- | --- | --- |
| `grok` | `grok-imagine-image-2.0` | `GrokKey` |
| `openai` | `gpt-image-2.6-flare` (automatically requests JPEG for smaller size) | `OpenAIKey` |
| `gemini` | `gemini-nano-banana-3` | `GeminiKey` |
| `relay` | Must set `ImageModel` | `RelayKey`; URL uses `RelayURL` |

- Gemini image generation uses native `:generateContent` and requires a paid key. The Imagen series has been discontinued; setting it shows a message directly.
- Iterative image editing (img2img, background swap, style transfer): when photos are attached in Siri (or in a follow-up of a photo or image-generation session) and the user asks to edit them, up to 4 photos from the latest photo message—or the previously generated local image—are sent to the image API. Supported on **Gemini** (native `:generateContent` with `inlineData`), **ChatGPT** (`api.openai.com` JSON `/images/edits`), and **Grok** (`api.x.ai` JSON `/images/edits`). If a relay or custom provider supports OpenAI's JSON `/images/edits`, turn on "Relay image editing" under "Model → Image" in the settings panel and save. Once on, reference photos are sent to that address, so only enable it for services you trust. Only one address is remembered (`ImageEditURL`); after changing the address, turn it on again. Relays that have not been enabled cannot edit: an edit request gets a clear error message, while a question that only has photos attached is still drawn from the text as before.
- If a custom provider or relay URL is `generativelanguage.googleapis.com`, image generation also uses Gemini's native API; other URLs use OpenAI-style `/images/generations` (models starting with `gpt-image` automatically request JPEG to avoid large images exceeding local storage limits; if the upstream rejects the parameter with 400, the module retries once without it).
- The conversation model must support tool calling (official APIs of these providers do; for relays it depends on the model behind them). If unsupported, the script removes tools and tries again; then it can only chat, not generate images.
- Built-in ChatGPT uses the OpenAI Responses API directly, so models such as `gpt-6-luna` and `gpt-6.2-sol` can use image generation and web search directly; when using `gpt-6.2-sol` through a relay or custom provider, choose OpenAI Responses format.
- Claude and DeepSeek cannot generate images themselves; you can chat with them and use another provider for images.
- For DeepSeek, built-in Gemini (native Google Search), or Gemini through a Claude-format relay, a single request cannot carry both search and drawing tools; when [Web Search](#web-search) is enabled, the model automatically decides on the first turn whether to draw/edit directly or switch to server-side web search. Built-in ChatGPT / Grok (Responses format) and Claude models can carry both in the same request.
- Up to 5 recent images are kept locally (about 18 MB total), and each image must be under 9 MB.
- Image generation is slower than chat; set `Timeout` to 60 seconds or more. Chat and image generation share this time budget; generation plus download must fit within it.
**Async image generation (optional)**

Under "Model → Image" in the settings panel, pick a relay or custom provider. The default is synchronous. Once you have confirmed the gateway has [Sub2API async tasks](https://github.com/Wei-Shaw/sub2api/blob/main/docs/ASYNC_IMAGE_TASKS.md) turned on, choose "Async · Sub2API" and save. The protocol setting is shared by the relay and custom providers. You can tap "Generate a test image" first; it really submits one image job.

- Auto polling can be 10, 20 (default), or 40 seconds, or "Submit only". It polls about every 2 seconds and still stays within this request's overall time limit. "Submit only" suits devices where Siri waits only briefly.
- After a successful submit, the task ID is saved first. Later, say "查看刚才的图片" (show the image from just now) to Siri to fetch the latest task for the current service, or reopen the panel and fetch a specific task by time under "Model → Image". Fetching never regenerates the image. Download links returned by the server may expire even while the task is still valid.
- Up to 5 task records are kept on the device and ignored after 24 hours. Only tasks matching the current provider, API root URL, and protocol are shown. Task records do not store keys, prompts, images, or signed links. After changing the key, earlier tasks may no longer be fetchable.
- A submit that never returned a task ID cannot be recovered. It is not retried automatically and does not fall back to the synchronous API, to avoid being billed twice. The async protocol does not change reference-photo permissions.

- To let Surge intercept image requests, the module adds `yabuli-sh-prod.oss-cn-shanghai.aliyuncs.com` to MITM hostnames. Real Qwen image paths are different and are not intercepted.

### Video

Not supported, and no need: Qwen itself cannot generate video. Captured answers contain only text, and `server_tools` in requests has only image, file, and browser types. The built-in prompt tells the model to answer normally: explain that video cannot be generated and provide a prompt that can be used with a video tool.

## Web Search

Off by default. Set `WebSearch` to `1`, or turn on "Web search" on the "Model" page in the settings panel, and Siri conversation, Visual Intelligence, and the panel's "Test connection" will search the web first when needed before answering.

- Supported configurations:
  - **OpenAI / Grok Responses format** (built-in ChatGPT, built-in Grok, relay set to `responses`, or a custom provider set to OpenAI Responses): automatically includes `{"type": "web_search"}`, and can be used together with image generation.
  - **Native Gemini format** (built-in Gemini via `:generateContent`): automatically includes `{"google_search": {}}`, with the model automatically switching between web search and image generation.
  - **Claude format** (built-in Claude, relay set to `anthropic`, or a custom provider set to Claude format): automatically includes `web_search_20250305`. Claude models can use both in one request; if Gemini is called in Claude format through a compatible relay (mapped to Google Search), the model automatically switches between web search and image generation.
  - **DeepSeek's `deepseek-flash`**: includes the two tools `deepseek_web_search` and `deepseek_read_url`, with thinking disabled, with the model automatically switching between web search and image generation (see [Known Limitations](#known-limitations) for upstream details).
- Source cards are appended below the answer. The module converts each provider's citations (`message.annotations`, Responses `annotations`, xAI top-level `citations`, Gemini `groundingMetadata.groundingChunks`, Anthropic `citations`, and `web_search_tool_result`) into Qwen's `url_citation`: duplicate URLs are kept once, only http(s) links are accepted, up to 20 entries.
- Used for Siri conversation, Visual Intelligence (and panel tests); Writing Tools does not search.
- When the upstream rejects tools, the module drops them step by step and retries: if both web search and image generation are on, it first drops only web search (image generation stays; that answer is not web-searched), and only drops everything if still rejected (chat only). This also handles admins disabling web search on Claude, with an explanation in the log.
- Follow-ups carry only the answer text; web pages read in the previous round are not included.
- Search is slower than normal answers; increase `Timeout` if it does not finish.

## Account Name and Balance

Siri's settings page shows the Qwen account (normally a phone number). The module intercepts this request and generates `{"id": "...", "name": "..."}` locally:

- `id` comes from the JWT `sub` in the request header, matching the real API response.
- `name` is generated from `AccountText`, default `{model} · {balance}`.

`AccountText` supports `{provider}`, `{model}`, and `{balance}`. Parts are separated by " · "; if a part contains an empty placeholder, that whole part is hidden. For example, without a balance, `{model} · {balance}` shows only the model name.

Balance is currently supported only for DeepSeek (`GET /user/balance`). Results are cached for 5 minutes; if lookup fails, the previous value is kept, so the settings page is not slowed down. Other providers have no public balance API and show only the model name. To add another provider, add an entry in `src/balance.mjs`.

The account name changes only when iOS fetches the account info. If you are already logged in, log in again once to see it; after that the settings page does not follow balance changes, so check the settings panel for the latest balance.

If the name is too long, the settings page may truncate it; shorten `AccountText`.

## Compose (Writing Tools)

"Compose" in iOS Writing Tools also uses Qwen. It sends to the same address as Siri (`/v1/sessions/responses`), with `response_configuration_group_id` = `compose_none` and User-Agent `WritingTools`; it expects JSON `{"body": "text", "refinements": ["suggestion", "suggestion", "suggestion"]}` (Siri conversation expects `content`, `suggestions`, `summary`). The event format is identical to Siri text answers; only the JSON differs. The module returns the requested format:

- **Detection**: if `response_configuration_group_id` starts with `compose`, or `response_format.json_schema.content_property` is not `content` (Compose uses `body`), it is handled as Compose; the key for the body uses whatever the request asks for.
- **Prompt**: Compose has its own built-in prompt (writing assistant: deliver finished text directly, mark missing information with 【】 instead of asking questions, provide the full text when revising). To change it, use `ComposePrompt` or "Writing Tools prompt" in the settings panel. Conversation `SystemPrompt` does not affect Compose.
- **Body + three suggestions**: the script appends output-format instructions automatically after the prompt (write the body, then a line with `@@@`, then three lines of suggestions); this part cannot be changed. The answer is split on a line containing only `@@@`. If the model does not follow the format, the whole text is treated as the body and the default three suggestions are used ("Make it shorter", etc.); if fewer than three suggestions are returned, defaults fill the rest.
- **No image generation, no wake-phrase cleanup**: Compose is typed input, not voice, so leading phrases like "Ask Qwen" are not removed; the model gets no image tool either.
- **Follow-up**: tapping a suggestion sends another request with the previous conversation. If the client returns our JSON unchanged, the script first restores the body text before sending it to the model (same for Siri follow-ups).
- **On error** (model error, misconfiguration), the error explanation appears in the body and refinements are three empty strings.
- The "Recent" row and logs mark it as Compose.
- To stop using your model for Compose, set `EnableCompose` to `0` (or turn it off on the "Takeover" page), and "Compose" goes through to Qwen.

## Visual Intelligence

The camera's "Visual Intelligence" (point at something and ask what it is) also uses Qwen. It sends to the same address as Siri, with User-Agent `VisualIntelligence` and `response_configuration_group_id` = `siri.visualIntelligenceCamera`; the user message contains only a photo, no text. It expects the same JSON as Siri conversation (`content`, `suggestions`, `summary`).

- **Prompt**: if the model can see images, it uses Visual Intelligence's own prompt (built-in: first say what is mainly in the image, read and translate visible text into Chinese, concise, no small talk, say so if unclear). To change it, use `VisionPrompt` or "Visual Intelligence prompt" in the settings panel. No image generation; when [Web Search](#web-search) is enabled and supported, it searches the web and attaches source cards, falling back to plain vision if upstream rejects tools.
- **Model must support vision**: Grok, Claude, GPT, Gemini, DeepSeek, and relays are assumed to support vision by default. The exception is DeepSeek `deepseek-v4-pro`: official docs say it does not support images, so it is treated as no-vision (`deepseek-flash` works).
- **If the model cannot see images**, it is not called (it would only make things up); the answer explains this and gives two options: switch to a model that supports vision, or disable Visual Intelligence in "Takeover" so it goes to Qwen.
- **Follow-up**: a follow-up request contains only the new sentence; the photo is included from stored history, see [Follow-up Questions](#follow-up-questions).
- `summary` (title) takes the first sentence of the answer, strips Markdown, and is capped at 20 characters.
- The ending `model` in the response is `qwenapp-apple-vqa-siri`, matching the real response. Real responses also include "source" annotation events; the module does not simulate them.
- The "Recent" row and request records mark it as Vision. To stop using your model for vision, set `EnableVision` to `0`.

## Follow-up Questions

When you ask Siri a follow-up, the request goes to `/v1/sessions/<session>/responses`. The session ID is the one returned in the previous response; the request contains only the new sentence and `previous_choice_id`, with no history. Qwen's server does not recognize the module's generated session IDs, so this address must also be intercepted; the module keeps history itself:

- After each successful answer, the conversation is stored locally in Surge; on a follow-up, it is retrieved by session ID, prepended to the new sentence, and sent to the model.
- Photos are stored too and included in follow-ups (Visual Intelligence follow-up requests contain no photo; without storage the model would not see it). Photos across conversations are capped at about 2.4 MB; beyond that, the oldest are replaced with a note.
- Photos are not stored when the model cannot see images.
- Conversations are forgotten after one hour; up to 6 conversations are kept, each with up to 24 messages and 24,000 characters; older content is dropped first.
- If history is missing (expired, storage write failed), only the new sentence is sent; no error is shown.
- Failed rounds are not stored.
- Follow-up responses reuse the original session ID and do not send `session.created` at the start.
- If the request already carries previous answers (Writing Tools follow-ups do), it is treated as a complete conversation and no stored history is added.
- Conversations and photos stay only on the phone; expired ones are cleaned up after the next successful answer.

## Settings Panel

No need to edit module arguments: the module includes a web settings panel. Open it in a mobile browser to view status, choose models, test models, edit prompts, and decide which requests go to your model.

**How to open**

Go to iOS Settings → Qwen → tap "Feedback & Complaints"; the browser opens the settings panel directly.

This uses Qwen's "Feedback & Complaints" page entry (`oauth2-open.qianwen.com/gateway/oauth/banned`). With the module installed, tapping it no longer shows Qwen's complaint page but jumps directly to the settings panel. No notification permission is needed.

**What is in the panel**

| Page | Content |
| --- | --- |
| Overview | Top: current provider, model, and status (key, balance, account name on settings page, image generation, last test), with "Test connection". Below: "Data" (success rate, requests, balance, average time), "Takeover status" (whether the four request types are on), "Recent requests" (last 8: feature, time, duration, characters, model; failures include reason; passed-through requests are marked "Passed through") |
| Model | "Chat model": provider (built-in, custom, and last item "Add provider"), model, key; relays also show URL and format; custom providers also show name, format, URL, and collapsed advanced options, see [Custom Providers](#custom-providers). Tapping "Choose" next to the model fetches the provider's model list; search and tap to fill. "Thinking intensity": switches to a dropdown of levels for the selected model (levels come from the provider API or the built-in official table); unrecognized models show a free-text box; leave it empty for the built-in automatic strategy. "Web search": appears only when the provider or interface format supports it (Responses, Gemini native, Claude format, and DeepSeek); a switch, see [Web Search](#web-search). "Test connection": asks a short question and shows answer and duration using unsaved settings above, so you can try before saving. "Image generation": provider, model, thinking intensity (also switches by model); "Generate a test image" shows the result in the panel (same size/format checks as Siri) |
| Prompts | Three prompts: Siri conversation, Writing Tools, Visual Intelligence. Collapsed, showing only "Built-in" or "Custom"; expand to view and edit. Choosing custom pre-fills the built-in content for editing; the Writing Tools output format requirement is appended automatically |
| Takeover | Four switches: Visual Intelligence, Writing Tools, Siri conversation, settings-page account name; each explains how it is identified, what it does, and what on/off means, see [Takeover Switches](#takeover-switches) |
| Settings | "Appearance": theme (glass / minimal), with explanatory text below. "General": max wait, max answer length, request policy, account name format, log level. "Maintenance": clear statistics; restore module arguments (custom providers kept). "About": version, runtime location |

- Changes do not take effect immediately: an "N unsaved changes" bar appears at the bottom; tap "Save" to apply, or "Discard" to drop all. Switching pages does not lose unsaved changes. If one item is invalid on save (e.g. timeout not between 10 and 110), the whole batch is not saved and the reason is shown.
- Two UI themes, glass and minimal, are available under "Settings → Appearance". On phones there is a full-width bottom tab bar; on wide screens (desktop, iPad landscape) there is a sidebar. It also has status badges, line icons, follows system light/dark mode, and adapts to notches and the home indicator. The page includes web-app meta tags (fullscreen, status bar color), but the link is temporary; adding it to the home screen only works until the link expires.
- Both themes must remain legible: body, secondary text, links, and status text have at least 4.5:1 contrast against their background (the glass theme is measured at the worst-case position over the background; an automated test enforces this); buttons and inputs are 44px high. When the system has Reduce Transparency or Increase Contrast enabled, or the browser does not support backdrop blur, cards become nearly opaque; Reduce Motion disables animations.
- Clearing statistics and restoring module arguments show a confirmation dialog; tapping outside cancels. The top-right status is "Running", "Partially off", "All off", or "Not configured", based on saved settings.
- Model tests wait up to 50 seconds; image tests up to 55 seconds (browsers do not wait beyond one minute).

**Appearance: theme**

The "Appearance" control at the top changes only the panel's look, not requests.

- Glass: translucent frosted cards over a slowly moving soft-light background.
- Minimal: solid grouped cards, no background animation, more battery-friendly, closer to system settings.
- Light and dark follow the system; only the theme is chosen here.
- The choice is stored only in this phone's browser, not in the Save bar, and does not follow module arguments.
- With Reduce Motion enabled, the background does not move; with Reduce Transparency, frosted cards become opaque.

**Relationship with module arguments**

- Items saved in the panel take precedence over module arguments; unsaved items still use module arguments. All scripts (conversation, account name, Surge panel, images) read the merged result.
- Saved settings are stored in the proxy tool's local storage under `SiriLLMSettings`. "Restore module arguments" clears them all.
- Saving an empty value counts too: for example, selecting "No image generation" in the panel overrides `ImageProvider` set in module arguments.

**Security**

- Keys go in but never come out: the panel shows only "sk-a…wxyz"; saved keys are never sent back to the page. If untouched, they do not change; only "Clear key" removes them.
- The panel URL is fixed, and any web page can try to send requests to it, so every operation requires an access token. The token appears only in the redirected panel URL and the panel page, which other pages cannot read; it expires after two hours of inactivity; tap "Feedback & Complaints" again to reopen.
- The API only accepts same-origin POST requests. The page sets a Content Security Policy (only scripts with a nonce, and only same-origin connections); the UI generates text nodes, so provider names, errors, and answers are displayed as text, never executed as HTML.
- The panel sends no requests to Qwen. Only "List models", "Test", and "Generate a test image" contact your configured provider.
- If Surge HTTP capture is enabled, keys entered in the panel appear in captured requests.

## Notifications

The module posts a Surge notification only when a Siri request did not use your model and was passed through to Qwen. The notification says "Request format not recognized; passed to Qwen" or "Script error; request passed to Qwen".

- This means the conversation content really was sent to Qwen: either the request format was not recognized (e.g. an unexpected follow-up format), or the script had an unexpected error.
- The notification does not include request content (it may appear on the lock screen); the error reason is one line; details are in Surge logs.
- To see the request shape, set `LogLevel` to `DEBUG` and ask again; the log contains the request structure (long text is folded).
- Model errors, missing keys, etc. do not trigger notifications; they appear directly in Siri's answer.
- Features you turned off in "Takeover" do not trigger notifications when passed through to Qwen.
- Notifications require notification permission for Surge. If notifications cannot be sent (no permission, old version), requests themselves are unaffected.

## Surge Panel

The module includes a "Siri LLM" Surge panel (separate from the settings panel; this one only shows status):

```
Chat   DeepSeek · deepseek-flash
Key    sk-d…7890
Balance ¥110.00
Image  Disabled
Last   Success · 11-05 03:12 · 2.3s · 168 chars
Test   Success · 11-05 03:12 · 1.2s
Total  12 successes · 1 failure
```

- Keys show only the beginning and end, with the middle masked.
- "Last" is the result of the most recent request; image generation is marked "Image", Writing Tools "Compose", Visual Intelligence "Vision"; failures mention the reason.
- Automatic refresh reads only existing information (balance is cached) and sends no chat requests, so it costs nothing.
- Tapping the refresh button on the panel sends a very short test request and queries the balance again.
- The panel status icon follows the latest result: success, failure, configuration problem, or no record, each with a different style.

## Wake Phrases

To make Siri hand a request to Qwen, you say phrases like "Ask Qwen…", "Let Qwen…", or "Help me ask Qwen…"; together with "Hey Siri", they are transcribed into the request. To your own model these are noise, and may make it think it should ask Qwen.

Therefore, before sending to the model, the script removes this leading part; for example, "Hey Siri, ask Qwen who you are" sends "who you are". The built-in system prompt also explains that this is just a wake phrase, as a fallback.

- Only the beginning is handled. Sentences that use Qwen as a topic, such as "What is Qwen?" or "Introduce Qwen", are not changed.
- If nothing remains after removal, the original sentence is kept.
- If `SystemPrompt` overrides the system prompt, the fallback sentence is gone; only leading cleanup remains.

## Current Time

The model does not know today's date. Official APIs (Claude, GPT, Grok, DeepSeek, etc.) send no date at all; some relays send the server's local time, which can be a day off for users in China in the early morning (for example, the model behind your gateway may consider "today" in UTC or US time).

So on every conversation request, the script appends the phone's local time to the end of the system prompt, for example:

```
当前时间：2026年11月5日 星期四 08:27（UTC+8，Asia/Shanghai），农历丙午年九月廿七。
```

- The lunar date is calculated from the system's Chinese calendar; if unsupported, it is simply omitted, never faked with the Gregorian date.
- Your own `SystemPrompt` also gets this line appended.
- The model still does not know live information such as weather, news, or your location. Supported interfaces can enable [Web Search](#web-search).

## Output Style

Module names, argument descriptions, the panel, prompts shown in Siri, and logs do not use emoji. util's `Console.info / warn / error` and `done` add emoji prefixes automatically, so the script always goes through `src/log.mjs`: logs use plain text such as `[INFO]`, and util's two "execution finished" lines are not printed at the end.

The built-in system prompt also asks the model not to use emoji in answers. To change the style, override with `SystemPrompt`.

## Known Limitations

- **The answer appears only after the model finishes writing.** Surge scripts can only return the entire response at once, with no streaming text. For long text, use a fast model and increase `Timeout`.
- **No file or emergency-call tools; web search must be enabled manually.** Tool declarations in Siri requests are ignored. See [Web Search](#web-search); when it is off or the interface does not support it, the model may invent answers to questions needing live data such as weather or news.
- **DeepSeek and native Gemini web search cannot share one request with image tools, so the model routes between them on the first turn.** With DeepSeek thinking disabled, the API does not accept web tools together with client tools such as image generation ([@TFOjojo](https://github.com/TFOjojo) tested this with a real key and got a 400); with thinking enabled they can be sent together, but web search becomes a slower "deep thinking search" and follow-up turns must pass the earlier reasoning back, so the module keeps thinking off by default; see [Development](DEVELOPMENT.en.md) for details. Web search itself was tested with a real key by [@find-deer-by-dust](https://github.com/find-deer-by-dust) and works. Web search in Responses and Claude formats was tested by [@flipped0119](https://github.com/flipped0119) on their own relay and works. Siri source-card event names and fields come from [@shine1973](https://github.com/shine1973)'s commit and have not been compared with real Qwen responses.
- **Text answers have been verified on real devices** (Siri on iOS 27.3 displays them correctly; tested on both Surge and Loon). Follow-up syntax and Gemini image generation syntax were tested by [@Rabbit-Spec](https://github.com/Rabbit-Spec) on iOS and Mac. Image generation and the settings-page account name were tested by [@find-deer-by-dust](https://github.com/find-deer-by-dust) on Shadowrocket and work.
- **Quantumult X and Stash scripts have not been used on a real device.** Quantumult X remote rewrite import was tested by [@macdaox](https://github.com/macdaox) on a real device and worked; config syntax follows official docs, and scripts ran in simulated environments. Not verified: Quantumult X "pass through" and storing large images, Stash tile opening the panel, and Stash override arguments (form display and whether `${args.name|json}` is substituted in scripts' `argument`: official docs only show scheduled-script examples).
- **Shadowrocket has no official module documentation.** Syntax follows official changelogs (WebView engine supported since 2.2.78) and the configuration [@lijedi](https://github.com/lijedi) got working on a real device. [@find-deer-by-dust](https://github.com/find-deer-by-dust) tested on 2.2.93 and iOS 27.3: Siri conversation, Writing Tools, Visual Intelligence, the settings-page account name, image generation, and custom prompts were all taken over, and DeepSeek balance and web search work. Image generation requires the script to return a binary response early; the changelog lists this fix in 2.2.83 beta, so earlier versions may not work. `Policy` has not been verified: util sends it as the `X-Surge-Proxy` header, and whether Shadowrocket recognizes it is unknown.
- **On Quantumult X, the model should finish within 10 seconds.** The official sample config says `$task.fetch` defaults to a 10-second timeout with no documented way to increase it, so increasing `Timeout` may not help. This comes from official docs and was not measured on a real device. Slow models and image generation may be cut off with "cannot connect to model service"; choose a fast model or lower "max answer length".
- **Compose has not been used on a real device.** Request and response formats follow real captures (responses have automated tests and sample comparisons), but output formatting relies on prompts, not API JSON mode; models follow it differently. If not followed, it falls back to the default three suggestions.
- **Visual Intelligence has been used on a real device with iOS 27.3**; first recognition and follow-up both displayed. Request and response formats follow real captures (responses have automated tests); including photos in follow-ups was changed according to captures and has not been retested on a real device. Whether it can see images depends on the chosen model; real "source" annotation events are not simulated.
- **Writing Tools only supports "Compose".** Proofread, rewrite, summarize, etc. have not been captured: if they use this address and `content_property` is `body`, they will be treated as "Compose" (writing the selected text as a request); formats that differ will be treated as Siri conversation. To support them, capture requests and responses. `RequestUserInfoTool` (client tool for asking the user for more information) is not supported; the model uses 【】 placeholders when information is missing.
- **Custom providers have only been tested with local fake upstreams.** Requests and responses for OpenAI Responses, Azure OpenAI, and Claude-format relays follow official docs but have not been verified against real services; relays differ in extra parameters and authentication headers. If connection fails or errors occur, read the reason in the settings panel's "Test connection" and adjust advanced options.
- **Settings panel features have been used on a real Loon device and work** (not yet tested on Surge); the new UI (themes, top-bar color, dynamic background power use) has not yet been checked on a real device. The panel page has been checked in a desktop browser at phone size and wide size, light and dark; the complete frontend/backend flow (including bundled scripts) has automated tests.
- **Real follow-up responses have not been captured.** Request format was captured; the response is modeled on the first-answer format with `session.created` removed—Qwen's server does not recognize the module's session IDs, so its real follow-up response cannot be captured. This approach was tested by [@Rabbit-Spec](https://github.com/Rabbit-Spec) on iOS and Mac.
- **`continue_url`** points to the selected provider's web page; tapping "Continue conversation" opens that page without carrying the conversation.
- Default names of image models and DeepSeek's balance API follow docs and have not been verified with real keys. Default names and vision capabilities of chat models were checked against official docs in December 2026, likewise without real keys.

When `LogLevel` is `DEBUG`, logs show the Siri request structure (long text is folded), useful for comparing new formats. Keys never appear in logs.
