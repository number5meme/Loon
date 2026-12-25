import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveConfig, resolveImageConfig } from "../src/config.mjs";
import { buildImageRequest } from "../src/image.mjs";
import { buildRequest } from "../src/llm.mjs";
import { THINKING_CATALOG, buildChatThinkingBody, buildImageThinkingExtra, extractModelThinking, findThinkingEntry } from "../src/thinking.mjs";

test("THINKING_CATALOG：所有正则合法，按模型名返回官方依据对应的思考档位（兼容 models/ 和中转 vendor/ 前缀）", () => {
	for (const entry of THINKING_CATALOG) assert.doesNotThrow(() => new RegExp(entry.match, "i"), entry.match);

	const cases = [
		["gemini-4-hydrogen", "chat", ["low", "medium", "high", "xhigh"]],
		["models/gemini-4-neon", "chat", ["low", "medium", "high", "xhigh"]],
		["google/gemini-3.5-flash-lite", "chat", ["minimal", "low", "medium", "high"]],
		["gemini-3.8-flash", "chat", ["low", "medium", "high"]],
		["gemini-3.6-flash", "chat", ["minimal", "low", "medium", "high"]],
		["gemini-3.1-pro-preview", "chat", ["low", "medium", "high"]],
		["gemini-3-pro-preview", "chat", ["low", "high"]],
		["gemini-4-carbon", "chat", ["low", "medium", "high"]],
		["gemini-nano-banana-3", "image", ["minimal", "medium", "high"]],
		["gemini-3.1-flash-image-preview", "image", ["minimal", "high"]],
		["gemini-3.1-flash-lite-image", "image", ["minimal", "high"]],
		["gpt-6-luna", "chat", ["none", "minimal", "low", "medium", "high", "xhigh", "max"]],
		["openai/gpt-6.2-sol", "chat", ["low", "medium", "high", "xhigh", "max"]],
		["gpt-5.4-pro", "chat", ["medium", "high", "xhigh"]],
		["gpt-5.4", "chat", ["none", "low", "medium", "high", "xhigh"]],
		["gpt-5.1", "chat", ["none", "low", "medium", "high"]],
		["gpt-5-mini", "chat", ["minimal", "low", "medium", "high"]],
		["o4-mini", "chat", ["low", "medium", "high"]],
		["grok-4.7", "chat", ["low", "medium", "high", "xhigh"]],
		["grok-4.5", "chat", ["low", "medium", "high"]],
		["grok-4.3", "chat", ["none", "low", "medium"]],
		["claude-opus-5-5", "chat", ["low", "medium", "high", "xhigh", "max"]],
		["claude-sonnet-5-5", "chat", ["between_tools", "low", "medium", "high", "xhigh", "max"]],
		["claude-opus-4-6", "chat", ["off", "low", "medium", "high", "max"]],
		["deepseek-flash", "chat", ["none", "low", "high", "max"]],
	];
	for (const [model, scope, expected] of cases) assert.deepEqual(findThinkingEntry(model, scope)?.levels, expected, `${model} (${scope})`);

	assert.equal(findThinkingEntry("gemini-3-pro-image-preview", "image")?.fixed, "high");
	assert.equal(findThinkingEntry("gemini-3-flash-preview", "chat")?.default, "high");
	assert.equal(findThinkingEntry("gpt-6-luna", "chat")?.preset, "low");
	assert.equal(findThinkingEntry("gpt-image-2.6-flare", "image")?.unsupported, true);
	assert.equal(findThinkingEntry("grok-imagine-image-2.0", "image")?.unsupported, true);
	assert.equal(findThinkingEntry("my-unknown-model", "chat"), null, "未知模型不命中表，留给前端手填");
	assert.equal(findThinkingEntry("my-unknown-img", "image"), null);
});

