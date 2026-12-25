import { customProviderId, parseProviderId } from "./custom.mjs";
import { GEMINI_ROOT } from "./urls.mjs";

/** DeepSeek 的联网搜索和读链接：由服务商自己执行，请求里只要声明（见 docs/DEVELOPMENT.md） */
export const DEEPSEEK_WEB_TOOLS = [{ type: "deepseek_web_search" }, { type: "deepseek_read_url" }];
/** OpenAI / Grok Responses 的原生联网搜索工具 */
export const RESPONSES_WEB_TOOLS = [{ type: "web_search" }];
/** Gemini 原生 :generateContent 的 Google 搜索工具 */
export const GEMINI_WEB_TOOLS = [{ google_search: {} }];
/** Anthropic Messages 的原生联网搜索工具（部分兼容中转也可为 Gemini 映射 Google Search） */
export const ANTHROPIC_WEB_TOOLS = [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }];

/**
 * 解析当前配置对应的服务端联网搜索工具。
 * - DeepSeek：仅 deepseek-flash 支持，且不能与客户端工具混用（exclusive: true）
 * - Responses 格式（内置 OpenAI / Grok 及中转/自定义）：原生 web_search，可与画图工具共存
 * - Gemini 原生格式：原生 google_search，不能与函数工具混用（exclusive: true）
 * - Claude（anthropic）格式：原生 web_search_20250305；Claude 模型可与画图共存，Gemini 模型走中转 Google Search 时不能混客户端工具（exclusive: true）
 * @param {{provider:string,format:string,model:string}} cfg 基础配置
 * @returns {{tools:object[],exclusive:boolean}|null} 服务端工具及是否与客户端工具互斥；不支持时返回 null
 */
export function resolveServerTools({ provider, format, model }) {
	if (provider === "deepseek") return /^deepseek-flash$/i.test(model) ? { tools: DEEPSEEK_WEB_TOOLS, exclusive: true } : null;
	if (format === "responses") return { tools: RESPONSES_WEB_TOOLS, exclusive: false };
	if (format === "gemini") return { tools: GEMINI_WEB_TOOLS, exclusive: true };
	if (format === "anthropic") return { tools: ANTHROPIC_WEB_TOOLS, exclusive: /gemini/i.test(model) };
	return null;
}

/**
 * 内置服务商表。想再兼容一家，在这里加一行即可（OpenAI 兼容的也可以直接用 relay）。
 *
 * - format "openai"：OpenAI 兼容接口（/chat/completions），绝大多数服务商都是这种
 * - format "anthropic"：Claude 的 Messages 接口（/messages）
 * - arg：模块参数的前缀，如 Grok → GrokKey / GrokModel
 * - vision：模型能否看图。为 false 时，图片会先被换成一句文字说明，避免模型瞎编
 * - textOnly：能看图的服务商里，个别不能看图的型号（模型名匹配就当不能识图）
 * - body：对话请求里固定带的额外参数，参数是模型名，返回 {} 表示不带
 * - serverTools：服务商自己执行的工具（联网搜索之类），参数是模型名，返回要放进 tools 的数组；用户打开 WebSearch 才会带上
 * - site：响应里 continue_url 指向的网页（继续对话的入口）
 * - maxTokensField：设置「最多生成多少 token」时用的字段名，默认 max_tokens
 * - image：这家有画图接口，一般是 OpenAI 风格的 /images/generations（Gemini 例外，走原生接口，见 image.mjs）。
 *   model 是默认模型名，body(model) 返回各家需要额外带的参数。画图和对话共用同一家的密钥
 * - thirdParty：第三方中转（不是官方服务）。Claude 格式时认证头两种都带，见 llm.mjs 的 authHeaders
 *
 * 除了这里的内置服务商，还可以在设置面板里添加自定义服务商（见 custom.mjs），Provider 填 custom:<编号>。
 */
