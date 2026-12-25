import assert from "node:assert/strict";
import { test } from "node:test";
import { surge } from "./surge-global.mjs";
import { resolveConfig } from "../src/config.mjs";
import { IMAGE_TOOL } from "../src/image.mjs";
import { MAX_CITATIONS, UpstreamError, buildRequest, callModel, endpoint, extractAnnotations, failureText, fetchWithRetry, notJsonError, parseResponse, toolsRejected } from "../src/llm.mjs";
import { describeNow } from "../src/now.mjs";
import { DEEPSEEK_WEB_TOOLS } from "../src/providers.mjs";
import { reply, startUpstream, stubHttp } from "./helpers.mjs";

const text = t => ({ role: "user", parts: [{ type: "text", text: t }] });
const image = { type: "image", mime: "image/jpeg", data: "QUJD" };
const relay = extra => resolveConfig({ Provider: "relay", RelayModel: "m-1", RelayKey: "k-1", ...extra });

test("endpoint：补路径、去重复斜杠、已经是完整接口就原样用", () => {
	assert.equal(endpoint("https://a.com/v1", "/chat/completions"), "https://a.com/v1/chat/completions");
	assert.equal(endpoint("https://a.com/v1/", "/chat/completions"), "https://a.com/v1/chat/completions");
	assert.equal(endpoint("https://a.com/v1/chat/completions", "/chat/completions"), "https://a.com/v1/chat/completions");
	assert.equal(endpoint("https://a.com/v1/messages/", "/messages"), "https://a.com/v1/messages");
});

test("buildRequest（OpenAI 格式）：地址、请求头、没有图片时用字符串、不带 max_tokens 和 tools", () => {
	const cfg = relay({ RelayURL: "https://api.example.com/v1", RelayKey: "sk-1", RelayModel: "m-x" });
	const req = buildRequest(cfg, "系统", [text("你好"), { role: "assistant", parts: [{ type: "text", text: "嗨" }, { type: "image_ref", id: "abc", mime: "image/png" }] }]);
	assert.equal(req.url, "https://api.example.com/v1/chat/completions");
	assert.equal(req.headers.Authorization, "Bearer sk-1");
	assert.equal(req.headers["Content-Type"], "application/json");
	assert.deepEqual(JSON.parse(req.body), {
		model: "m-x",
		stream: false,
		messages: [
			{ role: "system", content: "系统" },
			{ role: "user", content: "你好" },
			{ role: "assistant", content: "嗨" },
		],
	});
});

test("buildRequest（OpenAI / Responses / Gemini 格式）：有图片、回答长度字段与本地 image_ref 过滤", () => {
	const deepseek = resolveConfig({ Provider: "deepseek", DeepSeekKey: "k", MaxTokens: "300" });
	const grok = resolveConfig({ GrokKey: "k", MaxTokens: "300" });
	const openai = resolveConfig({ Provider: "openai", OpenAIKey: "k", MaxTokens: "300" });
	const gemini = resolveConfig({ Provider: "gemini", GeminiKey: "AIza-1", MaxTokens: "300" });
	const messages = [
		{ role: "user", parts: [image, { type: "text", text: "这是什么" }] },
		{ role: "assistant", parts: [{ type: "text", text: "画好了" }, { type: "image_ref", id: "ref1", mime: "image/jpeg" }] },
	];
	const bodyOf = cfg => JSON.parse(buildRequest(cfg, "s", messages).body);
	assert.deepEqual(bodyOf(deepseek).messages[1].content, [
		{ type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } },
		{ type: "text", text: "这是什么" },
	]);
	assert.equal(bodyOf(deepseek).messages[2].content, "画好了", "image_ref 不发给上游");
	assert.equal(bodyOf(deepseek).max_tokens, 300);

	for (const cfg of [grok, openai]) {
		const body = bodyOf(cfg);
		assert.equal(body.max_output_tokens, 300, cfg.provider);
		assert.deepEqual(body.input[1].content, [{ type: "output_text", text: "画好了" }], cfg.provider);
	}
	assert.deepEqual(bodyOf(grok).reasoning, { effort: "low" });
	assert.deepEqual(bodyOf(openai).reasoning, { effort: "low" });

	const gemReq = buildRequest(gemini, "系统", messages);
	assert.equal(gemReq.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
	assert.equal(gemReq.headers["x-goog-api-key"], "AIza-1");
	assert.ok(!("Authorization" in gemReq.headers));
	assert.deepEqual(JSON.parse(gemReq.body), {
		systemInstruction: { parts: [{ text: "系统" }] },
		contents: [
			{ role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: "QUJD" } }, { text: "这是什么" }] },
			{ role: "model", parts: [{ text: "画好了" }] },
		],
		generationConfig: { maxOutputTokens: 300 },
	});
	// Gemini 4（如 gemini-4-neon）自带 thinkingConfig 时，与 maxOutputTokens 合并而非互相覆盖
	const gemNeon = resolveConfig({ Provider: "gemini", GeminiKey: "AIza-1", GeminiModel: "gemini-4-neon", MaxTokens: "300" });
	assert.deepEqual(JSON.parse(buildRequest(gemNeon, "系统", messages).body).generationConfig, {
		maxOutputTokens: 300,
		thinkingConfig: { thinkingLevel: "LOW" },
	});
});

