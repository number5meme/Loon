# Development

<p align="center"><a href="DEVELOPMENT.md">简体中文</a> · <strong>English</strong></p>

## Commands and Directories

```bash
npm test                         # all tests (no internet access)
npm run build                    # bundle scripts and generate configs for five tools
npm run dev                      # preview the settings panel on desktop
```

After `npm run dev`, open <http://localhost:5191/> (requires Node 22.2 or later). It passes browser requests to the real `src/web.mjs`, with a local fake service answering model, image, model-list, and balance requests, so "Test", "Choose", and "Generate a test image" all produce results; data stays in memory. To see the phone layout, resize the browser window to phone width. Changes to styles in `src/web-style.mjs` or theme script in `src/web-glass.mjs` appear after refreshing without restarting (changes to `src/web-client.mjs` require a restart).

Compare against real capture samples (the first three point to captured SSE response files; the vision one is a full HAR; tests for missing samples are skipped):

```bash
SIRI_SAMPLE=/path/to/text-answer-sample SIRI_IMAGE_SAMPLE=/path/to/image-answer-sample SIRI_COMPOSE_SAMPLE=/path/to/compose-answer-sample SIRI_VISION_HAR=/path/to/vision-capture.har npm test
```

Call the bundled scripts for real from a computer without waiting for Siri on the phone (it demonstrates conversation, account name, and panel in sequence; if an image is generated it also fetches and saves it to a temp directory; if web search is enabled it lists sources):

```bash
E2E_PROVIDER=deepseek E2E_KEY=your-key node e2e.mjs
E2E_PROVIDER=deepseek E2E_KEY=chat-key E2E_IMAGE_PROVIDER=openai E2E_IMAGE_KEY=image-key node e2e.mjs "draw a little penguin"
E2E_PROVIDER=deepseek E2E_KEY=your-key E2E_WEB_SEARCH=1 node e2e.mjs "what tech news is there today"
```

Directory:

```
src/main.mjs          Chat script: parse Siri request → ask model → (generate image) → build Siri response
src/account.mjs       Account-info script: build account name
src/serve-image.mjs   Local image script: return stored image
src/panel.mjs         Surge panel script
src/notify.mjs        Send notifications ($notification; Quantumult X uses $notify; failures do not affect the script)
src/web.mjs           Settings panel script: routes, entry redirect, token and cross-site checks
src/web-api.mjs       Settings panel backend API (status, save, test, model list, image test, balance, ...)
src/web-auth.mjs      Settings panel access token
src/web-page.mjs      Settings panel page shell, response headers (Content Security Policy), message pages
src/web-client.mjs    Settings panel web client (runs in mobile browser; the page embeds its source directly)
src/web-glass.mjs     Settings panel theme switching and Safari top-bar color (runs in mobile browser; page embeds its source)
src/web-style.mjs     Settings panel styles (glass / minimal themes, phone bottom tabs / wide sidebar)
src/web-icon.mjs      Settings panel app icons (light / dark, data URIs)
src/settings.mjs      Settings saved in the panel, merged with module arguments
src/settings-rules.mjs  Validation rules for values submitted by the panel (one per module argument)
src/models.mjs        Fetch model lists from providers (and extract API thinking capability metadata)
src/thinking.mjs      Official per-model thinking intensity catalog for chat and image models, API capability extraction, and per-protocol request mapping (unrecognized models fall back to a free-text input in the panel)
src/test-model.mjs    Test models (shared by Surge panel and settings panel)
src/now.mjs           "Current time" description
src/compose.mjs       Compose (Writing Tools "Compose"): built-in prompt, output format, split answer into body and three suggestions
src/vision.mjs        Visual Intelligence (camera): built-in prompt, no-vision message, title
src/features.mjs      Takeover features: identify request source by User-Agent, switches, descriptions
src/headers.mjs       Read request headers (case-insensitive names)
src/config.mjs        Argument parsing and validation
src/providers.mjs     Provider table (add a row to support another provider; `textOnly` marks models without vision, `body` is fixed parameters for chat requests, `serverTools` are provider-executed tools included only when the user enables `WebSearch`)
src/custom.mjs        Custom providers: setting names, interface formats and templates, header/body validation, config assembly
src/urls.mjs          Normalize provider URLs (auto /v1, Azure resource URL and api-version, Google URL detection)
src/llm.mjs           Build requests, parse OpenAI (Chat / Responses), Claude, and Gemini native responses (including tool calls and URL citations), retry once when the peer closes the connection or upstream returns 503 (fetchWithRetry)
src/image.mjs         Image tool, image API (Google URLs use Gemini native :generateContent, others use /images/generations), save images locally; generation and download share one time budget
src/image-tasks.mjs   Optional async image generation (currently Sub2API): submit once, poll within the time limit, keep the latest 5 tasks per provider and URL, fetch results; never stores keys, prompts, or signed links
src/balance.mjs       Balance lookup (with cache)
src/siri.mjs          Parse Siri (Qwen protocol) requests and build response events (text, image, source cards)
src/state.mjs         Request results and records, balance cache, local image persistence
src/session.mjs       Follow-up history: save conversation after answer, retrieve by session ID on follow-up
src/bytes.mjs         base64 (decode without copying long strings, saving phone memory) and image format / size detection
src/budget.mjs        Shared time budget for one request
src/log.mjs           Logs without emoji; hand over result at script end (Quantumult X and Stash use different formats)
src/platform.mjs      Current proxy tool and the corresponding wording in errors
src/forward.mjs       Quantumult X "pass through": script resends original request
src/constants.mjs     Hostnames and patterns to intercept
src/arguments.mjs     Module argument table (configs for all tools are generated from it)
src/module.mjs        Generate five configs: .sgmodule (Surge), .lpx (Loon), .quanx.conf (Quantumult X, for remote rewrite, without section header), .stoverride (Stash), .shadowrocket.sgmodule (Shadowrocket, no [Panel] or arguments; scripts use WebView engine)
src/deps.mjs          Unified access to util helpers; fills in Loon / Stash / Shadowrocket storage deletion, Quantumult X binary download, and Stash requests
src/request.entry.mjs  esbuild entry: bundles to dist/SiriLLM.request.js (chat script)
src/account.entry.mjs  esbuild entry: bundles to dist/SiriLLM.account.js (account-info script)
src/image.entry.mjs    esbuild entry: bundles to dist/SiriLLM.image.js (local image script)
src/panel.entry.mjs    esbuild entry: bundles to dist/SiriLLM.panel.js (Surge panel script)
src/web.entry.mjs      esbuild entry: bundles to dist/SiriLLM.web.js (settings panel script)
dev/panel-server.mjs  Preview settings panel on desktop (npm run dev)
test/fake-dom.mjs, test/panel-harness.mjs  Fake browser and harness for running panel web client in Node
test/glass-env.mjs    Fake browser for theme script (fake localStorage, matchMedia, theme-color meta tag, scroll events) and fake siriGlass
test/platform-env.mjs  Fake environments for Loon / Quantumult X / Stash / Shadowrocket (Surge uses surge-env.mjs)
test/platforms.test.mjs  Syntax of five config files and consistency between them; platform-runtime.test.mjs runs bundled scripts in four fake environments
test/stash-arguments.test.mjs  Check Stash override argument declarations and substitution against official docs; yaml-subset.mjs is the matching strict YAML parser
```

