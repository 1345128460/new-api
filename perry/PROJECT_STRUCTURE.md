# new-api 项目结构详细分析

> 生成日期：2026-11-26
> 项目定位：**自托管 AI 网关（AI Gateway）** —— 连接 OpenAI、Anthropic、Gemini、Azure、AWS Bedrock、Vertex AI、DeepSeek、通义千问等 40+ 上游模型服务商，对客户端暴露统一 API，集中管理路由、访问控制、用量与成本，自带 Web 管理控制台。
> 主模块：`github.com/QuantumNous/new-api`

---

## 目录

- [一、总体架构与技术栈](#一总体架构与技术栈)
- [二、根目录总览](#二根目录总览)
- [三、Go 后端主模块](#三go-后端主模块)
  - [3.1 main.go 启动流程](#31-maingo-启动流程)
  - [3.2 router/ 路由层](#32-router-路由层)
  - [3.3 middleware/ 中间件层](#33-middleware-中间件层)
  - [3.4 controller/ 控制器层](#34-controller-控制器层)
  - [3.5 model/ 数据模型与数据库初始化](#35-model-数据模型与数据库初始化)
  - [3.6 relay/ 中继转发核心](#36-relay-中继转发核心)
  - [3.7 service/ 服务层](#37-service-服务层)
  - [3.8 setting/ 可热更新配置](#38-setting-可热更新配置)
  - [3.9 common/ 全局基础设施](#39-common-全局基础设施)
  - [3.10 其他目录（constant / dto / types / oauth / pkg / plugins / i18n / logger）](#310-其他目录)
- [四、独立子模块 relaykit/（协议转换库）](#四独立子模块-relaykit)
- [五、独立子模块 tokenkit/（Token 计数库）](#五独立子模块-tokenkit)
- [六、前端 web/（React 19 控制台）](#六前端-webreact-19-控制台)
- [七、桌面封装 electron/](#七桌面封装-electron)
- [八、部署与运维](#八部署与运维)
- [九、测试与文档](#九测试与文档)
- [十、主要依赖清单](#十主要依赖清单)
- [十一、请求链路图示](#十一请求链路图示)

---

## 一、总体架构与技术栈

### 技术栈

| 层 | 技术 |
|---|---|
| 后端语言 | Go 1.26（根模块、tokenkit），Go 1.25.1（relaykit） |
| Web 框架 | Gin v1.9.1 + gin-contrib（cors/gzip/static/sse） |
| ORM | GORM v2 v1.25.12 |
| 数据库 | 主库：SQLite（默认）/ MySQL ≥5.7.8 / PostgreSQL ≥9.6；日志库：可独立配置，支持 ClickHouse |
| 缓存 | Redis（go-redis v8）+ 进程内内存缓存 |
| 权限 | Casbin v2（`service/authz/`） |
| 认证 | Session、API Token、Personal Access Token、JWT、WebAuthn/Passkey、TOTP 2FA、OAuth/OIDC、Telegram/微信、Cloudflare Turnstile |
| 支付 | Stripe、ePay、Waffo、Creem、Waffo-Pancake |
| 插件 | JavaScript 任务插件（moejs 运行时，`pkg/jsplugin/`） |
| 前端 | React 19 + TypeScript + Rsbuild 2 + TanStack Router/Query/Table + Zustand + Base UI + Tailwind CSS 4 |
| 前端包管理 | Bun（优先于 npm/yarn/pnpm） |
| 桌面端 | Electron（Windows/macOS/Linux，带系统托盘） |
| 观测 | Prometheus、Pyroscope、pprof、gopsutil、自研 perf_metrics |

### 多模块布局（Go Workspace + replace）

```
new-api/                  ← 根模块（网关主体：管理 API、relay、计费、后台任务）
├── relaykit/             ← 独立 Go 模块：中继协议 DTO 与格式转换库
├── tokenkit/             ← 独立 Go 模块：本地 token 计数与估算库
└── web/                  ← React 前端（构建产物 web/dist 被 go:embed 嵌入二进制）
```

> ⚠️ 架构约束：`relaykit/` 与 `tokenkit/` 必须保持独立可构建（`GOWORK=off go build ./...`），不得反向依赖根模块；`tokenkit` 不得依赖 `relaykit`。

---

## 二、根目录总览

```
new-api/
├── main.go                  # 程序入口（含 CLI 分支与 InitResources 初始化）
├── go.mod / go.sum          # 根模块定义（replace 本地 relaykit/tokenkit）
├── makefile                 # 构建/开发/测试目标
├── Dockerfile               # 生产镜像（三阶段：bun 前端 → Go 后端 → debian 运行时）
├── Dockerfile.dev           # 开发镜像（仅后端）
├── docker-compose.yml       # 生产编排（new-api + redis + postgres）
├── docker-compose.dev.yml   # 前端开发编排（Rsbuild dev server 5173 → 代理 3000）
├── new-api.service          # systemd 部署模板
├── VERSION                  # 空文件，CI 构建时注入
├── AGENTS.md / CLAUDE.md    # AI 编码代理的项目约定
├── README*.md               # 多语言说明（en/fr/ja/zh_CN/zh_TW）
│
├── router/       # 路由注册（21 个 .go）
├── middleware/   # Gin 中间件（43 个 .go）
├── controller/   # 控制器（142 个 .go）
├── model/        # GORM 模型 + 数据库初始化/迁移（123 个 .go）
├── service/      # 业务服务（122 个 .go）
├── relay/        # 中继转发核心（288 个 .go，含各 provider 适配器）
├── common/       # 全局基础设施（72 个 .go）
├── setting/      # 可热更新配置模块（68 个 .go）
├── constant/     # 纯常量定义（15 个 .go）
├── dto/          # 任务/插件类 DTO
├── types/        # host 侧共享类型
├── oauth/        # OAuth 登录提供方（github/discord/linuxdo/oidc/telegram/自定义）
├── pkg/          # 可复用子库（jsplugin、wsmanager、billingexpr 等）
├── plugins/      # 内置 JS 插件（任务插件脚本）
├── i18n/         # 后端国际化初始化（go-i18n，en/zh-CN/zh-TW）
├── logger/       # 统一日志门面
├── relaykit/     # 独立模块：协议转换
├── tokenkit/     # 独立模块：token 计数
├── web/          # React 前端（约 1500 个 ts/tsx 文件）
├── electron/     # 桌面封装
├── docs/         # 文档（认证、插件 API、OpenAPI 规格、翻译术语表等）
├── e2e/          # 端到端测试（jsplugin 批处理链路）
├── assets/ bin/  # 资源与二进制输出
└── perry/        # 本文档所在目录
```

---

## 三、Go 后端主模块

### 3.1 main.go 启动流程

入口 `main.go` 包含 `InitResources()` 初始化函数与 `main()` 两部分：

**CLI 分支**：`./new-api plugin` 进入 JS 插件 CLI（`pkg/jsplugin.RunCLI`）。

**InitResources()（串行初始化）**：

1. `godotenv.Load(".env")` → `common.InitEnv()` 加载环境变量
2. `logger.SetupLogger()` 日志
3. `ratio_setting.InitRatioSettings()` 倍率/定价设置
4. `service.InitHttpClient()` HTTP 客户端
5. **`model.InitDB()`** 主数据库（含 AutoMigrate 与定制迁移）
6. `service.ReadStartupSyncRevisions()` → `authz.Init(model.DB)` Casbin 授权初始化
7. `model.InitPasswordEncryption()`（可选）、`model.CheckSetup()` 首次安装检测
8. master 节点迁移退役前端选项/敏感词 → `model.InitOptionMap()` 选项加载
9. `common.CleanupOldCacheFiles()` → **`model.InitLogDB()`** 日志库
10. **`common.InitRedisClient()`** Redis
11. `perfmetrics.Init()`、`common.StartSystemMonitor()`、`i18n.Init()`、`oauth.LoadCustomProviders()`、`service.StartAuthArtifactCleanup()`

**main() 后续**：

- Redis 开启时启用内存缓存 → `model.InitChannelCache()` + `go model.SyncChannelCache()`
- `wsmanager.StartSubscriber()` WebSocket 订阅、`model.GetPricing()` 预热定价
- 注册多节点同步 Topic（options / channels / authz / plugins / oauth / models / plans）→ `service.StartNodeSync()`
- **后台任务 goroutine**：`SyncOptions`（配置热更新）、`SyncTaskPlugins`、`authz.StartPolicySync`、`model.UpdateQuotaData`（看板）、Codex 凭证自动刷新、插件凭证刷新、订阅配额重置、系统实例上报
- 注入 relay 任务适配器工厂（解 service→relay 循环依赖）→ `controller.RegisterScheduledSystemTasks()` + `service.StartSystemTaskRunner()`（渠道测试/余额更新/上游模型更新/异步任务轮询，DB 租约去重实现多节点单实例执行）
- 可选 `BATCH_UPDATE_ENABLED` → `model.InitBatchUpdater()`；`ENABLE_PPROF` → pprof + `common.Monitor()`；Pyroscope 接入
- **HTTP 服务**：`gin.New()` → `ConfigureTrustedProxies` → 全局中间件（`PanicRecover`、`RequestId`、`Version`、`I18n`、`SetUpLogger`）→ 注入 Umami / Google Analytics → **`router.SetRouter()`** → 启动监听
- **优雅退出**：SIGINT/SIGTERM → 限时 Shutdown（照顾 SSE 长连接）→ `model.SaveQuotaDataCache()` 看板数据落库 → `model.CloseDB()`
- **内嵌前端**：`//go:embed web/dist`（`buildFS` / `indexPage`），单二进制即可部署

### 3.2 router/ 路由层

入口 `router/main.go` → `SetRouter()` 依次注册：

| 文件 | 职责 |
|---|---|
| `api-router.go` | 最大路由文件。管理/控制台 API，根组 `/api`：`/user`、`/subscription`(+`/admin`)、`/option`、`/custom-oauth-provider`、`/performance`、`/ratio_sync`、`/plugin/task` + `/request_plugin`、`/token`、`/usage`、`/redemption`、`/log`、`/system-task`、`/system-info`、`/data`、`/group`、`/prefill_group`、`/mj`、`/task`、`/vendors`、`/models`、`/deployments`、`/perf-metrics` 等 |
| `channel-router.go` | `/channel` 渠道管理 API |
| `authz-router.go` | `/authz` 权限管理 API |
| `relay-router.go` | relay API：`/v1/models`、`/v1beta/models`（Gemini 原生）、`/v1beta/openai/models`（Gemini 兼容）、`/pg`（Playground）、`/v1`（OpenAI 兼容，ws/http 两路）、`/mj` + `/:mode/mj`（Midjourney）、`/v1beta`（Gemini relay） |
| `dashboard.go` | OpenAI 风格计费查询 `/dashboard/billing/subscription|usage`（TokenAuth + 全局限流 + CORS） |
| `task-router.go` | `/v1/tasks`（submit / read / content 三组，异步任务提交/查询/取产物） |
| `video-router.go` | `/v1` 视频生成接口 |
| `task-plugin-protocol-router.go` | 任务插件协议路由 |
| `plugin-router.go` | JS 插件动态路由分发（返回 pluginDispatcher） |
| `web-router.go` | 前端静态资源服务；设置了 `FRONTEND_BASE_URL` 时改为 301 重定向 |

**relay 链典型中间件顺序**：

```
CORS → DecompressRequestMiddleware → BodyStorageCleanup → StatsMiddleware
→ RouteTag("relay") → SystemPerformanceCheck → TokenAuth → ModelRequestRateLimit → Distribute(渠道分发)
```

### 3.3 middleware/ 中间件层

**认证/鉴权**

- `auth.go` —— 核心认证：`authHelper`（session / access token 双通道）、`UserAuth` / `AdminAuth` / `RootAuth` 角色门禁、`WssAuth`、`TokenAuth`（API token 鉴权，`SetupContextForToken` 注入 token 上下文）
- `access_token_routes.go` —— 访问令牌的细粒度路由权限
- `secure_verification.go` —— 敏感操作的二次安全验证（step-up proof）
- `auth_origin.go`、`turnstile-check.go` —— Origin 校验、Cloudflare Turnstile 人机校验
- `audit.go` —— 管理操作审计 / 访问令牌审计日志

**限流**

- `rate-limit.go` —— 全局限流（Redis/内存双实现）
- `model-rate-limit.go` —— 按模型维度的请求限流
- `email-verification-rate-limit.go` —— 邮箱验证码限流

**分发/路由**

- `distributor.go` —— **核心 `Distribute()` 中间件**：根据 token 分组、模型、渠道优先级/权重选择上游渠道，构造 RelayInfo
- `task_plugin.go` —— 任务插件（JS 动态插件）的请求路由、协议绑定、渠道选择
- `task_artifact_access.go` —— 任务产物访问鉴权

**通用/基础设施**

- `recover.go`（PanicRecover）、`request-id.go`、`logger.go`（SetUpLogger）、`i18n.go`（语言检测）
- `gzip.go`（DecompressRequestMiddleware）、`cache.go` / `disable-cache.go`、`cors.go`、`body_cleanup.go`、`request_body_limit.go`、`trusted_proxies.go`
- `performance.go`（系统过载保护）、`stats.go`（请求统计）、`frontend_static.go`、`header_nav.go`、`utils.go`

### 3.4 controller/ 控制器层

按功能分组（约 80 个非测试文件）：

| 分组 | 主要文件 |
|---|---|
| 用户/认证 | `user.go`、`user_quota.go`、`auth_session.go`、`login_verification.go`、`twofa.go`、`passkey.go`、`access_token.go`、`secure_verification.go`、`email_binding.go`、`checkin.go`（签到）、`setup.go`（首次安装向导）、`oauth.go`、`custom_oauth.go`、`telegram.go`、`wechat.go` |
| 渠道管理 | `channel.go`（主 CRUD，最大文件之一）、`channel-test.go`、`channel-billing.go`、`channel_balance.go`、`channel_priority.go`、`channel_authz.go`、`channel_inference.go`、`channel_upstream_update.go`（上游模型同步）、`channel_affinity_cache.go`、`vendor_meta.go` |
| 计费/充值 | `billing.go`、`topup.go`、`topup_stripe.go` / `topup_creem.go` / `topup_waffo.go` / `topup_waffo_pancake.go`、`subscription*.go`（订阅及各支付渠道）、`payment_compliance.go`、`pricing.go`、`usedata.go`（用量数据） |
| 令牌/分组 | `token.go`、`group.go`、`prefill_group.go`、`redemption.go` |
| 日志/审计 | `log.go`、`audit.go` |
| 模型/倍率 | `model.go`、`model_meta.go`、`model_pricing_config.go`、`model_sync.go`、`ratio_config.go`、`ratio_sync.go`、`missing_models.go` |
| relay 执行 | `relay.go`（relay 请求主入口）、`responses_websocket.go`、`revalidated_response.go`、`return_path.go`、`image.go`、`playground.go`、`request_plugin.go` |
| 任务/插件 | `task.go`、`task_plugin.go`、`task_plugin_debug.go`、`plugin_protocol.go`、`plugin_protocol_image.go`、`plugin_protocol_limiter.go`、`provider_plugin.go`、`system_task.go`、`system_task_handlers.go`、`deployment.go` |
| 系统/杂项 | `option.go`（系统设置）、`misc.go`、`performance.go`、`perf_metrics.go`、`system_info.go`、`uptime_kuma.go`、`video_proxy.go`、`midjourney.go`、`codex_usage.go`、`rankings.go`、`authz.go`、`request_policy.go` |

### 3.5 model/ 数据模型与数据库初始化

**核心模型文件**：

- `user*.go` 系 —— 用户模型（含用户配额、分组等）
- `token.go` + `token_cache.go` + `token_migration.go` —— API 令牌及迁移
- `channel.go`（渠道主模型）+ `channel_cache.go`（渠道内存缓存）、`channel_priority.go`、`channel_constraint.go`、`channel_satisfy.go`、`channel_plugin_credential.go`
- **`ability.go`** —— 渠道能力表（模型→渠道映射），渠道分发的核心数据结构
- `log.go`（使用日志）、`log_other.go`（ClickHouse 等特殊日志库）、`audit_log.go`
- `option.go` —— 系统选项表 + 配置同步 topic
- `pricing.go` / `pricing_default.go` / `model_pricing_config.go` / `model_pricing_conversion.go` —— 定价
- `subscription.go`（订阅计划）、`quota_reserve.go`（配额预扣）、`redemption.go`（兑换码）、`checkin.go`
- `midjourney.go`、`task.go`、`task_plugin.go`、`system_task.go`、`system_sync_task.go`、`system_instance.go`（多节点实例表）
- 其他：`custom_oauth_provider.go`、`passkey.go`、`request_policy.go`、`prefill_group.go`、`model_meta.go`、`account_security.go`、`auth_flow.go` / `login_verification.go`、payment_method 相关

**数据库初始化/迁移**：`model/main.go`

- `chooseDB()` 按 DSN 前缀选择 PostgreSQL / MySQL / SQLite（默认）
- `LOG_SQL_DSN` 支持独立日志库，含 **ClickHouse**
- `InitDB()`（仅 master 节点执行 `migrateDB()`）→ `DB.AutoMigrate(...)` + 定制迁移（token key 唯一性、option 主键、`model_limits` 转 text、订阅价格转 decimal 等）
- `InitLogDB()` → `migrateLOGDB()`（ClickHouse 走 `migrateClickHouseLogDB()`，否则 AutoMigrate `Log`）
- 各模型目录内还有独立迁移文件：`migration_dialector.go`、`frontend_option_migration.go`、`sensitive_word_migration.go`、`prefill_group_migration.go`、`option_primary_key_migration.go` 等

> ⚠️ 数据库约束：所有数据库代码必须同时兼容 SQLite / MySQL / PostgreSQL；行锁必须用 `lockForUpdate(tx)`（SQLite 下跳过 FOR UPDATE）；原始 SQL 需用 `commonGroupCol` / `commonTrueVal` 等辅助处理方言差异。

### 3.6 relay/ 中继转发核心

**顶层（按请求协议/模态分 handler）**：

- `relay_adaptor.go` —— 适配器工厂注册
- `relay_task.go` —— 异步任务中继
- `request_billing.go`、`plugin_protocol.go`
- handler：`compatible_handler.go`（OpenAI 兼容主入口）、`claude_handler.go`、`gemini_handler.go`、`embedding_handler.go`、`image_handler.go`、`audio_handler.go`、`rerank_handler.go`、`responses_handler.go`、`responses_websocket.go` / `websocket.go`、`mjproxy_handler.go`、`alpha_search_handler.go`、`deepseek_tools_handler.go`
- `channel/adapter.go` —— 定义 **`Adaptor` 接口**（按请求类型转换：OpenAI / Claude / Gemini / Rerank / Embedding / Audio / Image / Responses + `DoRequest` / `DoResponse`）和 `TaskAdaptor` 接口（含预估计费/结算钩子）

**适配器组织方式**：按 **provider 划分目录，每个 provider 内按协议实现转换方法**（双层结构）。

**`relay/channel/` 支持的提供商**（每目录含 `adaptor.go` + `constants.go` + `relay-xxx.go` / `dto.go`）：

| 分类 | 提供商目录 |
|---|---|
| OpenAI 系 | `openai`、`azure`（在 constant 中）、`newapi`、`sub2api`、`submodel`、`providerplugin` |
| 国内云厂商 | `ali`（通义）、`baidu` / `baidu_v2`、`tencent`、`volcengine`、`zhipu` / `zhipu_4v`、`xunfei`、`minimax`、`moonshot`、`lingyiwanwu`、`ai360`、`deepseek`、`jimeng`（即梦） |
| 国际云/模型 | `aws`（Bedrock）、`vertex`（Gemini）、`xai`、`mistral`、`cohere`、`perplexity` |
| 协议兼容 | `claude`、`gemini`、`palm`、`ollama`、`openrouter`、`xinference`、`siliconflow`、`jina`、`cloudflare`、`coze`、`dify`、`mokaai`、`replicate` |
| 专用 | `codex`（OAuth 凭证）、`advancedcustom`（高级自定义）、`task`、`common/`（RelayInfo、参数覆盖 override、请求插件等公共逻辑） |

**stream 处理**：`relay/helper/stream_scanner.go`（SSE 流扫描）、`relay/helper/stream_result.go`、`relay/common/stream_status.go`；WebSocket 流在 `relay/responses_websocket.go` 与 `pkg/wsmanager/`。

### 3.7 service/ 服务层

| 分组 | 主要模块 |
|---|---|
| 渠道选择/分发 | `channel_select.go`、`channel_affinity.go`（渠道亲和）、`group.go`、`request_policy.go`、`funding_source.go` |
| 计费 | `quota.go`（配额）、`text_quota.go`（文本计费）、`image_billing.go`、`task_billing.go`、`tiered_settle.go`（阶梯结算）、`violation_fee.go`、`billing.go` / `billing_session.go` / `billing_usage.go`、`usage_helpr.go`、`responses_usage.go` |
| 认证/安全 | `auth_token.go`、`auth_session.go`、`auth_cleanup.go`、`account_security.go`、`security_verification.go`、`twofa.go`、`login_verification.go`、`oauth_verification.go`、`email_binding.go` |
| 子目录 | `authz/`（Casbin 封装：enforcer、adapter、role、seed、resources_* 等）、`passkey/`（WebAuthn） |
| 支付/通知 | `epay.go`、`webhook.go`、`user_notify.go`、`notify-limit.go`、`waffo_pancake.go` |
| 后台任务 | `system_task.go`（调度 runner）、`task_polling.go`（MJ/Suno/视频轮询）、`task_artifact_*.go`、`codex_credential_refresh*.go`、`subscription_reset_task.go`、`system_instance.go`、`node_sync.go`（多节点同步）、`provider_plugin*.go`（插件调度/余额/登录） |
| 基础设施 | `http_client.go` + `http_transport_*.go`（分片传输/SSRF 策略）、`file_service.go`、`token_counter.go`、`log_info_generate.go`、`log_export.go`、`error.go` / `relay_error.go`、`rankings.go`、`download.go`、`openai_chat_responses_*.go` |

### 3.8 setting/ 可热更新配置

配置均为模块化子包，支持运行时通过系统选项热更新（`main.go` 空导入触发注册）：

- `ratio_setting/` —— 模型倍率
- `operation_setting/` —— 运营设置
- `system_setting/` —— 系统设置
- `model_setting/` —— 模型设置
- `billing_setting/` —— 计费设置
- `console_setting/` —— 控制台设置
- `performance_setting/` —— 性能设置
- `request_plugin_setting/` —— 请求插件设置
- `task_pricing_setting/` —— 任务定价设置
- `reasoning/` —— 推理参数设置
- 根级：支付配置（`payment_*.go`）、`rate_limit.go`、`auto_group.go`

### 3.9 common/ 全局基础设施

- 环境变量：`env.go` / `init.go`（`godotenv` 支持）
- Redis：`redis.go`
- 数据库辅助：`database.go`（`UsingMainDatabase` / `UsingLogDatabase` 等）
- 配额数学：`quota_math.go`（配额换算，防溢出）
- 限流：`rate-limit.go`；子目录 `limiter/`
- 系统监控：`system_monitor*.go`
- 磁盘缓存：`disk_cache*.go`、`CleanupOldCacheFiles()`
- SSRF 防护、邮件（`email*.go`）、代理（`proxy_url.go`）、TOTP
- 嵌入式前端 FS、JSON 封装（`json.go`：`common.Marshal` / `Unmarshal` 等，业务代码禁止直接用 `encoding/json`）
- i18n 日志文案：`log_text.zh-CN.json`（`DEFAULT_LANGUAGE=zh-CN` 时中文打印）
- 分析统计注入（GA / Umami）

### 3.10 其他目录

| 目录 | 职责 |
|---|---|
| `constant/` | 纯常量：`channel.go`（渠道类型定义）、`api_type.go`、`endpoint_type.go`、`context_key.go`、`cache_key.go`、`task.go`、`midjourney.go`、`finish_reason.go`、`multi_key_mode.go` |
| `dto/` | 对外/任务类 DTO：`task.go`、`task_plugin.go`、`midjourney.go`、`suno.go`、`video.go`、`plugin_protocol.go`、`channel_constraints.go` |
| `types/` | host 侧共享类型：`price_data.go`、`rw_map.go`、`set.go`、`task_artifact.go` |
| `oauth/` | OAuth 登录提供方抽象：`generic.go`（通用自定义 provider）、`github.go`、`discord.go`、`linuxdo.go`、`oidc.go`、`telegram.go`、`provider.go` / `registry.go` / `types.go` |
| `pkg/` | 可复用子库：`jsplugin/`（JS 插件运行时 + CLI）、`wsmanager/`（WebSocket 管理）、`billingexpr/`（计费表达式，基于 expr-lang）、`cachex/`、`ionet/`、`perf_metrics/`、`requestpatch/` |
| `plugins/` | 内置 JS 插件：`embed.go`（嵌入插件源码）、`tasks/`（任务插件脚本，如 Suno/MJ/视频等批量任务链） |
| `i18n/` | 后端国际化初始化（go-i18n，en / zh-CN / zh-TW），`Init()`、`SetUserLangLoader` 按用户懒加载语言；仅翻译直接返回给 AI 客户端/邮件/通知的文本 |
| `logger/` | 统一日志门面：`SetupLogger`、`LogError` 等 |

---

## 四、独立子模块 relaykit/

**用途**：中继层的协议 DTO 与格式转换库。核心是在 OpenAI（Chat Completions / Responses）、Claude Messages、Gemini GenerateContent 等格式之间互转请求/响应，并携带转换质量与诊断信息。**不含传输、认证、数据库、计费逻辑**，全部留在宿主模块。

**go.mod**：模块名 `github.com/QuantumNous/new-api/relaykit`，`go 1.25.1`；依赖 `MoeForge/moego`（alpha）、`google/uuid`、`samber/lo`、`stretchr/testify`（测试）。

```
relaykit/
├── dto/                     # 各协议数据结构
│   ├── openai_request.go / openai_response.go
│   ├── claude.go / gemini.go
│   ├── audio.go / embedding.go / rerank.go / realtime.go
│   ├── openai_image.go / openai_video.go
│   └── billing_usage.go / channel_settings.go / usage_merge.go
├── types/
│   ├── relay_format.go      # RelayFormat 枚举：openai / claude / gemini / openai_responses /
│   │                        #   openai_audio / openai_image / openai_realtime / rerank / embedding 等
│   ├── conversion.go / error.go / endpoint_type.go / request_meta.go
├── relayconvert/
│   ├── request_registry.go / response_registry.go   # 转换注册表（RelayFormat → RelayFormat，
│   │                                                #   含多步链式转换 Steps、质量分级 good/fair/discouraged）
│   ├── text_converter_registry.go                   # 文本流转换注册表
│   ├── request_compat.go / response_compat.go       # 对外友好 API
│   ├── convmeta/            # 转换元数据（meta/format/options/websearch）
│   ├── kitutil/             # kitutil.* 工具（json/mask 脱敏/log/value）；本模块内 JSON 必须经 kitutil
│   ├── reasoning/           # 思考/推理参数处理（claude.go/gemini.go/intent.go/suffix.go）
│   └── internal/
│       ├── claude_messages/ # Claude ↔ OpenAI Chat/Responses
│       ├── gemini_chat/     # Gemini ↔ OpenAI
│       ├── oai_chat/        # OpenAI → Claude/Gemini
│       ├── oai_responses/
│       ├── toolconv/ / shared/ / media/ / convdiag/ / jsonutil/
└── reasonmap/               # reasoning 字段映射
```

**对外主要 API**（`relayconvert/request_compat.go`）：

- `ConvertRequest` / `ConvertResponse`（注册表通用入口，返回带 `Quality`、`Steps`、`Diagnostics` 的结果）
- 便捷函数：`ClaudeMessagesRequestToOpenAIChat`、`OpenAIChatRequestToClaudeMessages`、`GeminiGenerateContentRequestToOpenAIChat`、`OpenAIChatRequestToGeminiGenerateContent`、`ChatCompletionsRequestToResponsesRequest`、`ResponsesRequestToChatCompletionsRequest`、`OpenAIResponsesRequestToClaudeMessages`、`OpenAIResponsesRequestToGeminiChat`
- 思考配置：`ApplyGeminiThinkingConfigChecked`、`ApplyClaudeThinkingModel`

**转换矩阵**：Claude Messages ↔ OpenAI Chat ↔ Gemini GenerateContent ↔ OpenAI Responses（任两者互转，含流式响应）；另有 audio / image / realtime / rerank / embedding 等 RelayFormat 定义。

---

## 五、独立子模块 tokenkit/

**用途**：不调用上游 API、**纯本地估算** LLM 文本与图像的 token 数。文本对 OpenAI GPT/o 系列用 tiktoken 精确计数，其余家族按字符类别加权估算（权重基于真实 agent 流量如 Claude Code、Codex 校准）。

**go.mod**：模块名 `github.com/QuantumNous/new-api/tokenkit`，`go 1.26`；依赖 `tiktoken-go/tokenizer v0.8.1`、`stretchr/testify`。

```
tokenkit/
├── tokenkit.go   # 家族识别与估算权重：Family（openai/claude/claude4.7/gemini/unknown）、
│                 #   ModelFamily(model) 分类（支持厂商前缀如 us.anthropic.）、familyWeights
├── tokenizer.go  # tiktoken 精确计数：Count(model, text)——GPT/o 系用 o200k_base，
│                 #   旧模型（GPT-4/3.5）用 cl100k_base；分段计数防止 BPE 平方级耗时
└── image.go      # 图像 token 计数：ImageTokens(model, img)、ImageNeedsSize(model, detail)
                  #   实现 OpenAI（detail 规则）、Claude（最长边缩放/tier）、Gemini（media_resolution 分块）规则
```

**主要 API**：

| 函数 | 说明 |
|---|---|
| `ModelFamily(model string) Family` | 模型家族识别 |
| `Count(model, text string) int` | 精确（tiktoken）或估算计数 |
| `Estimate(model, text string) int` / `EstimateFamily(family, text string) int` | 纯估算 |
| `ImageTokens(model string, img Image) int` | 图像 token 计数 |
| `ImageNeedsSize(model, detail string) bool` | 是否需要图像尺寸 |

**覆盖范围**：OpenAI GPT-3.5/4/4o/4.1/4.5/5/6、o1/o3/o4 精确计数；Claude（含 Claude 4.7 起的独立权重）、Gemini、未知模型估算计数；三家图像计费规则。

---

## 六、前端 web/（React 19 控制台）

### 技术栈与工程

- **构建**：Bun（包管理）+ Rsbuild（`rsbuild.config.ts`）+ TypeScript + oxlint/oxfmt + Vitest + knip
- **关键脚本**（`web/package.json`）：`dev` / `build` / `preview`（rsbuild）、`typecheck`、`lint`（oxlint）、`test`（Vitest）、`i18n:sync`（翻译同步）、`copyright`、`knip`
- **关键依赖**：react@19、@tanstack/react-query、@tanstack/react-router（插件生成 `routeTree.gen.ts`）、@tanstack/react-table、@tanstack/react-virtual、axios、zustand、@base-ui/react（无头组件基座）、tailwindcss@4、react-hook-form + zod、@visactor/vchart（图表）、i18next + react-i18next、CodeMirror、marked/shiki/katex、sonner、vaul、next-themes、motion

### src/ 目录结构

```
web/src/
├── main.tsx              # 应用入口（Provider 组装）
├── routeTree.gen.ts      # TanStack Router 自动生成路由树
├── routes/               # 文件式路由（页面入口，薄壳，逻辑在 features）
├── features/             # 业务功能模块（核心代码）
│   ├── auth/             # 登录/注册/找回密码/OAuth/Passkey
│   ├── channels/         # 渠道管理（api.ts、constants.ts、components/、hooks/、lib/）
│   ├── dashboard/        # 数据看板（section-registry.tsx 注册子面板）
│   ├── keys/             # API 令牌管理
│   ├── users/            # 用户管理
│   ├── usage-logs/       # 使用日志
│   ├── system-settings/  # 系统设置（最大模块，7 个子目录）
│   ├── models/、model-pricing/、pricing/、rankings/    # 模型与定价
│   ├── wallet/、redemption-codes/、subscriptions/      # 钱包/兑换码/订阅
│   ├── playground/、chat/                              # 调试/聊天
│   ├── home/、about/、legal/、setup/、errors/          # 公开页
│   └── profile/、security/、system-info/、task-plugins/、request-processing/ 等
│   # 每个 feature 内含：components/、lib/、hooks/、api.ts、types.ts、constants.ts、index.tsx
├── components/
│   ├── ui/               # 基础 UI 库（shadcn 风格，约 69 个：button、dialog、form、table、sidebar…）
│   ├── data-table/       # 通用表格封装（含 hooks/）
│   ├── layout/           # 布局（侧边栏/顶栏导航配置）
│   └── confirm-dialog、copy-button、json-code-editor、multi-select、model-group-selector 等
├── stores/               # Zustand：auth-store、system-config-store、notification-store、
│                         #   plugin-site-store、pricing-preferences-store
├── hooks/                # 全局 hooks（use-admin、use-sidebar-data、use-table-url-state、use-media-query 等）
├── lib/                  # 工具层（api.ts 统一 axios 实例、query-client.ts、auth-session.ts、
│                         #   handle-server-error.ts、currency.ts、format.ts、roles.ts、admin-permissions.ts）
├── context/              # theme-provider、theme-customization、font-provider、
│                         #   direction-provider(RTL)、layout-provider、search-provider
├── i18n/                 # 国际化（config.ts、languages.ts、static-keys.ts、locales/*.json）
├── styles/               # 全局样式（Tailwind + CSS 变量主题/暗色）
├── config/               # fonts.ts
└── assets/               # logo、品牌图标
```

### 路由结构（TanStack Router 文件式路由）

**公开页面**（`(auth)` 为路径无关分组）：

- `/` 首页
- `/sign-in`、`/sign-up`、`/forgot-password`、`/reset`、`/otp`、`/user/reset` —— 登录/注册/找回
- `/oauth/$provider` —— 第三方 OAuth 回调
- `/pricing`、`/pricing/$modelId` —— 模型定价；`/rankings` 排行榜；`/about`；`/setup` 初始化
- `/privacy-policy`、`/user-agreement` —— 法律文档
- `/401`、`/403`、`/404`、`/500`、`/503` —— 错误页

**控制台**（`_authenticated/` 前缀，`route.tsx` 做认证守卫）：

- `/dashboard` + `/dashboard/$section` —— 数据看板
- `/channels` —— 渠道管理；`/keys` —— API 令牌；`/users` —— 用户管理
- `/usage-logs`、`/usage-logs/$section`、`/usage-logs/audit` —— 日志/审计
- `/models`、`/models/$section` —— 模型管理
- `/wallet` —— 钱包/充值；`/redemption-codes` —— 兑换码；`/subscriptions` —— 订阅
- `/playground` —— 调试；`/chat/$chatId`、`/chat2link` —— 聊天/跳转
- `/task-plugins`、`/request-processing` —— 任务插件/请求处理
- `/profile` —— 个人资料；`/security` —— 安全设置；`/system-info` —— 系统信息
- `/system-settings` 下 8 个分区：`auth`、`billing`、`content`、`models`、`operations`、`request-policies`、`security`、`site`（均含 `/$section` 二级页）
- `/errors/$error`、`/oauth/plugin/$key` —— 认证内错误页/插件 OAuth

### 状态管理 / UI / 样式

- **状态管理**：Zustand（`src/stores/`，选择器订阅 + localStorage 持久化）；服务端数据统一用 TanStack React Query（`lib/query-client.ts`，`meta.errorToast` 控制错误提示）
- **UI**：Base UI（无头）+ shadcn 风格本地组件（`src/components/ui/`，`components.json` 管理）；图标 Hugeicons / lucide / react-icons / lobehub-icons
- **样式**：Tailwind CSS v4 + CSS 变量主题（明/暗、圆角、字体、自定义主题色），动态类名 `cn()`（clsx + tailwind-merge）

### 前端 i18n

```
web/src/i18n/
├── config.ts          # i18next 初始化（languagedetector、supportedLngs）
├── languages.ts       # 语言清单 + zhCN/zhTW ↔ BCP-47 转换（toIntlLocale）
├── static-keys.ts     # 常量类文案的静态 key 登记（供扫描提取）
└── locales/           # en.json（基础）、zh.json（fallback）、zh-TW、fr、ru、ja、vi —— 共 7 种语言
```

- 翻译文件为扁平 JSON，**key 即英文源串**；组件内 `useTranslation()` + `t('English key')`
- 语言代码为 camelCase 的 `zhCN`/`zhTW`（非 BCP-47），进入 `Intl.*` 前必须经 `toIntlLocale()` 转换
- 后端管理 API 返回英文消息（`common.NewMessage` / `ApiErrorT` / `ApiSuccessT`），由前端按 key 翻译，新增 key 须同步进全部 7 个 locale 文件

---

## 七、桌面封装 electron/

将 Go 后端 + 前端打包为原生桌面应用（Windows/macOS/Linux），带系统托盘：

- `main.js`（主进程，默认端口 3000，可改 `PORT`）、`preload.js`、`create-tray-icon.js`（含 Template/Windows 图标变体）
- `build.sh` 一键构建：前端 → Go 二进制 → 桌面包
- `npm run build:mac/win/linux` 分别产出 `.dmg`/`.zip`、`.exe`、`.AppImage`/`.deb`，输出在 `electron/dist/`
- `entitlements.mac.plist` macOS 签名权限
- 数据库位置：开发 `../data/new-api.db`，生产在系统 AppData/Config 目录

---

## 八、部署与运维

### Dockerfile（生产，三阶段）

1. `oven/bun:1.4.4` 构建前端（`bun install --frozen-lockfile` → `bun run build`，注入 `VERSION`）
2. `golang:1.26.10-alpine` 编译后端（`CGO_ENABLED=0`、`TARGETOS/TARGETARCH` 多平台、PGO 优化、`-ldflags` 注入版本）
3. `debian:bookworm-slim` 运行时（装 ca-certificates/tzdata），`EXPOSE 3000`，工作目录 `/data`，`ENTRYPOINT ["/new-api"]`

### Dockerfile.dev

仅后端开发镜像：跳过前端构建，用占位 `web/dist/index.html` 满足 `go:embed`；同样 `EXPOSE 3000`。

### docker-compose

- **生产** `docker-compose.yml`：`calciumion/new-api:latest` + redis + postgres:15（可切换 mysql / clickhouse 作日志库）。端口 `3000:3000`，挂载 `./data:/data`、`./logs:/app/logs`。主要环境变量：`SQL_DSN`、`REDIS_CONN_STRING`、`TZ`、`ERROR_LOG_ENABLED`、`BATCH_UPDATE_ENABLED`、`NODE_NAME`，可选 `SESSION_SECRET`、`SESSION_COOKIE_SECURE/TRUSTED_URL`、`TRUSTED_PROXIES`、`STREAMING_TIMEOUT`、`DEFAULT_LANGUAGE`、`USER_SESSION_*`、`SYNC_FREQUENCY`、GA/Umami 统计等。带 `/api/status` 健康检查
- **开发** `docker-compose.dev.yml`：本地构建 `new-api-dev:local` + redis:7-alpine + postgres:15-alpine；配合 `make dev-web` 在 5173 跑 Rsbuild dev server，API 代理到 3000；`SESSION_COOKIE_SECURE=false` 支持本地 HTTP

### makefile 主要目标

| 目标 | 说明 |
|---|---|
| `all` | `build-all-web` + `start-api` |
| `build-web` / `build-all-web` | bun 构建前端 |
| `start-api` | `go run main.go` |
| `dev-api` / `dev-api-rebuild` | docker compose 启动/重建 dev 后端 |
| `dev-web` | bun 启动前端 dev server（5173） |
| `dev` | dev-api + dev-web |
| `test` | 分根模块 / relaykit / tokenkit 三个 Go 模块测试（`GOWORK=off`） |
| `reset-setup` | 重置本地 setup 向导状态（清 setups、root 用户、模式开关） |

### 其他

- `new-api.service` —— systemd 部署模板（用户/路径/`--port 3000 --log-dir ...` 需自行修改）
- `VERSION` —— 空文件，CI 构建时填充并注入 `common.Version`

---

## 九、测试与文档

### 测试

- 根模块 / relaykit / tokenkit 各自的 `*_test.go`（`make test`，`GOWORK=off` 逐模块跑）
- 前端 Vitest（`web/`）
- **`e2e/doc_parse_test.go`** —— 端到端测试：SQLite 内存库 + httptest 起完整 Gin 路由，注入 JS 文档解析插件（batch/artifact 任务链），验证 jsplugin 通用批处理链路（提交→批量查询→取结果→拉取 artifact）

### docs/

| 文件 | 主题 |
|---|---|
| `docs/authentication.md` | 认证/鉴权详细文档 |
| `docs/ionet-client.md` | IO.NET 客户端说明 |
| `docs/installation/BT.md` | 宝塔面板部署 |
| `docs/channel/other_setting.md` | 渠道其他设置 |
| `docs/plugin-api/README.md` + `v1.md` / `v1.d.ts` / `v1.schema.json` | 插件 API 规范（类型定义 + JSON Schema） |
| `docs/openapi/api.json` / `relay.json` | OpenAPI 规格（控制台 API 与中继 API） |
| `docs/translation-glossary.md`（+ fr / ru） | 翻译术语表 |
| `docs/images/` | 截图资源 |

---

## 十、主要依赖清单（go.mod）

| 类别 | 依赖 |
|---|---|
| Web 框架 | `gin-gonic/gin v1.9.1` + `gin-contrib/{cors,gzip,static,sse}` |
| ORM | `gorm.io/gorm v1.25.12` + 驱动 `mysql`、`postgres`、`clickhouse`、`glebarez/sqlite`（纯 Go SQLite） |
| Redis | `go-redis/redis/v8 v8.11.5` |
| 权限 | `casbin/casbin/v2 v2.135.0` |
| 云 SDK | `aws/aws-sdk-go-v2`（bedrockruntime）、Azure NTLM |
| 认证 | `golang-jwt/jwt/v5`、`go-webauthn/webauthn`、`coreos/go-oidc/v3` + `golang.org/x/oauth2`、`pquerna/otp`（2FA） |
| 支付 | `stripe/stripe-go/v81`、`go-epay`、`waffo-com/waffo-go`、`waffo-pancake-sdk-go` |
| 性能/观测 | `grafana/pyroscope-go`、`prometheus/client_golang`、`shirou/gopsutil`、`bytedance/gopkg`（gopool）、`klauspost/compress`、`bytedance/sonic` |
| 多媒体解析 | `go-mp4`、`oggvorbis`、`flac`、`mp3`、`gomedia`、`go-audio/*`、`brotli` |
| 工具 | `samber/lo`、`samber/hot`、`tidwall/gjson|sjson`、`shopspring/decimal`、`expr-lang/expr`、`joho/godotenv`、`nicksnyder/go-i18n/v2`、`gorilla/websocket`、`openai/openai-go`、`tiktoken-go/tokenizer`、`MoeForge/moego|moejs` |
| 本地子模块 | `replace` → `./relaykit`、`./tokenkit` |

---

## 十一、请求链路图示

### 管理 API 请求

```
客户端 → /api/* → 全局中间件（PanicRecover → RequestId → Version → I18n → Logger）
       → UserAuth / AdminAuth / TokenAuth（session 或 access token）
       → secure_verification（敏感操作二次验证）
       → controller/*（user / channel / option / log / billing …）
       → model/*（GORM → SQLite / MySQL / PostgreSQL，主库或独立日志库）
```

### Relay 推理请求（核心链路）

```
AI 客户端 → /v1/chat/completions（或 /v1beta、/mj、/v1/tasks …）
  → CORS → 解压 → Body 存储 → 统计 → SystemPerformanceCheck
  → TokenAuth（API Token 校验，注入分组/配额上下文）
  → ModelRequestRateLimit（按模型限流）
  → Distribute（按 token 分组 + 模型 + 渠道优先级/权重 → ability 表选渠道，构造 RelayInfo）
  → relay/*_handler（compatible / claude / gemini / image / audio / responses / rerank / embedding / mj …）
      ├─ tokenkit：本地估算 token（预估计费）
      ├─ relaykit.relayconvert：请求格式转换（如 OpenAI Chat → Claude Messages，带质量分级与诊断）
      ├─ relay/channel/<provider>/Adaptor：构造上游请求（鉴权头、baseURL、参数覆盖）
      ├─ 上游调用（SSE 流式 stream_scanner / WebSocket wsmanager / 普通响应）
      ├─ 响应转换回客户端协议 + 流式转发
      └─ 计费：quota 预扣 → text/image/task_billing 结算 → log 落库 → 渠道能力/缓存更新
```

### 异步任务链路（MJ / Suno / 视频 / JS 插件任务）

```
POST /v1/tasks/submit → task-router → 任务插件协议路由 → 插件渠道选择（middleware/task_plugin.go）
  → relay/relay_task.go + TaskAdaptor（预估计费） → 任务落库
  → service/task_polling.go 后台轮询上游状态 → 结算 → /v1/tasks/read 查询 → /v1/tasks/content 取产物
  （内置 JS 插件脚本在 plugins/tasks/，由 pkg/jsplugin 的 moejs 运行时执行）
```

### 多节点部署

```
master 节点：执行数据库迁移、退役选项迁移
所有节点：共享 DB/Redis；通过 node_sync（options/channels/authz/plugins/oauth/models/plans topic）
          同步配置；系统任务用 DB 租约去重保证单实例执行
```