test("buildRequest：中转可以不带密钥（不发 Authorization）", () => {
	assert.ok(!("Authorization" in buildRequest(relay({ RelayURL: "https://a.com/v1", RelayKey: "" }), "s", [text("x")]).headers));
});

test("buildRequest（Claude 格式）：x-api-key、版本头、默认 max_tokens、图片 block；官方接口不带 Authorization", () => {
	const cfg = resolveConfig({ Provider: "claude", ClaudeKey: "sk-ant-1" });
	const req = buildRequest(cfg, "系统", [{ role: "user", parts: [image, { type: "text", text: "这是什么" }] }]);
	assert.equal(req.url, "https://api.anthropic.com/v1/messages");
	assert.equal(req.headers["x-api-key"], "sk-ant-1");
	assert.equal(req.headers["anthropic-version"], "2023-06-01");
	assert.ok(!("Authorization" in req.headers));
	assert.deepEqual(JSON.parse(req.body), {
		model: "claude-sonnet-5-5",
		max_tokens: 16000,
		system: "系统",
		messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } }, { type: "text", text: "这是什么" }] }],
	});
	assert.equal(JSON.parse(buildRequest(resolveConfig({ Provider: "claude", ClaudeKey: "k", MaxTokens: "999" }), "s", [text("x")]).body).max_tokens, 999);
});

test("buildRequest：Claude 格式的中转两种认证头都带", () => {
	const req = buildRequest(relay({ RelayURL: "https://a.com", RelayFormat: "anthropic" }), "s", [text("x")]);
	assert.equal(req.url, "https://a.com/v1/messages");
	assert.equal(req.headers["x-api-key"], "k-1");
	assert.equal(req.headers.Authorization, "Bearer k-1");
});

test("buildRequest：工具按各家的格式带上（OpenAI Chat / Responses / Claude / Gemini 原生）", () => {
	const chat = JSON.parse(buildRequest(relay({ RelayURL: "https://a.com/v1" }), "s", [text("画只猫")], { tools: [IMAGE_TOOL] }).body);
	assert.deepEqual(chat.tools, [{ type: "function", function: { name: "generate_image", description: IMAGE_TOOL.description, parameters: IMAGE_TOOL.parameters } }]);
	const responses = JSON.parse(buildRequest(resolveConfig({ GrokKey: "k" }), "s", [text("画只猫")], { tools: [IMAGE_TOOL], serverTools: [{ type: "web_search" }] }).body);
	assert.deepEqual(responses.tools, [{ type: "function", name: "generate_image", description: IMAGE_TOOL.description, parameters: IMAGE_TOOL.parameters }, { type: "web_search" }]);
	const claude = JSON.parse(buildRequest(resolveConfig({ Provider: "claude", ClaudeKey: "k" }), "s", [text("画只猫")], { tools: [IMAGE_TOOL] }).body);
	assert.deepEqual(claude.tools, [{ name: "generate_image", description: IMAGE_TOOL.description, input_schema: IMAGE_TOOL.parameters }]);
	const geminiDraw = JSON.parse(buildRequest(resolveConfig({ Provider: "gemini", GeminiKey: "k" }), "s", [text("画只猫")], { tools: [IMAGE_TOOL] }).body);
	assert.equal(geminiDraw.tools[0].functionDeclarations[0].parameters.type, "OBJECT");
	assert.equal(geminiDraw.tools[0].functionDeclarations[0].parameters.properties.use_input_images.type, "BOOLEAN");
	const geminiSearch = JSON.parse(buildRequest(resolveConfig({ Provider: "gemini", GeminiKey: "k" }), "s", [text("今天新闻")], { serverTools: [{ google_search: {} }] }).body);
	assert.deepEqual(geminiSearch.tools, [{ google_search: {} }]);
	assert.ok(!("tools" in JSON.parse(buildRequest(resolveConfig({ GrokKey: "k" }), "s", [text("x")], { tools: [] }).body)), "空的工具列表不发");
});

