import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { surge } from "./surge-global.mjs";
import { bytesToBase64 } from "../src/bytes.mjs";
import { IMAGE_HOST, IMAGE_PATH } from "../src/constants.mjs";
import { MAX_EDIT_IMAGES, MAX_IMAGE_BYTES, buildImageRequest, canEditImages, generateImage, inspectImage, parseImageResponse, publishImage, sourceImages } from "../src/image.mjs";
import { loadImage } from "../src/state.mjs";
import { fakeJpeg, fakePng, reply, startFakeProvider, startUpstream, stubHttp } from "./helpers.mjs";

const imageCfg = (baseURL, extra = {}) => ({ ok: true, provider: "relay", label: "中转", baseURL, key: "k-img", model: "img-1", extra });
const storedKeys = () => [...surge.store.keys()].filter(key => key.startsWith("SiriLLMImage_"));

const GOOGLE = "https://generativelanguage.googleapis.com";
const geminiCfg = (model = "gemini-nano-banana-3", baseURL = `${GOOGLE}/v1beta/openai`) => ({ ok: true, provider: "gemini", label: "Gemini", baseURL, key: "AIza-1", model, extra: {} });
const geminiReply = (parts, finishReason = "STOP") => JSON.stringify({ candidates: [{ content: { role: "model", parts }, finishReason }] });
const inline = (data, mimeType = "image/jpeg") => ({ inlineData: { mimeType, data } });

test("buildImageRequest：地址、认证头、请求体（附带各家要求的额外参数）；没有密钥时不发认证头", () => {
	const req = buildImageRequest({ baseURL: "https://api.openai.com/v1/", key: "sk-1", model: "gpt-image-1", extra: { output_format: "jpeg" } }, "a baby penguin");
	assert.equal(req.url, "https://api.openai.com/v1/images/generations");
	assert.equal(req.headers.Authorization, "Bearer sk-1");
	assert.deepEqual(JSON.parse(req.body), { model: "gpt-image-1", prompt: "a baby penguin", output_format: "jpeg" });
	assert.ok(!("Authorization" in buildImageRequest({ baseURL: "https://a.com/v1", key: "", model: "m", extra: {} }, "p").headers));
});

test("buildImageRequest：填了完整对话地址时，画图和改图都从接口前缀拼路径", () => {
	const relay = "https://relay.example.com/api/v1";
	for (const path of ["/chat/completions", "/responses/", "/messages"]) {
		assert.equal(buildImageRequest(imageCfg(relay + path), "p").url, `${relay}/images/generations`, path);
	}
	const photo = { mime: "image/jpeg", data: "QUJD" };
	for (const root of ["https://api.openai.com/v1", "https://api.x.ai/v1"]) {
		assert.equal(buildImageRequest(imageCfg(`${root}/chat/completions`), "p", [photo]).url, `${root}/images/edits`);
	}
});

test("buildImageRequest：Google 的地址走 Gemini 原生的 :generateContent，密钥放 x-goog-api-key，只要图片", () => {
	const req = buildImageRequest(geminiCfg(), "a baby penguin");
	assert.equal(req.url, `${GOOGLE}/v1beta/models/gemini-nano-banana-3:generateContent`);
	assert.equal(req.headers["x-goog-api-key"], "AIza-1");
	assert.ok(!("Authorization" in req.headers));
	assert.deepEqual(JSON.parse(req.body), { contents: [{ role: "user", parts: [{ text: "a baby penguin" }] }], generationConfig: { responseModalities: ["IMAGE"] } });

	// 官方 OpenAI 兼容地址、只写域名、模型名带 models/ 前缀，都落到同一个原生地址
	for (const baseURL of [`${GOOGLE}/v1beta/openai/`, GOOGLE, `${GOOGLE}/v1/`]) {
		assert.equal(buildImageRequest(geminiCfg("models/gemini-3-pro-image", baseURL), "p").url, `${GOOGLE}/v1beta/models/gemini-3-pro-image:generateContent`);
	}
	// 没有密钥不带密钥头；自定义请求头照样带上，也能盖掉默认的
	assert.ok(!("x-goog-api-key" in buildImageRequest({ ...geminiCfg(), key: "" }, "p").headers));
	const custom = buildImageRequest({ ...geminiCfg(), userAgent: "UA/1", headers: { "X-Trace": "1", "x-goog-api-key": "other" } }, "p").headers;
	assert.deepEqual([custom["User-Agent"], custom["X-Trace"], custom["x-goog-api-key"]], ["UA/1", "1", "other"]);
});

