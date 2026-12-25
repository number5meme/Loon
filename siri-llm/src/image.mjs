import { secondsLeft } from "./budget.mjs";
import { base64ToBytes, bytesToBase64, describeImage, randomHex } from "./bytes.mjs";
import { IMAGE_HOST, IMAGE_PATH, USER_AGENT } from "./constants.mjs";
import { headerOf } from "./headers.mjs";
import { UpstreamError, apiRoot, endpoint, errorMessage, failureText, fetchWithRetry, mergeHeaders, notJsonError } from "./llm.mjs";
import { CHUNK_CHARS, MAX_CHUNKS, loadImage, saveImage } from "./state.mjs";
import { GEMINI_ROOT, isGeminiURL, isOpenAIURL, isXAIURL } from "./urls.mjs";

/** 图片原文件的大小上限：最多 MAX_CHUNKS 块，每块 CHUNK_CHARS 个 base64 字符（3 字节变 4 个字符） */
export const MAX_IMAGE_BYTES = (MAX_CHUNKS * CHUNK_CHARS * 3) / 4;
/** 改图时最多带上几张参考照片，避免单次请求体过大 */
export const MAX_EDIT_IMAGES = 4;

/** 字节数 → 一位小数的 MB（向上取，免得「9.0 MB 超过了 9.0 MB」） */
const megabytes = size => (Math.ceil(size / 1e5) / 10).toFixed(1);
const dataUrl = ({ mime, data }) => `data:${mime};base64,${data}`;

/**
 * 取对话里最近一条带照片（或已生成图片引用）的消息中的图片（最多 MAX_EDIT_IMAGES 张），用于基于原图或上一轮生成图改图。
 * 图片引用按 id 从本地存储读回；已被淘汰的引用跳过，继续往前找。
 * @param {{role:string,parts:object[]}[]} messages 内部消息
 * @returns {{mime:string,data:string}[]} 参考照片列表；没有时为空数组
 */
export function sourceImages(messages) {
	for (let index = messages.length - 1; index >= 0; index--) {
		const resolved = [];
		for (const part of messages[index].parts) {
			if (resolved.length >= MAX_EDIT_IMAGES) break;
			if (part.type === "image") resolved.push({ mime: part.mime, data: part.data });
			else if (part.type === "image_ref") {
				const stored = loadImage(part.id);
				if (stored?.b64) resolved.push({ mime: stored.mime || part.mime, data: stored.b64 });
			}
		}
		if (resolved.length > 0) return resolved;
	}
	return [];
}

// 官方接口沿用各自的协议，只有明确授权的其他地址才走 OpenAI JSON 改图。
const usesOpenAIEdit = ({ baseURL, openAIEdit }) => isOpenAIURL(baseURL) || (openAIEdit === true && !isXAIURL(baseURL));
export const canEditImages = image => isGeminiURL(image.baseURL) || usesOpenAIEdit(image) || isXAIURL(image.baseURL);

/** 让对话模型决定「要不要画图/改图、怎么画」的工具。模型调用它，脚本再去请求画图或改图接口 */
export const IMAGE_TOOL = {
	name: "generate_image",
	description: "根据用户的要求生成新图片，或基于对话里用户发来的照片或之前生成的图片进行修改、重绘、换背景、转风格。只在用户明确要求画图、生成图片、修图、改图、换一张图（包括换头像、壁纸）时调用。",
	parameters: {
		type: "object",
		properties: {
			prompt: { type: "string", description: "给绘图模型的详细描述，用英文写：主体、风格、构图、光线、色调；如果是修改原图，明确写出要保留和修改的部分。" },
			caption: { type: "string", description: "用用户的语言写一两句话，向用户说明画了或改了什么。" },
			use_input_images: { type: "boolean", description: "是否基于对话里最近的照片或之前生成的图片修改或参考。改图、修图、换背景、换风格、调整刚画的图时设为 true；画全新无关的图时设为 false。" },
		},
		required: ["prompt", "caption"],
	},
};

function buildOpenAIEditBody(image, prompt, images) {
	return { model: image.model, prompt, images: images.map(img => ({ image_url: dataUrl(img) })), ...image.extra };
}

/**
 * 构造画图或改图请求。地址是 Google 的，走 Gemini 原生的 :generateContent
 * （Nano Banana 只有这一条路；Google 的 OpenAI 兼容层会把 /images/generations 转成已经下线的 Imagen :predict，直接 404）；
 * 其余纯文生图走 OpenAI 风格的 /images/generations；带参考图改图时 OpenAI 和 Grok 走 JSON 版 /images/edits。
 * @param {{baseURL:string,key:string,model:string,extra:object,userAgent?:string,headers?:object}} image resolveConfig 里的 image 配置（自定义服务商的 User-Agent 和额外请求头也会带上）
 * @param {string} prompt 画图或改图用的描述
 * @param {{mime:string,data:string}[]} [images] 要修改的参考照片；为空时走文生图
 * @returns {{url:string,headers:Record<string,string>,body:string}} 请求
 * @throws {UpstreamError} 带参考图但当前绘图服务商不支持改图时
 */