test("parseResponse：Gemini 原生返回跳过 thought、提取函数调用与 groundingChunks 来源卡片，拦截时报错", () => {
	const ok = parseResponse(
		200,
		JSON.stringify({
			candidates: [
				{
					content: {
						parts: [
							{ text: "先思考一下", thought: true },
							{ text: "今天天气晴朗。" },
						],
					},
					finishReason: "STOP",
					groundingMetadata: {
						groundingChunks: [
							{ web: { uri: "https://weather.example/today", title: "今日天气" } },
							{ web: { uri: "https://weather.example/today", title: "重复去重" } },
						],
					},
				},
			],
		}),
	);
	assert.deepEqual(ok, {
		text: "今天天气晴朗。",
		toolCalls: [],
		annotations: [{ type: "url_citation", url_citation: { index: 0, title: "今日天气", url: "https://weather.example/today" } }],
	});

	const fn = parseResponse(200, JSON.stringify({ candidates: [{ content: { parts: [{ functionCall: { name: "generate_image", args: { prompt: "a cat", caption: "猫" } } }] } }] }));
	assert.deepEqual(fn.toolCalls, [{ name: "generate_image", arguments: { prompt: "a cat", caption: "猫" } }]);

	assert.throws(() => parseResponse(200, JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } })), /上游拦截了这条请求（SAFETY）/);
	assert.throws(() => parseResponse(200, JSON.stringify({ candidates: [{ finishReason: "SAFETY" }] })), /上游没有返回内容（SAFETY）/);
});

test("parseResponse：OpenAI 的各种返回形态", () => {
	const ok = content => parseResponse(200, JSON.stringify({ choices: [{ message: { role: "assistant", content } }] }));
	assert.deepEqual(ok("你好"), { text: "你好", toolCalls: [] });
	assert.equal(ok([{ type: "text", text: "你" }, { type: "text", text: "好" }]).text, "你好");
	assert.equal(ok(null).text, "");
	assert.equal(parseResponse(200, JSON.stringify({ choices: [{ message: { content: null, refusal: "不能回答" } }] })).text, "不能回答");
	assert.equal(parseResponse(200, JSON.stringify({ choices: [] })).text, "");
});

test("parseResponse：OpenAI 的工具调用（参数是 JSON 字符串；参数坏了就当空对象）", () => {
	const call = args => ({ choices: [{ finish_reason: "tool_calls", message: { content: "我来画", tool_calls: [{ id: "c1", type: "function", function: { name: "generate_image", arguments: args } }] } }] });
	const reply1 = parseResponse(200, JSON.stringify(call(JSON.stringify({ prompt: "a penguin", caption: "小企鹅" }))));
	assert.equal(reply1.text, "我来画");
	assert.deepEqual(reply1.toolCalls, [{ name: "generate_image", arguments: { prompt: "a penguin", caption: "小企鹅" } }]);
	assert.deepEqual(parseResponse(200, JSON.stringify(call("{坏的"))).toolCalls, [{ name: "generate_image", arguments: {} }]);
});

test("parseResponse：Claude 只取 text block，忽略思考；tool_use 变成工具调用", () => {
	const body = JSON.stringify({
		type: "message",
		content: [
			{ type: "thinking", thinking: "嗯" },
			{ type: "text", text: "你好" },
			{ type: "text", text: "！" },
			{ type: "tool_use", id: "t1", name: "generate_image", input: { prompt: "a cat", caption: "猫" } },
		],
	});
	assert.deepEqual(parseResponse(200, body), { text: "你好！", toolCalls: [{ name: "generate_image", arguments: { prompt: "a cat", caption: "猫" } }] });
});

