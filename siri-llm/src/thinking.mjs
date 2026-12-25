import { isGeminiURL } from "./urls.mjs";

/**
 * 各主流模型思考强度档位清单（均对照 2026-12 官方接口文档核实；按从具体到通用排序）。
 *
 * 官方依据：
 * - Gemini（对话与绘图）: https://ai.google.dev/gemini-api/docs/thinking
 *   - gemini-4-neon / gemini-4-hydrogen: low / medium / high(默认) / xhigh（minimal 会 400）
 *   - gemini-4-carbon: low / medium(默认) / high（minimal 会 400）
 *   - gemini-3.8-flash: low / medium(默认) / high
 *   - gemini-3.6-flash: minimal / low / medium(默认) / high
 *   - gemini-3.5-flash-lite / gemini-3.1-flash-lite: minimal(默认) / low / medium / high
 *   - gemini-3-pro: low / high(默认)（不支持 minimal）
 *   - gemini-3.1-pro: low / medium / high(默认)（不支持 minimal）
 *   - gemini-3-flash: minimal / low / medium / high(默认)
 *   - gemini-nano-banana-3 / gemini-nano-banana-2.1: minimal / medium(默认) / high
 *   - gemini-3.1-flash-image / gemini-3.1-flash-lite-image: minimal(默认) / high
 *   - gemini-3-pro-image: 官方固定 high，不支持修改
 * - OpenAI: https://developers.openai.com/api/docs/guides/reasoning
 *   - gpt-6-luna: none / minimal / low / medium(默认) / high / xhigh / max
 *   - gpt-6.2-sol: low / medium(默认) / high / xhigh / max（none 会 400）
 *   - gpt-5.4-pro / gpt-5.2-pro: medium / high(默认) / xhigh（none / low 会 400）
 *   - gpt-5.4 / gpt-5.2（含 mini/nano）: none / low / medium(默认) / high / xhigh
 *   - gpt-5.1: none / low / medium(默认) / high
 *   - gpt-5 / gpt-5-mini / gpt-5-nano: minimal / low / medium(默认) / high
 *   - o1 / o3 / o3-pro / o3-mini / o4-mini: low / medium(默认) / high
 *   - gpt-image* / dall-e*: 绘图接口无思考强度参数
 * - xAI / Grok: https://docs.x.ai/docs/guides/reasoning
 *   - grok-4.7 / grok-4.6: low / medium / high(默认) / xhigh（none 会 400）
 *   - grok-4.5: low / medium / high(默认)（none 会 400，xhigh 按 high 处理）
 *   - grok-4.3: none / low(默认) / medium
 *   - grok-3-mini: low / medium / high
 *   - grok-imagine*: 绘图接口无思考强度参数
 * - Anthropic / Claude: https://docs.claude.com/en/build-with-claude/effort
 *   - 官方 GET /v1/models 优先返回 capabilities.effort / capabilities.thinking 实时能力；以下为未拉取或中转剥离能力字段时的依据表：
 *   - claude-opus-5-5 / claude-haiku-5-5: low / medium(默认) / high / xhigh / max（disabled 会 400）
 *   - claude-sonnet-5-5: between_tools / low / medium / high(默认) / xhigh / max（disabled 会 400）
 *   - claude-fable-5-2 / claude-opus-4-7: low / medium / high(默认) / xhigh / max
 *   - claude-opus-4-6 / claude-sonnet-4-6: off / low / medium / high(默认) / max
 *   - claude-opus-4-5: off / low / medium / high(默认)
 * - DeepSeek: https://api-docs.deepseek.com/guides/thinking_mode
 *   - deepseek-flash / deepseek-v4-pro: none / low / high(默认) / max（脚本自动策略关闭思考以兼容工具与续聊）
 *
 * 未命中本表且接口未返回真实思考档位的模型，前端会切换为手填输入框，由用户直接输入文本。
 */
