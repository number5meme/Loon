/**
 * 服务商地址的整理。放在单独的文件里，config.mjs（解析配置）和 custom.mjs（自定义服务商）都要用，互相引用会绕成圈。
 */

/** Azure OpenAI 没指定 api-version 时用的版本（正式发布的版本） */
export const DEFAULT_AZURE_VERSION = "2024-10-21";

/** Gemini 原生接口的地址前缀（画图用 :generateContent） */
export const GEMINI_ROOT = "https://generativelanguage.googleapis.com/v1beta";

const isHost = host => {
	const pattern = new RegExp(`^https://${host.replaceAll(".", "\\.")}(?:[/:?#]|$)`, "i");
	return url => pattern.test(url.trim());
};

/**
 * 这个地址是不是 Google 的 Gemini 接口（官方的 OpenAI 兼容地址 …/v1beta/openai 也算）。
 * @param {string} url 服务商地址
 * @returns {boolean} 是 generativelanguage.googleapis.com 就返回 true
 */
export const isGeminiURL = isHost("generativelanguage.googleapis.com");

/**
 * 这个地址是不是 OpenAI 官方接口（改图走 JSON 版的 /images/edits）。
 * @param {string} url 服务商地址
 * @returns {boolean} 是 api.openai.com 就返回 true
 */
export const isOpenAIURL = isHost("api.openai.com");

/**
 * 这个地址是不是 xAI（Grok）官方接口（改图走 JSON 版的 /images/edits）。
 * @param {string} url 服务商地址
 * @returns {boolean} 是 api.x.ai 就返回 true
 */
export const isXAIURL = isHost("api.x.ai");

/**
 * 规范中转地址：必须以 http(s):// 开头；只写了域名时自动补 /v1。
 * @param {string} raw 用户填写的地址
 * @returns {string} 规范后的地址；不合法时返回空字符串
 */
export function normalizeRelayURL(raw) {
	const url = raw.trim().replace(/\/+$/, "");
	if (!/^https?:\/\/[^/\s]+/i.test(url)) return "";
	return /^https?:\/\/[^/]+$/i.test(url) ? `${url}/v1` : url;
}

/**
 * 整理 Azure OpenAI 的地址。Azure 的接口是 {资源地址}/openai/deployments/{部署名}/chat/completions?api-version=…，
 * 所以这里只留下资源地址：用户多写的 /openai、/openai/v1、/openai/deployments/…（整条接口地址）都去掉；
 * 地址后面带的 ?api-version=… 单独取出来，没带就用默认版本。不会自动补 /v1（Azure 没有这一段）。
 * @param {string} raw 用户填写的地址
 * @returns {{baseURL:string,apiVersion:string}|null} 资源地址和 api-version；不合法时返回 null
 */
export function normalizeAzureURL(raw) {
	const text = raw.trim();
	const cut = text.indexOf("?");
	const head = (cut < 0 ? text : text.slice(0, cut)).replace(/\/+$/, "");
	if (!/^https?:\/\/[^/\s]+/i.test(head)) return null;
	const query = cut < 0 ? "" : text.slice(cut + 1);
	const version = /(?:^|&)api-version=([^&#\s]+)/i.exec(query)?.[1];
	return { baseURL: head.replace(/\/openai(?:\/(?:deployments\/[^/]+(?:\/.*)?|v1(?:\/.*)?))?$/i, ""), apiVersion: version ?? DEFAULT_AZURE_VERSION };
}