export function buildImageRequest(image, prompt, images = []) {
	const headers = { "Content-Type": "application/json", Accept: "application/json", "User-Agent": image.userAgent || USER_AGENT };
	if (isGeminiURL(image.baseURL)) {
		const parts = [...images.map(({ mime, data }) => ({ inlineData: { mimeType: mime, data } })), { text: prompt }];
		return {
			url: `${GEMINI_ROOT}/models/${encodeURIComponent(image.model.replace(/^models\//, ""))}:generateContent`,
			headers: mergeHeaders({ ...headers, ...(image.key && { "x-goog-api-key": image.key }) }, image.headers),
			body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["IMAGE"], ...image.extra } }),
		};
	}
	const root = apiRoot(image.baseURL);
	const auth = mergeHeaders({ ...headers, ...(image.key && { Authorization: `Bearer ${image.key}` }) }, image.headers);
	if (images.length > 0) {
		if (usesOpenAIEdit(image)) {
			return {
				url: endpoint(root, "/images/edits"),
				headers: auth,
				body: JSON.stringify(buildOpenAIEditBody(image, prompt, images)),
			};
		}
		if (isXAIURL(image.baseURL)) {
			const ref = images.length === 1 ? { image: { url: dataUrl(images[0]), type: "image_url" } } : { images: images.map(img => ({ url: dataUrl(img), type: "image_url" })) };
			return {
				url: endpoint(root, "/images/edits"),
				headers: auth,
				body: JSON.stringify({ model: image.model, prompt, ...ref, ...image.extra }),
			};
		}
		throw new UpstreamError("当前绘图服务商不支持改图（兼容 OpenAI JSON 改图的中转可在「模型 → 绘图」开启中转改图）。");
	}
	return {
		url: endpoint(root, "/images/generations"),
		headers: auth,
		body: JSON.stringify({ model: image.model, prompt, ...image.extra }),
	};
}

/**
 * 读 Gemini 原生接口的返回：取第一张图（跳过 thought 草图）；没有图时，把拦截原因、结束原因、模型回的文字说清楚。
 * @param {object} json 响应体
 * @returns {{b64:string}} 图片的 base64 内容
 * @throws {UpstreamError} 返回里没有图片时
 */
