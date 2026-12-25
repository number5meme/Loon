import { $app } from "@nsnanocat/util/lib/app.mjs";
import { Storage as BaseStorage } from "@nsnanocat/util/polyfill/Storage.mjs";
import { fetch as baseFetch } from "@nsnanocat/util/polyfill/fetch.mjs";
import { utf8Bytes, utf8Length } from "./bytes.mjs";

/**
 * 统一从 util（@nsnanocat/util）取用工具，业务代码不直接写 util 的深层路径。
 *
 * 注意：故意不用包入口 `@nsnanocat/util`（index.mjs）。
 * 包入口会在 import 时执行 lib/argument.mjs：
 * - 它在 LogLevel 为 DEBUG 时会把整个 `$argument`（含 API 密钥）打进日志；
 * - 它用的 qs 解析会截断含 `=` 的值，遇到单独的 `%` 还会直接抛错，不适合装密钥和提示词。
 * 所以参数由 src/config.mjs 自己解析，这里只按需引入具体模块。
 */
export { $app };
export { done } from "@nsnanocat/util/lib/done.mjs";
export { time } from "@nsnanocat/util/lib/time.mjs";
export { wait } from "@nsnanocat/util/lib/wait.mjs";
export { Console } from "@nsnanocat/util/polyfill/Console.mjs";

/** util 的 Storage 在 Loon、Stash、Shadowrocket 上删不掉键：Loon 写 undefined 就是删除，Stash 和 Shadowrocket 只能写成空串（读取的地方都认空值） */
export class Storage extends BaseStorage {
	static removeItem(keyName) {
		if (keyName.startsWith("@")) return super.removeItem(keyName);
		if ($app === "Loon") return globalThis.$persistentStore.write(undefined, keyName);
		if ($app === "Stash" || $app === "Shadowrocket") return globalThis.$persistentStore.write("", keyName);
		return super.removeItem(keyName);
	}
}

/**
 * Stash 的 $httpClient 收到字符串请求体时会用 Transfer-Encoding: chunked，而一些公司网关（如 Python BaseHTTP）只认 Content-Length。
 * util 会主动删掉 Content-Length，所以 Stash 的请求自己发。其他平台继续用 util，避免影响已验证过的行为。
 * @param {object} request { url, method, headers, body, timeout, policy, binary-mode }
 * @returns {{ resource: object, method: string }} 传给 $httpClient 的参数和小写方法名
 */
export function stashRequest(request) {
	const { url, headers = {}, body, timeout = 5, policy, "binary-mode": binaryMode } = request;
	const method = (request.method ?? (body !== undefined && body !== null ? "POST" : "GET")).toUpperCase();
	const clean = Object.fromEntries(Object.entries(headers).filter(([name]) => !/^(?:host|:authority|content-length)$/i.test(name)));
	if (body !== undefined && body !== null) {
		const length = typeof body === "string" ? utf8Length(body) : (body.byteLength ?? body.length ?? 0);
		clean["Content-Length"] = String(length);
	}
	if (policy) clean["X-Stash-Selected-Proxy"] = encodeURI(policy);
	const resource = { url, method, headers: clean, timeout: Math.max(1, Number.parseInt(timeout, 10) || 5) };
	// Stash 对字符串体固定用 chunked，即使写了 Content-Length 也不会发；传 Uint8Array 才按固定长度发
	if (body !== undefined && body !== null) resource.body = typeof body === "string" ? utf8Bytes(body) : body;
	if (binaryMode) resource["binary-mode"] = true;
	return { resource, method: method.toLowerCase() };
}

/** 按 Stash 的 $httpClient 回调形式发请求，并整理成项目其他代码使用的响应形状 */
function stashFetch(request) {
	const { resource, method } = stashRequest(request);
	return new Promise((resolve, reject) => {
		globalThis.$httpClient[method](resource, (error, response, body) => {
			if (error) reject(error);
			else {
				response.ok = /^2\d\d$/.test(String(response.status));
				response.statusCode = response.status;
				if (body) {
					response.body = body;
					if (resource["binary-mode"]) response.bodyBytes = body;
				}
				resolve(response);
			}
		});
	});
}

/** util 的 fetch；Stash 单独处理 Content-Length；Quantumult X 要字节（binary-mode）时直接调 $task.fetch 取 */
export function fetch(request) {
	if ($app === "Stash") return stashFetch(request);
	if ($app !== "Quantumult X" || !request["binary-mode"]) return baseFetch(request);
	const { url, method = "GET", headers, policy, timeout = 5 } = request;
	return Promise.race([
		globalThis.$task.fetch({ url, method, headers, ...(policy && { opts: { policy } }) }).then(
			response => ({ ok: response.statusCode >= 200 && response.statusCode < 300, status: response.statusCode, headers: response.headers, bodyBytes: new Uint8Array(response.bodyBytes ?? 0) }),
			reason => Promise.reject(reason?.error ?? reason),
		),
		new Promise((_, reject) => setTimeout(() => reject(new Error("请求超时")), timeout * 1000)),
	]);
}