test("buildImageRequest：只认 https 的 Google 官方域名；相似的域名、普通中转仍走 /images/generations，密钥不会发给别人", () => {
	for (const baseURL of ["https://generativelanguage.googleapis.com.evil.test/v1", "https://evil.test/generativelanguage.googleapis.com/v1", "http://generativelanguage.googleapis.com/v1", "https://api.openai.com/v1"]) {
		const req = buildImageRequest(geminiCfg("gemini-nano-banana-3", baseURL), "p");
		assert.equal(req.url, `${baseURL}/images/generations`, baseURL);
		assert.ok(!("x-goog-api-key" in req.headers));
		assert.equal(JSON.parse(req.body).prompt, "p");
	}
});

test("parseImageResponse：Gemini 原生返回取第一张正式的图，跳过 thought 草图，兼容 inline_data", () => {
	assert.deepEqual(parseImageResponse(200, geminiReply([{ text: "好的" }, inline("QUJD")])), { b64: "QUJD" });
	assert.deepEqual(parseImageResponse(200, geminiReply([{ thought: true, ...inline("REVG", "image/png") }, inline("QUJD"), inline("R0hJ")])), { b64: "QUJD" });
	assert.deepEqual(parseImageResponse(200, geminiReply([{ inline_data: { mime_type: "image/png", data: "QUJD" } }])), { b64: "QUJD" });
});