test("parseResponse：错误会变成可读的中文信息，并带上状态码", () => {
	assert.throws(() => parseResponse(401, JSON.stringify({ error: { message: "Incorrect API key" } })), /上游返回 401：Incorrect API key/);
	assert.throws(() => parseResponse(429, JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "慢一点" } })), /上游返回 429：慢一点/);
	assert.throws(() => parseResponse(502, "<html><body>Bad  Gateway</body></html>"), /上游返回 502：<html><body>Bad Gateway<\/body><\/html>/);
	assert.throws(() => parseResponse(500, ""), /上游返回 500：（没有内容）/);
	assert.throws(() => parseResponse(200, JSON.stringify({ error: { message: "额度不足" } })), /上游报错：额度不足/);
	assert.throws(() => parseResponse(200, "<html>登录</html>"), /上游返回的不是 JSON/);
	assert.throws(() => parseResponse(200, JSON.stringify({ type: "error", error: { message: "过载" } })), /上游报错：过载/);
	try {
		parseResponse(401, "{}");
		assert.fail("应该抛错");
	} catch (error) {
		assert.ok(error instanceof UpstreamError);
		assert.equal(error.status, 401);
	}
});

test("notJsonError：有内容时给原文；内容是空的（200 / 204 / 只有空白）时说明状态码，有 Content-Type 就带上", () => {
	assert.equal(notJsonError(200, "<html>登录</html>", "text/html").message, "上游返回的不是 JSON：<html>登录</html>");
	assert.equal(notJsonError(200, "", "application/octet-stream").message, "上游返回 200，但内容是空的（Content-Type: application/octet-stream）。可能是这个入口没开放这个接口，或被它前面的防护拦了。");
	assert.equal(notJsonError(204, " \n ").message, "上游返回 204，但内容是空的。可能是这个入口没开放这个接口，或被它前面的防护拦了。");
	assert.ok(notJsonError(200, "") instanceof UpstreamError);
	assert.throws(() => parseResponse(200, "", "text/plain"), /上游返回 200，但内容是空的（Content-Type: text\/plain）/);
	assert.throws(() => parseResponse(204, ""), /上游返回 204，但内容是空的。/);
	assert.throws(() => parseResponse(500, "", "text/plain"), /上游返回 500：（没有内容）/, "非 2xx 的空内容还是老说法");
});

test("toolsRejected：只有 400/404/422 并且提到工具 / 函数 / 联网搜索时才算「不支持工具」", () => {
	const err = (status, message) => new UpstreamError(message, status);
	assert.equal(toolsRejected(err(400, "上游返回 400：Unsupported parameter: tools")), true);
	assert.equal(toolsRejected(err(422, "上游返回 422：function calling is not supported")), true);
	assert.equal(toolsRejected(err(400, "上游返回 400：该模型不支持工具调用")), true);
	assert.equal(toolsRejected(err(400, "上游返回 400：Web search is not enabled for this organization.")), true, "Claude 的管理员关了联网搜索，文档里写的就是 400 说 web search is not enabled");
	assert.equal(toolsRejected(err(401, "上游返回 401：web search is not enabled")), false);
	assert.equal(toolsRejected(err(400, "上游返回 400：model not found")), false);
	assert.equal(toolsRejected(err(401, "上游返回 401：invalid tool key")), false);
	assert.equal(toolsRejected(new Error("tool")), false);
});

test("parseResponse：个别中转无视 stream:false 仍返回 SSE，也能拼出完整回答", () => {
	const openai = ['data: {"choices":[{"delta":{"role":"assistant"}}]}', 'data: {"choices":[{"delta":{"content":"你"}}]}', 'data: {"choices":[{"delta":{"content":"好"}}]}', "data: [DONE]", ""].join("\n\n");
	assert.equal(parseResponse(200, openai).text, "你好");
	const claude = [
		'event: message_start\ndata: {"type":"message_start"}',
		'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"你"}}',
		'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"好"}}',
		'event: message_stop\ndata: {"type":"message_stop"}',
		"",
	].join("\r\n\r\n");
	assert.equal(parseResponse(200, claude).text, "你好");
	assert.throws(() => parseResponse(200, 'data: {"error":{"message":"中途出错"}}\n\n'), /上游报错：中途出错/);
});

test("callModel：真的发请求、带上超时与策略，并返回回答", async t => {
	const up = await startUpstream((_, res) => reply(res, { choices: [{ message: { content: "pong" } }] }));
	t.after(() => up.close());
	surge.reset();
	const cfg = relay({ RelayURL: `${up.url}/v1`, Policy: "我的节点", Timeout: "30" });
	assert.deepEqual(await callModel(cfg, [text("ping")]), { text: "pong", toolCalls: [] });
	assert.equal(up.requests[0].url, "/v1/chat/completions");
	assert.equal(surge.calls[0].policy, "我的节点");
	assert.equal(surge.calls[0].timeout, 30);
});

