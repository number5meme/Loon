import assert from "node:assert/strict";
import { test } from "node:test";
import { surge } from "./surge-global.mjs";
import { imageTasks, runImageTask } from "../src/image-tasks.mjs";
import { fakePng, startFakeProvider } from "./helpers.mjs";

const image = up => ({ provider: "relay", protocol: "sub2api", baseURL: up.url + "/v1", model: "img", key: "test-key", extra: {}, pollSeconds: 0 });
const options = { prompt: "draw", timeout: 10 };
const pending = { task_id: "abc", status: "processing" };

test("自动轮询后下载图片，不发送密钥给文件服务，不保存签名链接", async t => {
	surge.reset();
	const png = fakePng(64, 64, 500);
	const up = await startFakeProvider({
		other: req => req.url.endsWith("/async") ? { status: 202, body: pending } :
			{ body: { ...pending, status: "completed", result: { data: [{ url: up.url + "/files/image?signature=private" }] } } },
		file: () => ({ bytes: png, type: "image/png" }),
	});
	t.after(() => up.close());
	const cfg = { ...image(up), pollSeconds: 10 };
	assert.deepEqual(await runImageTask(cfg, options), png);
	assert.equal(up.requests[1].headers.authorization, "Bearer test-key");
	assert.equal(up.requests[2].headers.authorization, undefined);
	assert.equal(imageTasks(cfg)[0].status, "completed");
	assert.doesNotMatch(surge.store.get("SiriLLMImageTasks"), /test-key|private|draw/);
});

test("未知任务、切换地址、任务号不符及失败均不重新提交", async t => {
	surge.reset();
	let response = { ...pending, task_id: "other" };
	const up = await startFakeProvider({ other: req => ({ body: req.url.endsWith("/async") ? pending : response }) });
	t.after(() => up.close());
	const cfg = image(up);
	assert.equal(await runImageTask(cfg, options), null);
	const query = { id: "abc", timeout: 10 };
	await assert.rejects(runImageTask({ ...cfg, baseURL: up.url + "/other" }, query), /没有这条任务/);
	await assert.rejects(runImageTask(cfg, { ...query, id: "../x" }), /没有这条任务/);
	await assert.rejects(runImageTask(cfg, query), /不匹配/);
	response = { ...pending, status: "failed" };
	await assert.rejects(runImageTask(cfg, query), /异步绘图失败/);
	assert.equal(imageTasks(cfg)[0].status, "failed");
	assert.equal(up.requests.length, 3);
});

test("异步接口关闭时不自动改用同步，也不重发提交请求", async t => {
	surge.reset();
	const up = await startFakeProvider();
	t.after(() => up.close());
	await assert.rejects(runImageTask(image(up), options), /开启异步/);
	assert.equal(up.requests.length, 1);
	assert.deepEqual(imageTasks(image(up)), []);
});