test("parseImageResponse：Gemini 没出图时说清原因（被拦截、结束原因、只回了文字）；错误状态码照常带上原文", () => {
	assert.throws(() => parseImageResponse(200, JSON.stringify({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" }, usageMetadata: { promptTokenCount: 9 } })), /上游拦截了这个描述（PROHIBITED_CONTENT），换个说法再试。/, "提示词被拦时 Google 不返回 candidates");
	assert.throws(() => parseImageResponse(200, JSON.stringify({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] })), /上游拦截了这个描述（SAFETY）/);
	assert.throws(() => parseImageResponse(200, geminiReply([], "IMAGE_SAFETY")), /上游没有出图（IMAGE_SAFETY）。/);
	assert.throws(() => parseImageResponse(200, geminiReply([{ text: "抱歉，\n这个我画不了" }], "NO_IMAGE")), /上游没有出图（NO_IMAGE）：抱歉， 这个我画不了/);
	assert.throws(() => parseImageResponse(200, geminiReply([{ text: "我来描述一下这张图" }])), /上游只回了文字，没有出图：我来描述一下这张图/);
	assert.throws(() => parseImageResponse(200, geminiReply([{ thought: true, text: "草稿" }])), /上游没有返回图片。/);
	assert.throws(() => parseImageResponse(200, JSON.stringify({ candidates: [] })), /上游没有返回图片。/);
	assert.throws(() => parseImageResponse(200, geminiReply([{ text: "长".repeat(500) }])), error => error.message.length < 160);
	const notFound = { error: { code: 404, message: "models/gemini-nano-banana-3 is not found for API version v1beta, or is not supported for predict.", status: "NOT_FOUND" } };
	assert.throws(() => parseImageResponse(404, JSON.stringify(notFound)), /上游返回 404：models\/gemini-nano-banana-3 is not found/);
});

test("parseImageResponse：base64、网址、硅基流动的 images[]、另一种 b64 字段", () => {
	assert.deepEqual(parseImageResponse(200, JSON.stringify({ data: [{ b64_json: "QUJD" }] })), { b64: "QUJD" });
	assert.deepEqual(parseImageResponse(200, JSON.stringify({ data: [{ url: "https://x.test/a.png", revised_prompt: "p" }] })), { url: "https://x.test/a.png" });
	assert.deepEqual(parseImageResponse(200, JSON.stringify({ images: [{ url: "https://x.test/b.png" }] })), { url: "https://x.test/b.png" });
	assert.deepEqual(parseImageResponse(200, JSON.stringify({ data: [{ b64: "QUJD" }] })), { b64: "QUJD" });
});

test("parseImageResponse：各种出错情形都给出中文原因", () => {
	assert.throws(() => parseImageResponse(401, JSON.stringify({ error: { message: "invalid key" } })), /上游返回 401：invalid key/);
	assert.throws(() => parseImageResponse(200, JSON.stringify({ error: { message: "内容被拦截" } })), /上游报错：内容被拦截/);
	assert.throws(() => parseImageResponse(200, JSON.stringify({ data: [] })), /上游没有返回图片/);
	assert.throws(() => parseImageResponse(200, JSON.stringify({ data: [{ b64_json: "" }] })), /上游没有返回图片/);
	assert.throws(() => parseImageResponse(200, "<html>"), /上游返回的不是 JSON/);
	assert.throws(() => parseImageResponse(200, "", "application/octet-stream"), /上游返回 200，但内容是空的（Content-Type: application\/octet-stream）/);
	assert.throws(() => parseImageResponse(204, ""), /上游返回 204，但内容是空的。/);
});

test("generateImage：上游返回 200 但内容是空的（被防护拦了），报错里带状态码和 Content-Type", async t => {
	const up = await startFakeProvider({ image: () => ({ bytes: new Uint8Array(0), type: "application/octet-stream" }) });
	t.after(() => up.close());
	surge.reset();
	await assert.rejects(generateImage(imageCfg(`${up.url}/v1`), "p", { timeout: 5 }), /上游返回 200，但内容是空的（Content-Type: application\/octet-stream）。可能是这个入口没开放这个接口/);
});

test("generateImage：上游直接给 base64", async t => {
	const png = fakePng(640, 480, 50);
	const up = await startFakeProvider({ image: () => ({ body: { data: [{ b64_json: bytesToBase64(png) }] } }) });
	t.after(() => up.close());
	surge.reset();
	const bytes = await generateImage(imageCfg(`${up.url}/v1`, { b: 1 }), "a penguin", { timeout: 5, policy: "代理组" });
	assert.deepEqual([...bytes], [...png]);
	assert.equal(up.requests[0].url, "/v1/images/generations");
	assert.deepEqual(up.requests[0].body, { model: "img-1", prompt: "a penguin", b: 1 });
	assert.equal(surge.calls[0].policy, "代理组");
});

test("generateImage：默认带的参数（optionalExtra）被上游拒收时，去掉它再请求一次，和没有这个默认值时的请求一样", async t => {
	const png = fakePng(640, 480, 50);
	const up = await startFakeProvider({ image: req => ("output_format" in req.body ? { status: 400, body: { error: { message: "Unknown parameter: 'output_format'." } } } : { body: { data: [{ b64_json: bytesToBase64(png) }] } }) });
	t.after(() => up.close());
	surge.reset();
	const image = { ...imageCfg(`${up.url}/v1`, { output_format: "jpeg", b: 1 }), optionalExtra: ["output_format"] };
	const bytes = await generateImage(image, "a penguin", { timeout: 5 });
	assert.deepEqual([...bytes], [...png]);
	assert.deepEqual(
		up.requests.map(req => req.body),
		[
			{ model: "img-1", prompt: "a penguin", output_format: "jpeg", b: 1 },
			{ model: "img-1", prompt: "a penguin", b: 1 },
		],
	);
});

test("generateImage：只有默认参数被拒才重试；预设自带的参数、401、重试后还是失败都不多做事，报的是最后一次的原因", async t => {
	const up = await startFakeProvider({ image: req => (req.headers.authorization === "Bearer bad" ? { status: 401, body: { error: { message: "bad key" } } } : { status: 400, body: { error: { message: "blocked by policy" } } }) });
	t.after(() => up.close());
	surge.reset();
	const preset = imageCfg(`${up.url}/v1`, { output_format: "jpeg" });
	const soft = { ...preset, optionalExtra: ["output_format"] };
	await assert.rejects(generateImage(preset, "p", { timeout: 5 }), /上游返回 400：blocked by policy/);
	assert.equal(up.requests.length, 1, "没标成可去掉的参数，不重试");
	await assert.rejects(generateImage({ ...soft, key: "bad" }, "p", { timeout: 5 }), /上游返回 401：bad key/);
	assert.equal(up.requests.length, 2, "401 不是参数的问题，不重试");
	await assert.rejects(generateImage(soft, "p", { timeout: 5 }), /上游返回 400：blocked by policy/);
	assert.equal(up.requests.length, 4, "400 重试了一次，还是失败就报出来");
	assert.ok(!("output_format" in up.requests[3].body));
});

test("generateImage：Google 地址发原生的 :generateContent（不是 /images/generations），从 inlineData 取出图片字节", async t => {
	const jpeg = fakeJpeg(1024, 1024);
	const up = await startUpstream((_, res) => reply(res, geminiReply([{ text: "给你" }, inline(bytesToBase64(jpeg))])));
	t.after(() => {
		surge.route = url => url;
		return up.close();
	});
	surge.reset();
	surge.route = url => url.replace(GOOGLE, up.url);
	const bytes = await generateImage(geminiCfg(), "a penguin", { timeout: 5, policy: "代理组" });
	assert.deepEqual([...bytes], [...jpeg]);
	const [req] = up.requests;
	assert.deepEqual([req.method, req.url], ["POST", "/v1beta/models/gemini-nano-banana-3:generateContent"]);
	assert.equal(req.headers["x-goog-api-key"], "AIza-1");
	assert.equal(req.headers.authorization, undefined);
	assert.deepEqual(req.body, { contents: [{ role: "user", parts: [{ text: "a penguin" }] }], generationConfig: { responseModalities: ["IMAGE"] } });
	assert.equal(surge.calls[0].policy, "代理组");
	assert.equal(inspectImage(bytes).mime, "image/jpeg");
});

test("generateImage：Google 拒绝或只回文字时，报出能看懂的原因", async t => {
	const up = await startUpstream((req, res) => (req.url.includes("nope") ? reply(res, { error: { code: 404, message: "models/nope is not found", status: "NOT_FOUND" } }, 404) : reply(res, geminiReply([{ text: "我只会聊天" }]))));
	t.after(() => {
		surge.route = url => url;
		return up.close();
	});
	surge.reset();
	surge.route = url => url.replace(GOOGLE, up.url);
	await assert.rejects(generateImage(geminiCfg("nope"), "p", { timeout: 5 }), /上游返回 404：models\/nope is not found/);
	await assert.rejects(generateImage(geminiCfg("chat-only"), "p", { timeout: 5 }), /上游只回了文字，没有出图：我只会聊天/);
});

test("generateImage：上游给的是网址，就再下载一次（二进制模式）", async t => {
	const jpeg = fakeJpeg(512, 512);
	const holder = {};
	const up = await startFakeProvider({
		image: () => ({ body: { data: [{ url: `${holder.url}/files/a.jpg` }] } }),
		file: () => ({ bytes: jpeg, type: "image/jpeg" }),
	});
	holder.url = up.url;
	t.after(() => up.close());
	surge.reset();
	const bytes = await generateImage(imageCfg(`${up.url}/v1`), "p", { timeout: 5 });
	assert.deepEqual([...bytes], [...jpeg]);
	const download = surge.calls.at(-1);
	assert.deepEqual([download.method, download["binary-mode"], download.headers.Accept], ["GET", true, "image/*"]);
});

test("generateImage：下载失败、上游报错、连不上、返回空图片都抛出中文信息", async t => {
	const holder = {};
	const up = await startFakeProvider({ image: () => ({ body: { data: [{ url: `${holder.url}/files/missing.png` }] } }), file: () => ({ status: 404, body: {} }) });
	holder.url = up.url;
	const bad = await startFakeProvider({ image: () => ({ status: 401, body: { error: { message: "密钥无效" } } }) });
	const empty = await startFakeProvider({ image: () => ({ body: { data: [{ b64_json: "=" }] } }) });
	t.after(() => Promise.all([up.close(), bad.close(), empty.close()]));
	surge.reset();
	await assert.rejects(generateImage(imageCfg(`${up.url}/v1`), "p", { timeout: 5 }), /下载图片失败：HTTP 404/);
	await assert.rejects(generateImage(imageCfg(`${bad.url}/v1`), "p", { timeout: 5 }), /上游返回 401：密钥无效/);
	await assert.rejects(generateImage(imageCfg(`${empty.url}/v1`), "p", { timeout: 5 }), /返回的图片是空的/);
	await assert.rejects(generateImage(imageCfg("http://127.0.0.1:1/v1"), "p", { timeout: 5 }), /连不上画图服务/);
});

test("publishImage：存进本地存储，地址在千问图片的主机名下，尺寸来自图片本身", () => {
	surge.reset();
	const png = publishImage(fakePng(800, 600));
	assert.match(png.url, new RegExp(`^https://${IMAGE_HOST.replaceAll(".", "\\.")}${IMAGE_PATH}[0-9a-f]{32}\\.png$`));
	assert.deepEqual([png.width, png.height], [800, 600]);
	const id = /([0-9a-f]{32})\.png$/.exec(png.url)[1];
	const saved = JSON.parse(surge.store.get(`SiriLLMImage_${id}`));
	assert.equal(saved.mime, "image/png");
	assert.equal(saved.b64, bytesToBase64(fakePng(800, 600)));

	const jpg = publishImage(fakeJpeg(300, 200));
	assert.match(jpg.url, /\.jpg$/);
	assert.deepEqual([jpg.width, jpg.height], [300, 200]);
});

test("publishImage：认不出的格式、太大的图片都会拒绝，且不留下数据", () => {
	surge.reset();
	assert.throws(() => publishImage(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8])), /格式不支持/);
	assert.throws(() => publishImage(new Uint8Array(MAX_IMAGE_BYTES + 1)), /图片太大（9\.1 MB），超过了本地能存的 9\.0 MB/);
	assert.deepEqual(storedKeys(), []);
});

test("publishImage：只保留最新的 5 张，旧的被删掉", () => {
	surge.reset();
	const ids = Array.from({ length: 7 }, (_, i) => /([0-9a-f]{32})\.png$/.exec(publishImage(fakePng(100 + i, 100)).url)[1]);
	assert.equal(storedKeys().length, 5);
	assert.deepEqual(storedKeys().sort(), ids.slice(2).map(id => `SiriLLMImage_${id}`).sort());
	assert.deepEqual(JSON.parse(surge.store.get("SiriLLM")).images, ids.slice(2).map(id => ({ id, n: 1 })));
});

test("publishImage：超过一块的大图分块存，上限那么大的图也存得下，取回来一字节不差", () => {
	surge.reset();
	const big = fakePng(4000, 3000, 3_000_000);
	const id = /([0-9a-f]{32})\.png$/.exec(publishImage(big).url)[1];
	assert.deepEqual(storedKeys().sort(), [`SiriLLMImage_${id}`, `SiriLLMImage_${id}_1`], "3 MB 的图以前会被拒绝");
	assert.equal(loadImage(id).b64, bytesToBase64(big));

	surge.reset();
	const max = fakePng(8000, 8000, MAX_IMAGE_BYTES - 33);
	assert.equal(max.length, MAX_IMAGE_BYTES);
	const maxId = /([0-9a-f]{32})\.png$/.exec(publishImage(max).url)[1];
	assert.equal(storedKeys().length, 4);
	assert.equal(loadImage(maxId).b64, bytesToBase64(max));
});

test("设置面板里写的图片大小上限，和代码里的一致", () => {
	assert.ok(readFileSync(new URL("../src/web-client.mjs", import.meta.url), "utf8").includes(`图片要小于 ${MAX_IMAGE_BYTES / 1e6} MB`));
});

test("inspectImage：给出格式和尺寸；太大、认不出格式时抛出和发布图片时一样的说明，而且不存任何东西", () => {
	surge.reset();
	assert.deepEqual(inspectImage(fakePng(640, 480)), { mime: "image/png", ext: "png", width: 640, height: 480, known: true });
	assert.deepEqual(inspectImage(fakeJpeg(800, 600)), { mime: "image/jpeg", ext: "jpg", width: 800, height: 600, known: true });
	assert.throws(() => inspectImage(fakePng(8, 8, MAX_IMAGE_BYTES)), /图片太大（9\.1 MB），超过了本地能存的 9\.0 MB/);
	assert.throws(() => inspectImage(Uint8Array.from([1, 2, 3])), /图片格式不支持/);
	assert.equal(storedKeys().length, 0);
	assert.equal(surge.store.has("SiriLLM"), false);
});

test("generateImage：生成和下载被断开都会重发一次；下载只能用生成剩下的时间", async t => {
	const png = fakePng(64, 64);
	const posted = stubHttp(t, "post", (_, callback, count) => {
		if (count === 1) return callback("Read stream EOF");
		setTimeout(() => callback(null, { status: 200, headers: { "content-type": "application/json" } }, JSON.stringify({ data: [{ url: `https://${IMAGE_HOST}/a.png` }] })), 1100);
	});
	const got = stubHttp(t, "get", (_, callback, count) => (count === 1 ? callback("Read stream EOF") : callback(null, { status: 200, headers: { "content-type": "image/png" } }, png)));
	const bytes = await generateImage(imageCfg("https://example.com/v1"), "p", { timeout: 30 });
	assert.deepEqual([...bytes], [...png]);
	assert.equal(posted.length, 2);
	assert.equal(got.length, 2);
	assert.ok(got[0].timeout >= 25 && got[0].timeout <= 28, `下载的时间要扣掉生成用掉的 1.1 秒：${got[0].timeout}`);
	assert.ok(got[1].timeout <= got[0].timeout, "重发下载用的是下载剩下的时间");
});

test("generateImage：生成已经用完了时间，下载也至少给 1 秒", async t => {
	const png = fakePng(64, 64);
	stubHttp(t, "post", (_, callback) => setTimeout(() => callback(null, { status: 200, headers: { "content-type": "application/json" } }, JSON.stringify({ data: [{ url: `https://${IMAGE_HOST}/a.png` }] })), 1100));
	const got = stubHttp(t, "get", (_, callback) => callback(null, { status: 200, headers: { "content-type": "image/png" } }, png));
	await generateImage(imageCfg("https://example.com/v1"), "p", { timeout: 1 });
	assert.deepEqual(
		got.map(options => options.timeout),
		[1],
	);
});

test("sourceImages：只取最近一条带照片的消息且上限 4 张", () => {
	const img = n => ({ type: "image", mime: "image/jpeg", data: `DATA${n}` });
	const messages = [
		{ role: "user", parts: [img(0), { type: "text", text: "旧图" }] },
		{ role: "assistant", parts: [{ type: "text", text: "看到了" }] },
		{ role: "user", parts: [img(1), img(2), img(3), img(4), img(5), { type: "text", text: "新图" }] },
		{ role: "user", parts: [{ type: "text", text: "追问改图" }] },
	];
	assert.equal(sourceImages(messages).length, MAX_EDIT_IMAGES);
	assert.deepEqual(
		sourceImages(messages).map(item => item.data),
		["DATA1", "DATA2", "DATA3", "DATA4"],
	);
	assert.deepEqual(sourceImages([{ role: "user", parts: [{ type: "text", text: "没图" }] }]), []);

	// 本地生成图引用（image_ref）：按 id 从本地存储读回；已被淘汰的引用跳过并继续往前找
	surge.reset();
	const published = publishImage(fakeJpeg(320, 240));
	assert.match(published.id, /^[0-9a-f]{32}$/);
	assert.equal(published.mime, "image/jpeg");
	const withRef = [
		{ role: "user", parts: [img(0), { type: "text", text: "旧图" }] },
		{ role: "assistant", parts: [{ type: "text", text: "画好了" }, { type: "image_ref", id: published.id, mime: published.mime }] },
		{ role: "user", parts: [{ type: "text", text: "给刚才画的图加墨镜" }] },
	];
	const resolved = sourceImages(withRef);
	assert.equal(resolved.length, 1);
	assert.equal(resolved[0].mime, "image/jpeg");
	assert.ok(resolved[0].data.length > 0);

	const evicted = [
		{ role: "user", parts: [img(9), { type: "text", text: "原始照" }] },
		{ role: "assistant", parts: [{ type: "text", text: "过期图" }, { type: "image_ref", id: "00000000000000000000000000000000", mime: "image/jpeg" }] },
	];
	assert.deepEqual(sourceImages(evicted), [{ mime: "image/jpeg", data: "DATA9" }]);
});

test("buildImageRequest（改图）：Gemini 带 inlineData，OpenAI / Grok 走 JSON 版 /images/edits，普通中转直接报错", () => {
	const photo1 = { mime: "image/jpeg", data: "QUJD" };
	const photo2 = { mime: "image/png", data: "REVG" };

	const gem = buildImageRequest(geminiCfg(), "change background to beach", [photo1, photo2]);
	assert.equal(gem.url, `${GOOGLE}/v1beta/models/gemini-nano-banana-3:generateContent`);
	assert.equal(gem.headers["x-goog-api-key"], "AIza-1");
	assert.deepEqual(JSON.parse(gem.body), {
		contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: "QUJD" } }, { inlineData: { mimeType: "image/png", data: "REVG" } }, { text: "change background to beach" }] }],
		generationConfig: { responseModalities: ["IMAGE"] },
	});
	const gemFast = buildImageRequest({ ...geminiCfg(), extra: { thinkingConfig: { thinkingLevel: "MINIMAL" } } }, "add sunglasses", [photo1]);
	assert.deepEqual(JSON.parse(gemFast.body).generationConfig, { responseModalities: ["IMAGE"], thinkingConfig: { thinkingLevel: "MINIMAL" } });

	const oai = buildImageRequest({ baseURL: "https://api.openai.com/v1", key: "sk-o", model: "gpt-image-2.6-flare", extra: { output_format: "jpeg" } }, "add sunglasses", [photo1]);
	assert.equal(oai.url, "https://api.openai.com/v1/images/edits");
	assert.deepEqual(JSON.parse(oai.body), {
		model: "gpt-image-2.6-flare",
		prompt: "add sunglasses",
		images: [{ image_url: "data:image/jpeg;base64,QUJD" }],
		output_format: "jpeg",
	});

	const grokOne = buildImageRequest({ baseURL: "https://api.x.ai/v1", key: "xai-1", model: "grok-imagine-image-2.0", extra: {} }, "anime style", [photo1]);
	assert.equal(grokOne.url, "https://api.x.ai/v1/images/edits");
	assert.deepEqual(JSON.parse(grokOne.body), {
		model: "grok-imagine-image-2.0",
		prompt: "anime style",
		image: { url: "data:image/jpeg;base64,QUJD", type: "image_url" },
	});

	const grokMany = buildImageRequest({ baseURL: "https://api.x.ai/v1", key: "xai-1", model: "grok-imagine-image-2.0", extra: {} }, "merge", [photo1, photo2]);
	assert.deepEqual(JSON.parse(grokMany.body).images, [
		{ url: "data:image/jpeg;base64,QUJD", type: "image_url" },
		{ url: "data:image/png;base64,REVG", type: "image_url" },
	]);
	assert.ok(!("image" in JSON.parse(grokMany.body)));

	for (const baseURL of ["https://relay.example.com/v1", "https://api.openai.com.evil.test/v1", "https://api.x.ai.evil.test/v1", "http://api.openai.com/v1"]) {
		assert.throws(() => buildImageRequest(imageCfg(baseURL), "edit", [photo1]), /当前绘图服务商不支持改图/, baseURL);
	}
});