test("extractModelThinking：解析 Claude capabilities.effort/thinking 和 Gemini thinking 布尔值", () => {
	assert.deepEqual(
		extractModelThinking({
			id: "claude-opus-5-5",
			capabilities: {
				thinking: { supported: true, types: { disabled: { supported: false }, between_tools: { supported: false } } },
				effort: { supported: true, low: { supported: true }, medium: { supported: true }, high: { supported: true }, xhigh: { supported: true }, max: { supported: true } },
			},
		}),
		{ levels: ["low", "medium", "high", "xhigh", "max"] },
	);
	assert.deepEqual(
		extractModelThinking({
			id: "claude-sonnet-5-5",
			capabilities: {
				thinking: { supported: true, types: { disabled: { supported: false }, between_tools: { supported: true } } },
				effort: { supported: true, low: { supported: true }, high: { supported: true } },
			},
		}),
		{ levels: ["between_tools", "low", "high"] },
	);
	assert.deepEqual(
		extractModelThinking({
			id: "claude-legacy",
			capabilities: { thinking: { supported: false }, effort: { supported: false } },
		}),
		{ thinking: false },
	);
	assert.deepEqual(extractModelThinking({ name: "models/gemini-4-hydrogen", thinking: true }), { thinking: true });
	assert.deepEqual(extractModelThinking({ name: "models/gemini-2.0-flash", thinking: false }), { thinking: false });
	assert.equal(extractModelThinking({ id: "gpt-6-luna", object: "model" }), null);
});

test("buildChatThinkingBody / resolveConfig：各协议正确映射思考强度；手填自定义值也能透传", () => {
	const gemCfg = resolveConfig({ Provider: "gemini", GeminiKey: "AIza-1", GeminiModel: "gemini-4-hydrogen", ThinkingLevel: "xhigh" });
	assert.deepEqual(JSON.parse(buildRequest(gemCfg, "sys", [{ role: "user", parts: [{ type: "text", text: "hi" }] }]).body).generationConfig, { thinkingConfig: { thinkingLevel: "XHIGH" } });
	assert.deepEqual(buildChatThinkingBody({ provider: "gemini", format: "gemini" }, "2048"), { generationConfig: { thinkingConfig: { thinkingBudget: 2048 } } });
	assert.deepEqual(buildChatThinkingBody({ provider: "gemini", format: "gemini" }, "off"), { generationConfig: { thinkingConfig: { thinkingBudget: 0 } } });

	const grokCfg = resolveConfig({ Provider: "grok", GrokKey: "xai-1", GrokModel: "grok-4.7", ThinkingLevel: "xhigh" });
	assert.deepEqual(JSON.parse(buildRequest(grokCfg, "sys", [{ role: "user", parts: [{ type: "text", text: "hi" }] }]).body).reasoning, { effort: "xhigh" });
	const gptCfg = resolveConfig({ Provider: "openai", OpenAIKey: "sk-o", ThinkingLevel: "high" });
	assert.deepEqual(JSON.parse(buildRequest(gptCfg, "sys", [{ role: "user", parts: [{ type: "text", text: "hi" }] }]).body).reasoning, { effort: "high" }, "思考强度盖过 luna 的默认");

	const claudeCfg = resolveConfig({ Provider: "claude", ClaudeKey: "sk-ant-1", ClaudeModel: "claude-sonnet-5-5", ThinkingLevel: "between_tools" });
	assert.deepEqual(JSON.parse(buildRequest(claudeCfg, "sys", [{ role: "user", parts: [{ type: "text", text: "hi" }] }]).body).thinking, { type: "between_tools" });
	assert.deepEqual(buildChatThinkingBody({ provider: "claude", format: "anthropic" }, "low"), { output_config: { effort: "low" } });

	const dsCfg = resolveConfig({ Provider: "deepseek", DeepSeekKey: "sk-ds-1", ThinkingLevel: "max" });
	const dsBody = JSON.parse(buildRequest(dsCfg, "sys", [{ role: "user", parts: [{ type: "text", text: "hi" }] }]).body);
	assert.deepEqual([dsBody.thinking, dsBody.reasoning_effort], [{ type: "enabled" }, "max"]);

	const relayCfg = resolveConfig({ Provider: "relay", RelayURL: "https://r.test/v1", RelayModel: "custom-thinker", ThinkingLevel: "ultra" });
	assert.equal(JSON.parse(buildRequest(relayCfg, "sys", [{ role: "user", parts: [{ type: "text", text: "hi" }] }]).body).reasoning_effort, "ultra");
});