test("callModel：超时 / 连不上 / 上游出错都抛出中文信息", async t => {
	const hang = await startUpstream(() => new Promise(() => {}));
	const bad = await startUpstream((_, res) => reply(res, { error: { message: "密钥无效" } }, 401));
	t.after(() => Promise.all([hang.close(), bad.close()]));
	surge.reset();
	await assert.rejects(callModel(relay({ RelayURL: `${hang.url}/v1` }), [text("x")], { timeout: 1 }), /连不上模型服务/);
	await assert.rejects(callModel(relay({ RelayURL: "http://127.0.0.1:1/v1" }), [text("x")]), /连不上模型服务/);
	await assert.rejects(callModel(relay({ RelayURL: `${bad.url}/v1` }), [text("x")]), error => error instanceof UpstreamError && error.status === 401 && /上游返回 401：密钥无效/.test(error.message));
});

test("callModel：系统提示词最后会附上手机上的当前时间（OpenAI 和 Claude 两种格式、自定义提示词都一样）", async t => {
	const up = await startUpstream((req, res) => reply(res, req.url.endsWith("/messages") ? { type: "message", content: [{ type: "text", text: "ok" }] } : { choices: [{ message: { content: "ok" } }] }));
	t.after(() => up.close());
	surge.reset();
	const now = new Date(2026, 10, 5, 8, 22);
	const line = describeNow(now);
	assert.match(line, /^当前时间：2026年11月5日 星期四 08:22/);

	const openai = relay({ RelayURL: `${up.url}/v1` });
	await callModel(openai, [text("今天什么日子")], { now });
	assert.equal(up.requests[0].body.messages[0].content, `${openai.system}\n\n${line}`);

	const claude = relay({ RelayURL: `${up.url}/v1`, RelayFormat: "anthropic" });
	await callModel(claude, [text("今天什么日子")], { now });
	assert.equal(up.requests[1].body.system, `${claude.system}\n\n${line}`);

	const custom = relay({ RelayURL: `${up.url}/v1`, SystemPrompt: "只说中文" });
	await callModel(custom, [text("今天什么日子")], { now });
	assert.equal(up.requests[2].body.messages[0].content, `只说中文\n\n${line}`);
});

test("callModel：不传 now 时用的是调用那一刻的时间", async t => {
	const up = await startUpstream((_, res) => reply(res, { choices: [{ message: { content: "ok" } }] }));
	t.after(() => up.close());
	surge.reset();
	await callModel(relay({ RelayURL: `${up.url}/v1` }), [text("x")]);
	const system = up.requests[0].body.messages[0].content;
	assert.match(system, /\n\n当前时间：\d{4}年\d{1,2}月\d{1,2}日 星期[日一二三四五六] \d{2}:\d{2}/);
	assert.ok(system.includes(`${new Date().getFullYear()}年`));
});

test("failureText：字符串、Error、带 message 的对象、其它值，都能变成一句话", () => {
	assert.equal(failureText("timeout"), "timeout");
	assert.equal(failureText(new Error("boom")), "boom");
	assert.equal(failureText({ message: "m" }), "m");
	assert.equal(failureText(undefined), "undefined");
	assert.equal(failureText(null), "null");
	assert.equal(failureText(42), "42");
});

test("callModel：可以指定系统提示词（写作工具用自己的），不指定就用 cfg.system；当前时间照样附在后面；Claude 格式也一样", async t => {
	const up = await startUpstream((_, res) => reply(res, { choices: [{ message: { content: "ok" } }], content: [{ type: "text", text: "ok" }] }));
	t.after(() => up.close());
	surge.reset();
	const cfg = relay({ RelayURL: `${up.url}/v1`, SystemPrompt: "默认的提示词" });
	await callModel(cfg, [text("x")]);
	await callModel(cfg, [text("x")], { system: "另一份提示词" });
	const [plain, custom] = up.requests.map(request => request.body.messages[0].content);
	assert.ok(plain.startsWith("默认的提示词\n\n当前时间："));
	assert.ok(custom.startsWith("另一份提示词\n\n当前时间："));
	assert.ok(!custom.includes("默认的提示词"));

	const claude = relay({ RelayURL: `${up.url}/v1`, RelayFormat: "anthropic", SystemPrompt: "默认的提示词" });
	await callModel(claude, [text("x")], { system: "Claude 用的另一份" });
	assert.ok(up.requests[2].body.system.startsWith("Claude 用的另一份\n\n当前时间："));
});