test("canEditImages：只有 Gemini、ChatGPT、Grok 的官方地址能改图，和 buildImageRequest 的分支一致", () => {
	const photo = { mime: "image/jpeg", data: "QUJD" };
	const urls = [`${GOOGLE}/v1beta`, "https://api.openai.com/v1", "https://api.x.ai/v1", "https://relay.example.com/v1", "https://api.openai.com.evil.test/v1", "http://api.openai.com/v1"];
	assert.deepEqual(
		urls.map(baseURL => canEditImages({ baseURL })),
		[true, true, true, false, false, false],
	);
	for (const baseURL of urls) {
		const build = () => buildImageRequest(imageCfg(baseURL), "edit", [photo]);
		if (canEditImages({ baseURL })) assert.doesNotThrow(build, baseURL);
		else assert.throws(build, /当前绘图服务商不支持改图/, baseURL);
	}
});

test("generateImage（改图）：默认参数被拒、去掉重试时，原图照旧带上", async t => {
	const up = await startFakeProvider({ other: req => ("output_format" in req.body ? { status: 400, body: { error: { message: "Unknown parameter: output_format" } } } : { body: { data: [{ b64_json: bytesToBase64(fakePng(64, 64, 500)) }] } }) });
	t.after(() => {
		surge.route = url => url;
		return up.close();
	});
	surge.reset();
	surge.route = url => url.replace("https://api.openai.com", up.url);
	const image = { ...imageCfg("https://api.openai.com/v1", { output_format: "jpeg" }), model: "gpt-image-1", optionalExtra: ["output_format"] };
	const bytes = await generateImage(image, "add sunglasses", { timeout: 5, images: [{ mime: "image/jpeg", data: "QUJD" }] });
	assert.ok(bytes.length > 0);
	const sent = up.requests.filter(r => r.url.endsWith("/images/edits"));
	assert.equal(sent.length, 2, "第一次带默认参数被拒，第二次去掉它");
	assert.deepEqual(
		sent.map(r => r.body.images),
		[[{ image_url: "data:image/jpeg;base64,QUJD" }], [{ image_url: "data:image/jpeg;base64,QUJD" }]],
	);
	assert.ok("output_format" in sent[0].body && !("output_format" in sent[1].body));
});