export const THINKING_CATALOG = [
	// Gemini 绘图
	{ match: "^gemini-3-pro-image", scope: "image", levels: null, fixed: "high", default: "high", note: "官方固定为 high，不支持调整" },
	{ match: "^gemini-3\\.1-flash(?:-lite)?-image", scope: "image", levels: ["minimal", "high"], default: "minimal", preset: "minimal" },
	{ match: "^gemini-nano-banana-(?:3|2\\.1)", scope: "image", levels: ["minimal", "medium", "high"], default: "medium", preset: "minimal" },
	// Gemini 对话
	{ match: "^gemini-4-(?:neon|hydrogen)", scope: "chat", levels: ["low", "medium", "high", "xhigh"], default: "high", preset: "low" },
	{ match: "^gemini-4-carbon", scope: "chat", levels: ["low", "medium", "high"], default: "medium", preset: "low" },
	{ match: "^gemini-3\\.8-flash", scope: "chat", levels: ["low", "medium", "high"], default: "medium", preset: "low" },
	{ match: "^gemini-3\\.6-flash", scope: "chat", levels: ["minimal", "low", "medium", "high"], default: "medium", preset: "low" },
	{ match: "^gemini-3\\.5-flash-lite", scope: "chat", levels: ["minimal", "low", "medium", "high"], default: "minimal" },
	{ match: "^gemini-3\\.1-flash-lite", scope: "chat", levels: ["minimal", "low", "medium", "high"], default: "minimal" },
	{ match: "^gemini-3-pro(?!.*image)", scope: "chat", levels: ["low", "high"], default: "high", preset: "low" },
	{ match: "^gemini-3\\.1-pro(?!.*image)", scope: "chat", levels: ["low", "medium", "high"], default: "high", preset: "low" },
	{ match: "^gemini-3-flash(?!.*image)", scope: "chat", levels: ["minimal", "low", "medium", "high"], default: "high", preset: "low" },
	// OpenAI 绘图与对话
	{ match: "^(?:gpt-image|dall-e)", scope: "image", levels: null, unsupported: true, note: "OpenAI 绘图接口不支持思考强度" },
	{ match: "^gpt-6-luna", scope: "chat", levels: ["none", "minimal", "low", "medium", "high", "xhigh", "max"], default: "medium", preset: "low" },
	{ match: "^gpt-6\\.2-sol", scope: "chat", levels: ["low", "medium", "high", "xhigh", "max"], default: "medium" },
	{ match: "^gpt-5\\.[24]-pro", scope: "chat", levels: ["medium", "high", "xhigh"], default: "high" },
	{ match: "^gpt-5\\.[24](?!-pro)", scope: "chat", levels: ["none", "low", "medium", "high", "xhigh"], default: "medium" },
	{ match: "^gpt-5\\.1", scope: "chat", levels: ["none", "low", "medium", "high"], default: "medium" },
	{ match: "^gpt-5(?:-(?:mini|nano))?(?:$|[-_])", scope: "chat", levels: ["minimal", "low", "medium", "high"], default: "medium" },
	{ match: "^(?:o1|o3|o4-mini)(?:$|[-_])", scope: "chat", levels: ["low", "medium", "high"], default: "medium" },
	// xAI / Grok 绘图与对话
	{ match: "^grok-imagine", scope: "image", levels: null, unsupported: true, note: "Grok 绘图接口不支持思考强度" },
	{ match: "^grok-4\\.[67](?:$|[-_])", scope: "chat", levels: ["low", "medium", "high", "xhigh"], default: "high", preset: "low" },
	{ match: "^grok-4\\.5(?:$|[-_])", scope: "chat", levels: ["low", "medium", "high"], default: "high", preset: "low" },
	{ match: "^grok-4\\.3(?:$|[-_])", scope: "chat", levels: ["none", "low", "medium"], default: "low", preset: "low" },
	{ match: "^grok-3-mini", scope: "chat", levels: ["low", "medium", "high"], default: "low" },
	// Anthropic / Claude 对话
	{ match: "^claude-(?:opus|haiku)-5-5", scope: "chat", levels: ["low", "medium", "high", "xhigh", "max"], default: "medium" },
	{ match: "^claude-sonnet-5-5", scope: "chat", levels: ["between_tools", "low", "medium", "high", "xhigh", "max"], default: "high" },
	{ match: "^claude-(?:fable-5-2|opus-4-7)", scope: "chat", levels: ["low", "medium", "high", "xhigh", "max"], default: "high" },
	{ match: "^claude-(?:opus|sonnet)-4-6", scope: "chat", levels: ["off", "low", "medium", "high", "max"], default: "high" },
	{ match: "^claude-opus-4-5", scope: "chat", levels: ["off", "low", "medium", "high"], default: "high" },
	// DeepSeek 对话
	{ match: "^deepseek-(?:flash|v4-pro)", scope: "chat", levels: ["none", "low", "high", "max"], default: "high", preset: "none", note: "默认关闭思考以兼容工具与续聊；开启后带工具续聊可能被上游拒收" },
];

const ANTHROPIC_EFFORTS = ["low", "medium", "high", "xhigh", "max"];
const OFF_ALIASES = new Set(["off", "none", "disabled"]);