- Why not use util's package entry: it parses the entire `$argument` on load, leaks keys when logging is set to `DEBUG`, its `qs.parse` truncates values containing `=`, and throws on a lone `%`. So arguments are parsed by `src/config.mjs`, with specific util modules imported only as needed, see `src/deps.mjs`.
- Tests run the final bundled scripts inside a sandbox with only Surge (or Loon / Quantumult X / Stash / Shadowrocket) globals, without Node's `require` / `process`. Bundle output must be pure ASCII, so Chinese characters in regexes in source must be written as Unicode escapes.
- The five tools differ in only three places: config-file syntax (`src/module.mjs`), how scripts hand over results (`complete` in `src/log.mjs`), and storage deletion, binary requests, and Stash request bodies (`src/deps.mjs`). Local replies are uniformly written as Surge's `{response:{…}}`, and pass-through as `{}`; `complete` converts them to each tool's format.
- Module arguments, `argument=`, and code are kept consistent by `src/arguments.mjs`; tests check this. Items the settings panel can save must map one-to-one to module arguments (`src/settings-rules.mjs`); missing or extra items fail tests.
- Stash override arguments (`arguments`) are also generated from the argument table: `1` / `0` become `switch`, fixed options become `select`, the rest are `input`. Stash script `argument` is a string, so each script and tile is written as `{"name":${args.name|json},…}`; after Stash substitution the script receives JSON text, which `parseArgument` parses (switch `true` / `false` become `1` / `0`). If Stash does not substitute (the template remains in `$argument`), `parseArgument` returns empty, and settings saved in the panel still apply.
- The settings panel web client (`src/web-client.mjs`) is a self-contained function; the page embeds its source verbatim in `<script>`. Tests run it in an isolated sandbox with a fake browser (including the minified bundle), so referencing any module variable fails immediately; tests also check it does not use `innerHTML` or similar HTML-injection sinks.
- The theme script (`src/web-glass.mjs`) is likewise self-contained and runs before the web client. It handles three things: theme (glass / minimal, stored in `localStorage` under `siri-llm-look`; adds `theme-minimal` to `<html>` for minimal), scroll state (adds `scrolled` to `<html>` after scrolling a little, so the top bar changes from transparent to frosted), and updating the `theme-color` meta tag to match the current theme and light/dark mode (used by iOS Safari's top bar). It also exposes global `siriGlass` (`look` / `set` / `reset` / `subscribe`) to the web client. Frosting and background motion are pure CSS (`src/web-style.mjs`), no WebGL; when color variables change, `test/web-style.test.mjs` rechecks text contrast. Check the look in a real browser: run `npm run dev`, open the panel, resize, switch light/dark and themes.
- Local images: Surge's single storage value limit is 4 MB, so images are split into chunks of 3,000,000 base64 characters (`SiriLLMImage_<id>`, `SiriLLMImage_<id>_<index>`; the first chunk carries `parts`). One image has at most 4 chunks (9 MB), all images at most 6 chunks; a single-chunk image uses the old format.
- Follow-ups: Siri follow-ups go to `/v1/sessions/<session>/responses` (confirmed by capture); the request contains only the new sentence and `previous_choice_id`. If this address is not intercepted, the request goes to Qwen, which returns `session not exist or expired`, and Siri shows "cannot get an answer from Qwen". History is stored in `SiriLLMSessions` (`src/session.mjs`), read/written as a whole block, so there are limits on count, characters, conversations, and time. Photos are stored too: Visual Intelligence follow-up requests contain no photo (confirmed by capture); without storage the model sees only a note and answers "no image received". Photos across conversations are capped at `KEEP_PHOTO_CHARS` (2.4 million base64 characters, leaving room under Surge's 4 MB single-value limit); beyond that, the oldest are replaced with a note. If the whole block cannot be written, photos are removed and it is saved again; photos are not stored when the model cannot see images. Follow-up responses reuse the session ID from the URL and do not send `session.created` at the start: this is inferred from the first answer; no real Qwen follow-up response was captured, and only @Rabbit-Spec tested this approach on iOS and Mac. To compare, disable "Siri conversation" takeover in settings, let Qwen answer a first question and a follow-up for real, and capture them.
- Retry on interrupted connections: when a connection is reused and the peer has closed it, errors like `EOF` or `Connection reset by peer` occur; resending once usually works (`fetchWithRetry` in `src/llm.mjs`, used for chat, image generation, and downloads). Only these errors are retried: timeouts, DNS, and certificate errors are not; if less than 10 seconds remain, no retry. `Connection: close` is not added because HTTP/2 forbids the header.
- Busy upstream: a capture once showed Gemini returning 503 (`UNAVAILABLE`, "This model is currently experiencing high demand"). `fetchWithRetry` retries 503 once after 1 second (util's `wait`; Surge manual confirms scripts support `setTimeout`), under the same one-retry and at-least-10-seconds rules; the retry timeout is remaining seconds minus the 1-second wait. Only 503 is retried: 429 (rate limit), 502 / 504 (gateway), 529 (Claude overload) are not; add later if needed. Logs include "upstream returned 503 (busy), retrying once after 1 second".
- Web search: `resolveServerTools` (in `src/providers.mjs`) decides server-side web search tools and exclusivity by provider / interface format—`deepseek-flash` gets `DEEPSEEK_WEB_TOOLS` (exclusive), `responses` (including built-in OpenAI / Grok) gets `RESPONSES_WEB_TOOLS` (can coexist with image generation), `gemini` (built-in Gemini native `:generateContent`) gets `GEMINI_WEB_TOOLS` (exclusive), `anthropic` gets `ANTHROPIC_WEB_TOOLS` (Claude can coexist with image generation; Gemini mapped to Google Search through a compatible relay is exclusive). `extractAnnotations` (in `src/llm.mjs`) parses citations from each provider (including Gemini `groundingMetadata.groundingChunks`, xAI top-level `citations`, and Anthropic `web_search_tool_result`), and `createSiriResponse` emits `text.annotations[].added` between `text.value.done` and `content[].done`. Both `see` (Visual Intelligence) and `testModel` reuse `serverTools`, enabling live web search and source cards for camera queries as well.
- Web search and image generation exclusivity: DeepSeek's official error table says `other tools cannot be used together with deepseek_web_search, …`, and Gemini (native or via a compatible relay) with Google Search grounding also cannot mix client tools in the same request; for these `exclusive: true` cases, `resolveConfig` keeps `image` and marks `toolsExclusive: true`, and `converse` gives the model both `generate_image` and a lightweight `search_web` (`SEARCH_TOOL`) client tool on the first turn with no hardcoded keyword rules—calling `generate_image` draws/edits directly, calling `search_web` switches to server-side web search with source cards, and ordinary Q&A returns in one turn. Under the Responses format and Claude models, both still coexist in one request. DeepSeek's case is more nuanced: [@TFOjojo](https://github.com/TFOjojo) tested with a real key that with thinking disabled, web tools plus one client function tool return 400 (`client tools can only be used together with deepseek_web_search in thinking mode`), while with thinking enabled it returns 200. The preset always sends `thinking: disabled` (`src/providers.mjs`) and is not switched to thinking mode: the official docs say that with thinking enabled web search becomes a "deep thinking search" (up to about 20 tool calls before the answer), and when the request carries `tools`, the `reasoning_content` of every earlier turn must be passed back or the API returns 400; the module's conversation history does not store this field, so the second turn is expected to return 400, which has not been verified. To mix both in one request, store `reasoning_content` first and then check the second turn with a real key.
- Backing off step by step when tools are rejected: `askModel` (in `src/main.mjs`) retries in the order "web search + image generation → image generation only → neither", so a rejected web search tool does not also disable image generation. `toolsRejected` also recognizes `web search`: Claude's docs state that when an admin disables web search, requests with this tool return 400 `invalid_request_error` with only "web search is not enabled" in the message and no "tool".
- Default image-generation parameters: `gpt-image*` defaults to `output_format: jpeg` for non-Google URLs. Official OpenAI presets include it; for relays and custom providers it is a default recorded in `image.optionalExtra` (`imageExtra`, `src/config.mjs`). When `generateImage` receives 400 / 422, it retries once without it; relays that work without this default keep working.
- Iterative image editing: `generate_image` has one more optional parameter, `use_input_images` (not in `required`, so models that never send it still work). The source photos come from the latest message carrying photos or generated-image references (`image_ref`), up to 4 (`sourceImages`). After generating an image, the assistant turn stores a lightweight `{ type: "image_ref", id, mime }` pointing at local `SiriLLMImage_<id>` (no duplicate base64 inside `SiriLLMSessions`, and filtered out before sending history to chat models); follow-up edits read the image back by ID and skip evicted references. Relay or custom image URLs that match `ImageEditURL` use OpenAI JSON editing. By default only the official URLs of Gemini (`inlineData`), ChatGPT, and Grok (JSON `/images/edits`; xAI uses `image` for one photo and `images` for several) can edit (`canEditImages`, which must change together with the branches in `buildImageRequest`). For other URLs: when the model explicitly asks to edit (`use_input_images: true`) it is an error; when the message merely has photos attached and the model did not send the parameter, drawing works from the text as before, so relays that used to draw do not start failing. `buildImageRequest` must run outside the `try` in `requestImage`, otherwise "does not support editing" is wrapped as "cannot reach the image service"; the `optionalExtra` retry must also carry `images`. The OpenAI and xAI request shapes follow their official API docs (the `application/json` variant of `/images/edits` in OpenAI's spec, xAI's image editing docs) and were tested against a local fake upstream, not with real keys; Gemini was tried with a real key by the PR author.
- Quantumult X request timeout: the official `sample.conf` says `$task.fetch` defaults to 10 seconds, with no documented way to increase it. util's `fetch` converts `Timeout` to milliseconds in the request object's `timeout` field and adds a separate timer; whether QX honors the field is unverified, so on QX `Timeout` is only guaranteed to shorten the timeout. Binary image download requests (`src/deps.mjs`) omit the field. To verify: use a model that takes longer than 10 seconds on QX, set `Timeout` to 60, and see if it disconnects around 10 seconds with "cannot connect to model service".
- Stash request bodies: Stash's `$httpClient` always sends string bodies with `Transfer-Encoding: chunked`, even when `Content-Length` is set, and gateways that only accept `Content-Length` (such as Python BaseHTTP) return an empty 400. Stash only sends a fixed-length body when it is a `Uint8Array`, so `stashRequest` in `src/deps.mjs` encodes the body as UTF-8 into a `Uint8Array` and sets `Content-Length` to its byte count. util's `fetch` drops that header and leaves it to the runtime, so Stash requests call `$httpClient` directly instead of going through util; other platforms still use util. [@qljsyph](https://github.com/qljsyph) verified it on a real Stash device against a company-hosted DeepSeek deployment.
- Shadowrocket: no official module documentation. The WebView engine comes from official changelogs (2.2.78 "WebView script engine support"); syntax follows [@lijedi](https://github.com/lijedi)'s working manual configuration (http-request, WebView engine, reading request body); the compact syntax and `requires-body=true` come from [@leozvc](https://github.com/leozvc)'s commit without official docs. Image generation requires the script to return a binary response early; the official changelog lists this fix in 2.2.83 beta. util cannot delete storage on Shadowrocket (`removeItem` returns `false`), so `src/deps.mjs` writes an empty string; `policy` is written by util as the `X-Surge-Proxy` header and is not removed; whether Shadowrocket recognizes it is unknown. [@find-deer-by-dust](https://github.com/find-deer-by-dust) tested conversation, Writing Tools, Visual Intelligence, account name, and image generation on 2.2.93 and iOS 27.3 (see Known Limitations in [Usage](USAGE.en.md)); if Shadowrocket stops intercepting after a module update, create the HTTPS decryption certificate again to recover. To verify: set `Policy` once.
- Avatar wall in the README acknowledgments (one each in `README.md` and `README.en.md`, in the same order as that file's list): the markup is the same as openclaw's contributor wall—plain `<a><img></a>` without styles; the rounded look is GitHub's rendering. Tools like contrib.rocks that pick people from commit history are not used: contributors' changes are committed by us as whole snapshots after adoption, so the repo's contributor list only has the committer. To add a person: copy one entry in both files and change the login; the number in the avatar URL is the `id` returned by `https://api.github.com/users/<login>`; `s=96` is for high-DPI screens, displayed width stays 48.

## Self-Hosting Scripts

Script locations in the module are determined by the build-time environment variable `SCRIPT_BASE`.

- If a URL prefix is set: script-path is a full URL, and each tool downloads scripts during installation. To host in your own GitHub repo, build this way, then install with the raw URL of the config file:

  ```bash
  SCRIPT_BASE=https://raw.githubusercontent.com/<your-name>/<repo>/main/dist npm run build
  ```

- If not set: script-path is relative. Put `Siri.LLM.sgmodule` and the five `.js` files from `dist` in Surge's config directory at the same level. Only Surge supports this; other tools require URL scripts.

The icon in configs is fixed to `ICON` in `src/module.mjs`, i.e. the repo's `icons/siri-llm.png` (Surge, Loon, Stash, and Shadowrocket have an icon field; Quantumult X does not). If the prefix does not end with `/dist`, or is not set, no icon is written.

The five config files committed in the repo were built with `SCRIPT_BASE=https://raw.githubusercontent.com/SirilLM/siri-llm/main/dist`. After changing code and rebuilding, include the same `SCRIPT_BASE` before committing, otherwise configs fall back to relative paths and cannot be installed from raw links.

## Unimplemented Ideas

- Extra image-generation request parameters: `gpt-image*` for relays and custom providers already automatically sends `output_format: "jpeg"`; other custom parameters could get a settings field later.
- Converting to JPEG when over the limit: re-encode with a canvas in WebView. Whether canvas works in Surge's WebView has not been verified.