function geminiImage(json) {
	const candidate = json.candidates?.[0];
	const parts = candidate?.content?.parts ?? [];
	for (const part of parts) {
		const blob = part.inlineData ?? part.inline_data;
		if (!part.thought && blob?.data) return { b64: blob.data };
	}
	const blocked = json.promptFeedback?.blockReason;
	if (blocked) throw new UpstreamError(`上游拦截了这个描述（${blocked}），换个说法再试。`);
	const said = parts
		.filter(part => !part.thought && typeof part.text === "string")
		.map(part => part.text)
		.join(" ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 120);
	const reason = candidate?.finishReason;
	if (reason && reason !== "STOP") throw new UpstreamError(`上游没有出图（${reason}）${said ? `：${said}` : "。"}`);
	throw new UpstreamError(said ? `上游只回了文字，没有出图：${said}` : "上游没有返回图片。");
}

/**
 * 解析画图接口的返回：可能是 base64（gpt-image、Gemini），也可能是图片网址（Grok、部分中转）。
 * @param {number} status HTTP 状态码
 * @param {string} body 响应体文本
 * @param {string} [contentType] 响应的 Content-Type（只用在「内容是空的」的报错里）
 * @returns {{b64?:string,url?:string}} 图片的 base64 内容或网址
 * @throws {UpstreamError} 状态码不是 2xx、返回里没有图片时
 */
export function parseImageResponse(status, body, contentType) {
	if (status < 200 || status >= 300) throw new UpstreamError(`上游返回 ${status}：${errorMessage(body)}`, status);
	let json;
	try {
		json = JSON.parse(body);
	} catch {
		throw notJsonError(status, body, contentType);
	}
	if (json.error) throw new UpstreamError(`上游报错：${errorMessage(JSON.stringify(json))}`);
	if (Array.isArray(json.candidates) || json.promptFeedback) return geminiImage(json);
	// OpenAI 风格是 data[]；硅基流动等是 images[]
	const item = json.data?.[0] ?? json.images?.[0];
	if (item?.b64_json || item?.b64) return { b64: item.b64_json ?? item.b64 };
	if (typeof item?.url === "string") return { url: item.url };
	throw new UpstreamError("上游没有返回图片。");
}

/**
 * 下载一张图片。
 * @param {string} url 图片网址
 * @param {{timeout:number,policy?:string}} options 超时（秒）和请求用的策略
 * @returns {Promise<Uint8Array>} 图片字节
 * @throws {UpstreamError} 下载失败时
 */
async function downloadImage(url, { timeout, policy }) {
	let response;
	try {
		response = await fetchWithRetry({ url, method: "GET", headers: { Accept: "image/*", "User-Agent": USER_AGENT }, timeout, "binary-mode": true, ...(policy && { policy }) });
	} catch (error) {
		throw new UpstreamError(`下载图片失败：${failureText(error)}`);
	}
	if (response.status < 200 || response.status >= 300) throw new UpstreamError(`下载图片失败：HTTP ${response.status}`, response.status);
	const data = response.bodyBytes ?? response.body;
	if (!ArrayBuffer.isView(data)) throw new UpstreamError("下载图片失败：拿到的不是图片数据。");
	return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

/**
 * 请求画图或改图接口，读出结果（图片内容或网址）。
 * @param {object} image resolveConfig 里的 image 配置
 * @param {string} prompt 画图或改图用的描述
 * @param {{timeout:number,policy?:string,images?:{mime:string,data:string}[]}} options 请求能用多少秒、请求策略，以及可选的参考照片
 * @returns {Promise<{b64?:string,url?:string}>} 图片的 base64 内容或下载网址
 * @throws {UpstreamError} 请求失败、不支持改图、返回里没有图片时
 */
async function requestImage(image, prompt, { timeout, policy, images = [] }) {
	const request = buildImageRequest(image, prompt, images);
	let response;
	try {
		response = await fetchWithRetry({ ...request, method: "POST", timeout, ...(policy && { policy }) });
	} catch (error) {
		throw new UpstreamError(`连不上画图服务：${failureText(error)}`);
	}
	return parseImageResponse(response.status, typeof response.body === "string" ? response.body : "", headerOf(response.headers, "content-type"));
}

/**
 * 调用画图或改图接口，拿到图片字节。默认带的参数（optionalExtra）上游不认、回 400 / 422 时，去掉它再请求一次，和没有这个默认值时的请求一样。
 * @param {object} image resolveConfig 里的 image 配置（ok 为 true 的那种）
 * @param {string} prompt 画图或改图用的描述
 * @param {{timeout:number,policy?:string,images?:{mime:string,data:string}[]}} options 生成加下载一共能用多少秒、请求策略，以及可选的参考照片
 * @returns {Promise<Uint8Array>} 图片字节
 * @throws {UpstreamError} 请求失败、不支持改图、返回里没有图片时
 */
export async function generateImage(image, prompt, options = {}) {
	let { timeout, policy, images = [] } = options;
	options = null;
	const started = Date.now();
	let result;
	try {
		result = await requestImage(image, prompt, { timeout, policy, images });
	} catch (error) {
		const optional = (image.optionalExtra ?? []).filter(key => key in image.extra);
		if (optional.length === 0 || ![400, 422].includes(error.status)) throw error;
		const extra = Object.fromEntries(Object.entries(image.extra).filter(([key]) => !optional.includes(key)));
		result = await requestImage({ ...image, extra }, prompt, { timeout: Math.max(1, secondsLeft(started, timeout)), policy, images });
	}
	// 上游响应已拿到，解码或下载新图前释放旧图引用，降低代理扩展峰值内存
	images = null;
	// 下载只能用生成剩下的时间，两段加起来不能超过总时限
	const left = Math.max(1, secondsLeft(started, timeout));
	return readImageResult(result, { timeout: left, policy });
}

export async function readImageResult(result, options) {
	const bytes = result.b64 ? base64ToBytes(result.b64) : await downloadImage(result.url, options);
	if (bytes.length === 0) throw new UpstreamError("上游返回的图片是空的。");
	return bytes;
}

/**
 * 检查图片能不能真正用上：大小要放得进 Surge 的本地存储，格式要是 Siri 认的三种。
 * @param {Uint8Array} bytes 图片字节
 * @returns {{mime:string,ext:string,width:number,height:number,known:boolean}} 图片格式和尺寸
 * @throws {UpstreamError} 图片太大或格式不支持时
 */
export function inspectImage(bytes) {
	if (bytes.length > MAX_IMAGE_BYTES) throw new UpstreamError(`图片太大（${megabytes(bytes.length)} MB），超过了本地能存的 ${megabytes(MAX_IMAGE_BYTES)} MB。请换更小的尺寸，或让绘图服务返回 JPEG。`);
	const info = describeImage(bytes);
	if (!info.known) throw new UpstreamError("上游返回的图片格式不支持（只支持 PNG、JPEG、WebP）。");
	return info;
}

/**
 * 把图片存进 Surge 本地存储，并给出让 Siri 来取的地址。
 * 这个地址在千问图片所在的主机名下，会被模块里的图片脚本拦下并直接返回存好的图片，不会真的访问外网。
 * @param {Uint8Array} bytes 图片字节
 * @returns {{id:string,mime:string,url:string,width:number,height:number}} 图片编号、格式、本地图片地址和图片尺寸
 * @throws {UpstreamError} 图片太大或格式不支持时
 */
export function publishImage(bytes) {
	const info = inspectImage(bytes);
	const id = randomHex(32);
	saveImage({ id, mime: info.mime, b64: bytesToBase64(bytes) });
	return { id, mime: info.mime, url: `https://${IMAGE_HOST}${IMAGE_PATH}${id}.${info.ext}`, width: info.width, height: info.height };
}