test("buildImageThinkingExtra / resolveImageConfig：Gemini 绘图显式覆盖思考强度；gemini-3-pro-image 不自动强塞 MINIMAL", () => {
	const autoNano = resolveImageConfig({ ImageProvider: "gemini", GeminiKey: "AIza-1", ImageModel: "gemini-nano-banana-3" });
	assert.deepEqual(autoNano.extra, { thinkingConfig: { thinkingLevel: "MINIMAL" } });
	assert.deepEqual(autoNano.optionalExtra, ["thinkingConfig"]);

	const explicitNano = resolveImageConfig({ ImageProvider: "gemini", GeminiKey: "AIza-1", ImageModel: "gemini-nano-banana-3", ImageThinkingLevel: "high" });
	assert.deepEqual(JSON.parse(buildImageRequest(explicitNano, "a cat").body).generationConfig, { responseModalities: ["IMAGE"], thinkingConfig: { thinkingLevel: "HIGH" } });
	assert.equal(explicitNano.optionalExtra, undefined, "用户显式设置的思考强度不标为可悄悄去掉的 optionalExtra");

	const proImg = resolveImageConfig({ ImageProvider: "gemini", GeminiKey: "AIza-1", ImageModel: "gemini-3-pro-image-preview" });
	assert.deepEqual(proImg.extra, {}, "gemini-3-pro-image 官方固定 high，自动策略不强加 MINIMAL");

	assert.deepEqual(buildImageThinkingExtra("https://relay.test/v1", "medium"), { reasoning_effort: "medium" });
});

test("绘图请求：不支持思考强度的模型忽略显式配置的旧值（内置、中转及自定义服务商）", () => {
	const cases = [
		{ ImageProvider: "openai", OpenAIKey: "k", ImageModel: "gpt-image-2.6-flare" },
		{ ImageProvider: "openai", OpenAIKey: "k" },
		{ ImageProvider: "grok", GrokKey: "k", ImageModel: "grok-imagine-image-2.0" },
		{ ImageProvider: "relay", RelayURL: "https://relay.test/v1", ImageModel: "openai/gpt-image-2.6-flare" },
		{ ImageProvider: "relay", RelayURL: "https://relay.test/v1", ImageModel: "dall-e-3" },
		{ ImageProvider: "custom:ab12cd", CustomIds: "ab12cd", Custom_ab12cd_Format: "responses", Custom_ab12cd_URL: "https://relay.test/v1", ImageModel: "gpt-image-2.6-flare" },
	];
	for (const args of cases) {
		const image = resolveImageConfig({ ...args, ImageThinkingLevel: "low" });
		assert.equal(image.ok, true);
		const body = JSON.parse(buildImageRequest(image, "a cat").body);
		assert.ok(!("reasoning_effort" in body), image.provider + " / " + image.model);
		if (image.model === "gpt-image-2.6-flare") assert.equal(body.output_format, "jpeg");
	}
});

test("绘图请求：固定思考档位的 Gemini 模型也忽略旧设置", () => {
	const image = resolveImageConfig({ ImageProvider: "gemini", GeminiKey: "k", ImageModel: "models/gemini-3-pro-image-preview", ImageThinkingLevel: "low" });
	assert.deepEqual(JSON.parse(buildImageRequest(image, "a cat").body).generationConfig, { responseModalities: ["IMAGE"] });
	assert.equal(image.optionalExtra, undefined);
});

test("绘图请求：未知模型仍允许手填思考强度", () => {
	const image = resolveImageConfig({ ImageProvider: "relay", RelayURL: "https://relay.test/v1", ImageModel: "future-img", ImageThinkingLevel: "ultra" });
	assert.equal(JSON.parse(buildImageRequest(image, "a cat").body).reasoning_effort, "ultra");
});