export const PROVIDERS = {
	grok: {
		label: "Grok",
		arg: "Grok",
		format: "responses",
		baseURL: "https://api.x.ai/v1",
		model: "grok-4.7",
		vision: true,
		// 默认强度 high 很慢（官方示例 15 到 47 秒，low 只要 2 到 9 秒）；Responses API 用嵌套对象 reasoning.effort
		body: model => (/^grok-4\.[3-7]$/i.test(model) ? { reasoning: { effort: "low" } } : {}),
		site: "https://grok.com",
		image: { model: "grok-imagine-image-2.0" },
	},
	claude: { label: "Claude", arg: "Claude", format: "anthropic", baseURL: "https://api.anthropic.com/v1", model: "claude-sonnet-5-5", vision: true, site: "https://claude.ai" },
	openai: {
		label: "ChatGPT",
		arg: "OpenAI",
		format: "responses",
		baseURL: "https://api.openai.com/v1",
		model: "gpt-6-luna",
		vision: true,
		// 官方默认 medium 在非流式下偏慢，降到 low；要更深的推理在「思考强度」里选档位
		body: model => (/^gpt-6-luna$/i.test(model) ? { reasoning: { effort: "low" } } : {}),
		site: "https://chatgpt.com",
		// gpt-image 系列默认返回很大的 PNG，改成 JPEG 才放得进 Surge 的本地存储
		image: { model: "gpt-image-2.6-flare", body: model => (model.startsWith("gpt-image") ? { output_format: "jpeg" } : {}) },
	},
	gemini: {
		label: "Gemini",
		arg: "Gemini",
		format: "gemini",
		baseURL: GEMINI_ROOT,
		model: "gemini-3.5-flash-lite",
		vision: true,
		// Gemini 3 / 4 非 lite 型号默认思考强度为 medium / high，非流式下易触发 Siri 与视觉智能超时；flash-lite 默认 minimal 不改
		body: model => (/^(?:models\/)?gemini-[34](?:\.\d+)?-(?!.*(?:lite|image|tts|live))/i.test(model) ? { generationConfig: { thinkingConfig: { thinkingLevel: "LOW" } } } : {}),
		site: "https://gemini.google.com",
		image: { model: "gemini-nano-banana-3" },
	},
	deepseek: {
		label: "DeepSeek",
		arg: "DeepSeek",
		format: "openai",
		baseURL: "https://api.deepseek.com/v1",
		model: "deepseek-flash",
		vision: true,
		textOnly: /^deepseek-v4-pro/i,
		// 默认开思考，而带工具的请求要回传全部历史思考内容，否则 400；关掉思考，和原来的 deepseek-chat 一样
		body: () => ({ thinking: { type: "disabled" } }),
		// 官方文档只列了 deepseek-flash；关思考时是普通联网搜索，回答带引用
		serverTools: model => (/^deepseek-flash$/i.test(model) ? DEEPSEEK_WEB_TOOLS : []),
		site: "https://chat.deepseek.com",
	},
	// 地址、格式、模型名都由用户在模块参数里填
	relay: { label: "中转", arg: "Relay", format: "openai", baseURL: "", model: "", vision: true, site: "", image: { model: "" }, thirdParty: true },
};

/** 没填 Provider 时用哪一家 */
export const DEFAULT_PROVIDER = "grok";

/** 常见的别名 */
const ALIASES = { xai: "grok", anthropic: "claude", gpt: "openai", chatgpt: "openai", google: "gemini", custom: "relay", 中转: "relay" };

/**
 * 把用户填的服务商名字规范成内置名称，或者 custom:<编号>（自定义服务商，在不在由 resolveConfig 再查）。
 * @param {string} value 用户填写的值，不区分大小写
 * @returns {string|null} 内置名称或 custom:<编号>；不认识时返回 null
 */
export function resolveProviderName(value) {
	const name = String(value ?? "")
		.trim()
		.toLowerCase();
	const custom = parseProviderId(name);
	if (custom) return customProviderId(custom);
	const resolved = Object.hasOwn(ALIASES, name) ? ALIASES[name] : name;
	return Object.hasOwn(PROVIDERS, resolved) ? resolved : null;
}