/** 去掉 models/ 或中转前缀（如 google/、openai/）后用于查表 */
const normalizeModelId = model =>
	String(model ?? "")
		.trim()
		.replace(/^models\//i, "")
		.replace(/^[a-z0-9._-]+\//i, "");

/** 把标准/手填思考值转为 Gemini thinkingConfig（纯数字按 thinkingBudget，关闭按 0，其余按大写 thinkingLevel） */
const geminiThinkingConfig = lower => (/^\d+$/.test(lower) ? { thinkingBudget: Number(lower) } : OFF_ALIASES.has(lower) ? { thinkingBudget: 0 } : { thinkingLevel: lower.toUpperCase() });

/**
 * 从 GET /models 返回的单条模型对象里提取真实的思考能力元数据。
 * - Anthropic: capabilities.effort（精确档位）与 capabilities.thinking（types.disabled / between_tools / supported）
 * - Gemini: thinking 布尔值（true/false）
 * 其余服务商接口不返回思考能力，返回 null。
 * @param {unknown} item 模型列表里的单条记录
 * @returns {{levels?:string[],thinking?:boolean}|null} 提取出的能力元数据，没有返回 null
 */
export function extractModelThinking(item) {
	if (!item || typeof item !== "object") return null;
	const cap = item.capabilities;
	if (cap && typeof cap === "object") {
		const effort = cap.effort;
		const thinking = cap.thinking;
		const levels = [];
		if (thinking?.types?.disabled?.supported === true) levels.push("off");
		if (thinking?.types?.between_tools?.supported === true) levels.push("between_tools");
		if (effort?.supported === true) {
			for (const name of ANTHROPIC_EFFORTS) if (effort[name]?.supported === true) levels.push(name);
		}
		if (levels.length > 0) return { levels };
		if (thinking?.supported === false && effort?.supported !== true) return { thinking: false };
	}
	if (typeof item.thinking === "boolean") return { thinking: item.thinking };
	return null;
}

/**
 * 查找指定模型在依据表里的思考规格（供服务端测试或调用方复用）。
 * @param {string} model 模型名
 * @param {"chat"|"image"} [scope] 对话或绘图
 * @returns {object|null} 命中的目录项，未命中返回 null
 */
export function findThinkingEntry(model, scope = "chat") {
	const id = normalizeModelId(model);
	if (!id) return null;
	return THINKING_CATALOG.find(entry => (!entry.scope || entry.scope === scope) && new RegExp(entry.match, "i").test(id)) ?? null;
}

/**
 * 把用户配置的对话思考强度转成对应协议的请求体字段。留空返回 {}（沿用服务商内置自动策略）。
 * @param {{provider:string,format:string,model:string}} cfg 基础配置
 * @param {string} raw ThinkingLevel 参数值
 * @returns {Record<string, unknown>} 要合并进请求体的字段
 */
export function buildChatThinkingBody({ provider, format }, raw) {
	const value = String(raw ?? "").trim();
	if (!value) return {};
	const lower = value.toLowerCase();
	if (format === "gemini") return { generationConfig: { thinkingConfig: geminiThinkingConfig(lower) } };
	if (provider === "deepseek") {
		if (OFF_ALIASES.has(lower)) return { thinking: { type: "disabled" } };
		if (lower === "enabled") return { thinking: { type: "enabled" } };
		return { thinking: { type: "enabled" }, reasoning_effort: lower };
	}
	if (format === "anthropic") {
		if (OFF_ALIASES.has(lower)) return { thinking: { type: "disabled" } };
		if (lower === "between_tools") return { thinking: { type: "between_tools" } };
		if (/^\d+$/.test(lower)) return { thinking: { type: "enabled", budget_tokens: Number(lower) } };
		return { output_config: { effort: lower } };
	}
	const effort = lower === "off" || lower === "disabled" ? "none" : lower;
	if (format === "responses") return { reasoning: { effort } };
	return { reasoning_effort: effort };
}

/**
 * 把用户配置的绘图思考强度转成绘图请求的额外参数。留空返回 null（沿用自动策略）。
 * @param {string} baseURL 绘图服务地址
 * @param {string} raw ImageThinkingLevel 参数值
 * @returns {Record<string, unknown>|null} 要合并进 image.extra 的字段，留空返回 null
 */
export function buildImageThinkingExtra(baseURL, raw) {
	const value = String(raw ?? "").trim();
	if (!value) return null;
	const lower = value.toLowerCase();
	if (isGeminiURL(baseURL)) return { thinkingConfig: geminiThinkingConfig(lower) };
	return { reasoning_effort: lower === "off" || lower === "disabled" ? "none" : lower };
}
