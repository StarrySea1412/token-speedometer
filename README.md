# 给模型掐秒表 · 造物手记 VOL.25

线上：<https://starrysea1412.github.io/token-speedometer/>

token/s 的那些知识：token 不是字、三个速度（TTFT / 生成 / 聚合）、prefill 与 decode 的两副脾气、KV cache 房租、带宽天花板、batch 交换律、speculative decoding、看不见的 reasoning 账本、自测方法论与假流检测。单页 · 零依赖 · 九枚确定性小样。

## 标本

- **15,287 行真实请求日志**：本机 cc-switch 网关 `proxy_request_logs` 表（2026-11-01～26，codex_session / dsh_session 双源，全部 status 200）。速度统计（TTFT 中位、解码、聚合、首 token 占比、TTFT 随输入分桶）全部由该表实算。
- **当夜流式实测 7 发**（kuaipao · glm-5.3-flash，2026-11-28）：count-1～4 / bigctx-1～2 / 3 发分词校准。逐 chunk 时间戳时间线存于 `verify/timelines.json`，count-1 与 bigctx-1 两组已内嵌进 demos.js 供重放。含 1 发 403 与 1 发 reasoning 烧穿 max_tokens 的原样记录。
- **口径核对到源码**：dsh `event-projection.ts:167`（text/reasoning/tool delta 均计首 token）；cc-switch `response_processor.rs:385`（live 路径自述近似语义）。codex_session 行 1,565 行带 first_token_ms 出自旧版同步，精确测点不可复原，仅用于趋势并已在页脚声明。

## 复跑

`node verify/site.cjs` 跑 1440px / 390px 双档行为断言（九段互动重放 + 算术断言 + 媒体解码 + 溢出扫描）。需要 playwright-core 与本机 Chromium（默认找 `%LOCALAPPDATA%/ms-playwright/chromium-1248`，可用 `CHROME_EXE` 覆盖；或 `PLAYWRIGHT_MODULE` 指向已装 playwright）。

`verify/meter.py` 是当夜的测速仪本体（90 行）：指向自己的渠道（改 BASE/KEY/MODEL 三个常量）即可复测，产出 `meter-result.json` 与 `timelines.json`。

插画经画境 MCP `generate_image`（GPT 系模型）生成并转 WebP；GIF 由 12 帧分镜图集经 `assemble_gif` 本机组装。字体 LXGW 文楷（OFL，见 assets/fonts/OFL.txt）。
