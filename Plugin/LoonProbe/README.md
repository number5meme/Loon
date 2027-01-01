# Loon Probe v0.5.10

<table align="center">
  <tr>
    <th align="center">小号</th>
    <th align="center">中号</th>
    <th align="center">大号</th>
  </tr>
  <tr>
    <td align="center" valign="middle"><img src="Loon-Probe-Small-v0.5.8.png" alt="小号组件（示例数据）" width="180" /></td>
    <td align="center" valign="middle"><img src="Loon-Probe-Medium-v0.5.8.png" alt="中号组件（示例数据）" width="360" /></td>
    <td align="center" valign="middle"><img src="Loon-Probe-Large-v0.5.8.png" alt="大号组件（示例数据）" width="360" /></td>
  </tr>
</table>

> 组件预览为 v0.5.8 示例。

## 安装

安装 [Scripting](https://www.scripting.fun/) 和 [Loon](https://nsloon.app/) 后，点击 [**一键导入 Loon Probe**](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fraw.githubusercontent.com%2Fnumber5meme%2FLoon%2Fmain%2FPlugin%2FLoonProbe%2FLoon-Probe.zip%22%5D)，或在 Scripting 的「远程脚本导入」中手动粘贴以下固定地址：

```
https://raw.githubusercontent.com/number5meme/Loon/main/Plugin/LoonProbe/Loon-Probe.zip
```

## 功能

Loon Probe 是基于 Loon MCP 的本地网络质量监测面板，通过 Scripting 小组件直观呈现网络状态和线路质量。

- **出口监测**：展示当前出口策略、节点及原生 TCP / Web 延迟。
- **运行状态**：查看累计上传、下载、活跃请求及内存占用。
- **多线路监测**：最多监测 12 条线路，同时展示 4 条延迟曲线，支持自定义名称与颜色。
- **延迟趋势**：支持 1–24 小时图表范围、自适应刻度与异常峰值标记。
- **历史统计**：提供最近 24 小时的最高、最低、P50、P95、抖动、失败率、采样成功次数、采样失败次数及最后失败时间（无记录显示 —）；失败率 = 失败次数 ÷ 实际采样次数，含明确 TCP 失败与未取得有效结果的已发起采样，不含未发起的采样。
- **后台采样**：依赖 [LoonProbe.lpx](https://github.com/number5meme/Loon/blob/main/Plugin/LoonProbe/LoonProbe.lpx "LoonProbe.lpx") 插件实现 Cron 定时探测，支持独立设置 Wi-Fi 与蜂窝网络的采样周期。
- **本地存储**：监测数据保存在本机，MCP Key 默认使用 Keychain 管理。

## 版本记录

- **v0.5.10**：详情页历史明细新增各线路最近 24 小时的最后失败时间，无失败记录时显示 —。仅需更新 Scripting，无需更新 Cron 插件。
- **v0.5.9**：统一采样失败率、成功与失败次数的统计口径；使用既有历史重新计算，不将因执行时间不足而未发起的采样计入。仅需更新 Scripting，无需更新 Cron 插件。
- **v0.5.8**：优化深浅色模式下的延迟、异常状态及线路图表对比度，改善长节点名显示与历史统计表；详情页补充峰值标记说明。仅需更新 Scripting，无需更新 Cron 插件。
- **v0.5.7**：统一历史明细采样统计名称，精简说明。仅需更新 Scripting，无需更新 Cron 插件。
- **v0.5.6**：对未取得结果的采样进行有限重试，区分 TCP 失败与未完成采样；历史明细增加未完成次数，带 * 的失败率表示存在未完成采样。已启用后台采样时，需同时更新 Scripting 和 Cron 插件。
- **v0.5.5**：放大小号策略路径与出口节点名称，保留线路间距；微调中号出口信息的视觉重心，使其与 TCP / Web 测速对齐。仅需更新 Scripting，无需更新 Cron 插件。
- **v0.4.8–v0.5.4 · 组件布局**：统一小、中、大号组件的间距、字号及线路配色，简化空状态与错误提示；当前网络采样周期随 Cron 状态展示，优化出口信息与统计区域的排版。
- **v0.4.0–v0.4.7 · 后台采样与设置**：支持 Wi-Fi 与蜂窝网络独立采样周期（默认 3/5 分钟），完善 Cron 安装、更新、授权与卸载流程；优化 MCP 设置和 24 小时历史统计表。
- **v0.3.0–v0.3.9 · 监测与趋势**：支持自定义 MCP 端口、通用出口策略识别、监测设置自动保存和历史清除；提供 1–24 小时图表范围、中值聚合、最新实测点、动态纵轴及峰值标记，保留原始统计口径。
- **v0.1.9–v0.2.9 · 基础面板**：完善 Loon 原生 TCP / Web 测速、独立出口监测、运行状态和多线路趋势；统一图表线型、颜色与坐标，提供小组件刷新及固定导入地址。