const GOOD = { status: 200, headers: { "content-type": "application/json" } };
const POST = { url: "https://example.com/x", method: "POST", timeout: 30 };

test("fetchWithRetry：连接被对方断开（各种说法）就重发一次，重发的请求和原来的一样，不加 Connection 头", async t => {
	let failure = "";
	const seen = stubHttp(t, "post", (_, callback, count) => (count === 1 ? callback(failure) : callback(null, GOOD, "{}")));
	for (const text of ["Read stream EOF", "read tcp 10.0.0.2:443: connection reset by peer", "Connection reset", "write: broken pipe", "socket hang up", 'Error Domain=LNGCDAsyncSocketErrorDomain Code=7 "Socket closed by remote peer"', "stream closed", "Unexpected end of stream"]) {
		failure = text;
		seen.length = 0;
		const response = await fetchWithRetry({ ...POST, body: "b" });
		assert.equal(response.status, 200, text);
		assert.equal(seen.length, 2, text);
		assert.equal(seen[1].url, POST.url);
		assert.equal(seen[1].body, "b");
		assert.ok(!("Connection" in (seen[1].headers ?? {})), "HTTP/2 上 Connection 是非法的头");
	}
});

test("fetchWithRetry：超时、域名解析、证书这类别的错误不重发", async t => {
	let failure = "";
	const seen = stubHttp(t, "post", (_, callback) => callback(failure));
	for (const text of ["HTTP request timeout", "The request timed out.", "DNS lookup failed", "SSL handshake failed", "context deadline exceeded"]) {
		failure = text;
		seen.length = 0;
		await assert.rejects(fetchWithRetry(POST), error => error === text, text);
		assert.equal(seen.length, 1, text);
	}
});

test("fetchWithRetry：剩下的时间不少于 10 秒才重发，重发的超时就是剩下的秒数；最多重发一次", async t => {
	let alwaysFail = false;
	const seen = stubHttp(t, "post", (_, callback, count) => (alwaysFail || count === 1 ? callback("Read stream EOF") : callback(null, GOOD, "{}")));
	const clock = (...times) => () => times.shift();
	await fetchWithRetry(POST, clock(0, 20_000));
	assert.deepEqual(
		seen.map(options => options.timeout),
		[30, 10],
		"刚好剩 10 秒：重发",
	);

	seen.length = 0;
	await assert.rejects(fetchWithRetry(POST, clock(0, 20_001)), error => error === "Read stream EOF");
	assert.equal(seen.length, 1, "剩不到 10 秒：不重发");

	seen.length = 0;
	alwaysFail = true;
	await assert.rejects(fetchWithRetry(POST), error => error === "Read stream EOF");
	assert.equal(seen.length, 2, "重发之后还失败，就把错误交出去，不再重发");
});

test("callModel：连接被断开会自动重发一次；剩下的时间不够就直接报错", async t => {
	const seen = stubHttp(t, "post", (_, callback, count) => (count === 1 ? callback("Read stream EOF") : callback(null, GOOD, JSON.stringify({ choices: [{ message: { content: "重试成功" } }] }))));
	const cfg = relay({ RelayURL: "https://example.com/v1", Timeout: "30" });
	assert.equal((await callModel(cfg, [text("ping")])).text, "重试成功");
	assert.equal(seen.length, 2);

	seen.length = 0;
	await assert.rejects(callModel(cfg, [text("ping")], { timeout: 5 }), /连不上模型服务：Read stream EOF/);
	assert.equal(seen.length, 1);
});

const BUSY = { status: 503, headers: { "content-type": "application/json" } };
const BUSY_BODY = JSON.stringify({ error: { code: 503, message: "This model is currently experiencing high demand.", status: "UNAVAILABLE" } });
/** 不真等的 pause：记下每次要等多久 */
const pauses = () => {
	const waited = [];
	return { waited, pause: async ms => void waited.push(ms) };
};

test("fetchWithRetry：上游回 503（太忙）就隔 1 秒重发一次，重发的请求和原来的一样；第二次成功就用第二次的响应", async t => {
	const seen = stubHttp(t, "post", (_, callback, count) => (count === 1 ? callback(null, BUSY, BUSY_BODY) : callback(null, GOOD, '{"ok":true}')));
	const { waited, pause } = pauses();
	const response = await fetchWithRetry({ ...POST, body: "b" }, Date.now, pause);
	assert.deepEqual([response.status, response.body], [200, '{"ok":true}']);
	assert.equal(seen.length, 2);
	assert.deepEqual(waited, [1000]);
	assert.equal(seen[1].url, POST.url);
	assert.equal(seen[1].body, "b");
});

