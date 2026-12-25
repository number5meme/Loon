import { secondsLeft } from "./budget.mjs";
import { Storage, fetch, wait } from "./deps.mjs";
import { buildImageRequest, readImageResult, parseImageResponse } from "./image.mjs";
import { UpstreamError, apiRoot } from "./llm.mjs";

const KEY = "SiriLLMImageTasks";
const DAY = 86400000;
const validId = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(id);

// 适配器负责路径和任务响应。只从本地配置拼查询地址，不向上游返回的查询链接转发密钥。
const protocols = {
	sub2api: {
		submit(request) {
			if (!/\/images\/(generations|edits)$/.test(request.url)) throw new UpstreamError("异步绘图需要 OpenAI 兼容的图片接口。");
			return { ...request, method: "POST", url: request.url + "/async" };
		},
		query(image, id) {
			const { headers } = buildImageRequest(image, "");
			return { method: "GET", headers, url: apiRoot(image.baseURL) + "/images/tasks/" + id };
		},
		parse({ status, body }) {
			if (status === 404) throw new UpstreamError("请确认服务端已开启异步绘图，且任务未过期。");
			if (status < 200 || status >= 300) throw new UpstreamError("异步绘图接口返回 HTTP " + status);
			const data = JSON.parse(body);
			if (!validId(data?.task_id)) throw new UpstreamError("异步绘图没有返回有效任务号。");
			const id = data.task_id;
			if (data.status === "failed") return { id, status: "failed" };
			if (data.status === "completed") return { id, status: "completed", result: parseImageResponse(200, JSON.stringify(data.result ?? {})) };
			if (!["processing", "pending", "queued"].includes(data.status)) throw new UpstreamError("无法识别绘图任务状态。");
			return { id, status: "processing" };
		},
	},
};

const records = () => {
	const list = Storage.getItem(KEY, []);
	return Array.isArray(list) ? list.filter(t => validId(t?.id) && Date.now() - t.created < DAY) : [];
};
const matches = (task, image) => task.provider === image.provider && task.root === apiRoot(image.baseURL) && task.protocol === image.protocol;
export function imageTasks(image) {
	if (!image?.protocol) return [];
	return records().filter(t => matches(t, image)).map(({ id, created, status }) => ({ id, created, status }));
}

function remember(image, task, created) {
	const record = { provider: image.provider, root: apiRoot(image.baseURL), protocol: image.protocol, id: task.id, created, status: task.status };
	const list = records().filter(t => !(matches(t, image) && t.id === task.id));
	list.push(record);
	list.sort((a, b) => b.created - a.created);
	if (Storage.setItem(KEY, list.slice(0, 5)) === false) throw new UpstreamError("绘图任务已提交，本地保存失败。任务号：" + task.id);
}

export const pendingText = "图片正在生成。稍后说「查看刚才的图片」，或在「模型 → 绘图」取回。";
const queryPattern = new RegExp("^(?:请)?(?:查看|取回|看看)(?:刚才|上一张|最近)(?:生成)?的?(?:图片|图|画)[。！？!?]?$");
export const isImageQuery = text => queryPattern.test(text);

// 提交最多一次。只有取得任务号后才轮询；查询和下载失败都允许稍后重取。
export async function runImageTask(image, { prompt, images, id, timeout, policy }) {
	const adapter = Object.hasOwn(protocols, image.protocol) && protocols[image.protocol];
	if (!adapter) throw new UpstreamError("未开启异步绘图。");
	const start = Date.now();
	const left = () => secondsLeft(start, timeout);
	const send = async (request, limit = left()) => {
		const response = await fetch({ ...request, timeout: Math.max(1, Math.min(left(), limit)), ...(policy && { policy }) });
		return adapter.parse(response);
	};
	const existing = id === undefined ? null : imageTasks(image).find(t => t.id === id);
	if (id !== undefined && !existing) throw new UpstreamError("当前绘图服务没有这条任务，可能已过期。");
	const created = existing?.created ?? start;
	let task = existing;
	if (!task) {
		const request = adapter.submit(buildImageRequest(image, prompt, images));
		images = null;
		task = await send(request);
		remember(image, task, created);
	}
	const until = Date.now() + image.pollSeconds * 1000;
	let queryNow = !!existing;
	while (true) {
		if (task.status === "failed") throw new UpstreamError("异步绘图失败，请查看服务端任务记录。");
		if (task.result) {
			if (left() < 1) return null;
			return readImageResult(task.result, { timeout: left(), policy });
		}
		if (!queryNow) {
			if (Date.now() + 2000 > until || left() < 4) return null;
			await wait(2000);
		}
		queryNow = false;
		if (left() < 1) return null;
		const remaining = Math.ceil((until - Date.now()) / 1000);
		const next = await send(adapter.query(image, task.id), existing && !image.pollSeconds ? left() : Math.max(1, remaining));
		if (next.id !== task.id) throw new UpstreamError("绘图任务号不匹配。");
		if (next.status !== task.status) remember(image, next, created);
		task = next;
	}
}