test("fetchWithRetry：只有 503 才重发；别的状态码（含 429、500、502、504、529）原样交出去", async t => {
	let status = 0;
	const seen = stubHttp(t, "post", (_, callback) => callback(null, { status, headers: {} }, "{}"));
	const { waited, pause } = pauses();
	for (status of [200, 400, 401, 404, 429, 500, 502, 504, 529]) {
		seen.length = 0;
		assert.equal((await fetchWithRetry(POST, Date.now, pause)).status, status);
		assert.equal(seen.length, 1, String(status));
	}
	assert.deepEqual(waited, []);
});

test("fetchWithRetry：重发之后还是 503，就把第二次的响应交出去，不再重发", async t => {
	const seen = stubHttp(t, "post", (_, callback, count) => callback(null, BUSY, `{"n":${count}}`));
	const { waited, pause } = pauses();
	const response = await fetchWithRetry(POST, Date.now, pause);
	assert.deepEqual([response.status, response.body], [503, '{"n":2}']);
	assert.equal(seen.length, 2);
	assert.deepEqual(waited, [1000]);
});

test("fetchWithRetry：503 时剩下的时间不少于 10 秒才重发，重发的超时是剩下的秒数减去等的 1 秒", async t => {
	const seen = stubHttp(t, "post", (_, callback, count) => (count === 1 ? callback(null, BUSY, BUSY_BODY) : callback(null, GOOD, "{}")));
	const { waited, pause } = pauses();
	const clock = (...times) => () => times.shift();
	await fetchWithRetry(POST, clock(0, 20_000), pause);
	assert.deepEqual(
		seen.map(options => options.timeout),
		[30, 9],
		"刚好剩 10 秒：重发",
	);

	seen.length = 0;
	waited.length = 0;
	const response = await fetchWithRetry(POST, clock(0, 20_001), pause);
	assert.equal(response.status, 503);
	assert.equal(seen.length, 1, "剩不到 10 秒：不重发");
	assert.deepEqual(waited, []);
});

test("callModel：上游回 503 会自动重发一次（这里真等 1 秒），第二次的回答照常用", async t => {
	const seen = stubHttp(t, "post", (_, callback, count) => (count === 1 ? callback(null, BUSY, BUSY_BODY) : callback(null, GOOD, JSON.stringify({ choices: [{ message: { content: "重试成功" } }] }))));
	const cfg = relay({ RelayURL: "https://example.com/v1", Timeout: "30" });
	const started = Date.now();
	assert.equal((await callModel(cfg, [text("ping")])).text, "重试成功");
	assert.ok(Date.now() - started >= 900, "默认真的会等");
	assert.equal(seen.length, 2);
});

test("buildRequest：serverTools 原样接在客户端工具后面，三种接口格式都一样；一个工具都没有就不写 tools", () => {
	const ds = resolveConfig({ Provider: "deepseek", DeepSeekKey: "sk-ds", WebSearch: "1" });
	const body = (cfg, options) => JSON.parse(buildRequest(cfg, "s", [text("搜索 DeepSeek")], options).body);

	assert.deepEqual(body(ds, { serverTools: ds.serverTools }).tools, DEEPSEEK_WEB_TOOLS);
	assert.deepEqual(body(ds, { serverTools: ds.serverTools }).thinking, { type: "disabled" }, "联网搜索要在关思考的情况下用");
	const draw = { type: "function", function: { name: "generate_image", description: IMAGE_TOOL.description, parameters: IMAGE_TOOL.parameters } };
	assert.deepEqual(body(ds, { tools: [IMAGE_TOOL], serverTools: ds.serverTools }).tools, [draw, ...DEEPSEEK_WEB_TOOLS]);

	const web = [{ type: "web_search" }];
	const url = { RelayURL: "https://example.com/v1" };
	assert.deepEqual(body({ ...relay(url), format: "responses" }, { tools: [IMAGE_TOOL], serverTools: web }).tools, [{ type: "function", name: "generate_image", description: IMAGE_TOOL.description, parameters: IMAGE_TOOL.parameters }, ...web]);
	assert.deepEqual(body(relay({ ...url, RelayFormat: "anthropic" }), { tools: [IMAGE_TOOL], serverTools: web }).tools, [{ name: "generate_image", description: IMAGE_TOOL.description, input_schema: IMAGE_TOOL.parameters }, ...web]);

	for (const options of [undefined, {}, { tools: [], serverTools: [] }]) assert.equal("tools" in body(ds, options), false, JSON.stringify(options));
});

test("extractAnnotations / parseResponse：各家格式的网址引用统一成 url_citation，按网址去重、只收 http(s)、最多 MAX_CITATIONS 条；没有引用就没有 annotations", () => {
	const chat = JSON.stringify({
		choices: [
			{
				message: {
					role: "assistant",
					reasoning_content: "思考内容不会出现在结果里",
					content: "DeepSeek V4.1 支持原生搜索。",
					annotations: [
						{ type: "url_citation", url_citation: { url: "https://api-docs.deepseek.com/a", title: "  DeepSeek \n 文档  ", start_index: 0, end_index: 10 } },
						{ type: "url_citation", url_citation: { url: "https://api-docs.deepseek.com/a", title: "重复的网址去掉" } },
						{ type: "url_citation", url_citation: { url: "https://api-docs.deepseek.com/b", title: "" } },
						{ type: "url_citation", url_citation: { url: "ftp://invalid.test/x", title: "不是 http" } },
					],
					server_tool_calls: [{ index: 0, calls: [{ index: 0, type: "deepseek_web_search", status: "completed" }] }],
				},
			},
		],
	});
	// DeepSeek 的响应前面可能有保活用的空行
	assert.deepEqual(parseResponse(200, `\n\n${chat}`), {
		text: "DeepSeek V4.1 支持原生搜索。",
		toolCalls: [],
		annotations: [
			{ type: "url_citation", url_citation: { index: 0, title: "DeepSeek 文档", url: "https://api-docs.deepseek.com/a" } },
			{ type: "url_citation", url_citation: { index: 1, title: "https://api-docs.deepseek.com/b", url: "https://api-docs.deepseek.com/b" } },
		],
	});

	const responses = parseResponse(200, JSON.stringify({ output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "参考", annotations: [{ type: "url_citation", url: "https://openai.com/news", title: "OpenAI News" }] }] }] }));
	assert.deepEqual(responses.annotations, [{ type: "url_citation", url_citation: { index: 0, title: "OpenAI News", url: "https://openai.com/news" } }]);

	// Anthropic 的 content[].citations、web_search_tool_result 和顶层的网址字符串数组（同一个网址只算一条）
	const anthropic = parseResponse(
		200,
		JSON.stringify({
			type: "message",
			content: [
				{ type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://jma.go.jp/weather", title: "日本气象厅" }] },
				{ type: "text", text: "来自 Claude", citations: [{ type: "web_search_result_location", url: "https://anthropic.com/a", title: "Anthropic" }] },
			],
			citations: ["https://perplexity.ai/x", "https://anthropic.com/a"],
		}),
	);
	assert.deepEqual(anthropic.annotations, [
		{ type: "url_citation", url_citation: { index: 0, title: "日本气象厅", url: "https://jma.go.jp/weather" } },
		{ type: "url_citation", url_citation: { index: 1, title: "Anthropic", url: "https://anthropic.com/a" } },
		{ type: "url_citation", url_citation: { index: 2, title: "https://perplexity.ai/x", url: "https://perplexity.ai/x" } },
	]);

	assert.equal(extractAnnotations({ citations: Array.from({ length: MAX_CITATIONS + 5 }, (_, i) => `https://example.com/${i}`) }).length, MAX_CITATIONS);

	// 中转无视 stream:false 返回 SSE 时，各分片里的引用合在一起
	const sse = [
		'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"答"}}',
		'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"citations_delta","citation":{"url":"https://docs.test/1","title":"引用1"}}}',
		"data: [DONE]",
		"",
	].join("\n\n");
	assert.deepEqual(parseResponse(200, sse), { text: "答", toolCalls: [], annotations: [{ type: "url_citation", url_citation: { index: 0, title: "引用1", url: "https://docs.test/1" } }] });

	assert.deepEqual(parseResponse(200, JSON.stringify({ choices: [{ message: { content: "没有引用" } }] })), { text: "没有引用", toolCalls: [] });
	assert.throws(() => parseResponse(200, `\n${JSON.stringify({ error: { message: "midstream failed" } })}`), /上游报错：midstream failed/);
});
