# New API（Fork 定制版）

本仓库基于 [QuantumNous/new-api](https://github.com/QuantumNous/new-api) Fork 而来，仅记录本仓库在原仓库基础上所做的定制修改。项目介绍、部署方式与完整使用文档请直接参考原仓库或 [README.zh_CN.md](./README.zh_CN.md)。

---

## 基于原仓库的修改内容

### 1. 公告“弹窗展示此公告”开关与登录后分页弹窗（[#1](https://github.com/StarYearsl/new-api/pull/1)）

- **后台公告编辑开关**
  - 在「系统设置 → 内容 → 系统公告」的新增/编辑表单中新增 **弹窗展示此公告**（`popup`）开关，并在公告列表新增「弹窗展示」状态列。
  - 保存公告设置或启用状态后立即刷新 `/api/status` 缓存。
  - 涉及文件：`web/src/features/system-settings/content/announcements-section.tsx`、`web/src/features/system-settings/hooks/use-update-option.ts`、`web/src/features/dashboard/types.ts`、`web/src/components/notification-popover.tsx`。
- **后端字段校验与测试**
  - 在 `console_setting` 公告校验逻辑中校验可选布尔字段 `popup`，保持对历史无 `popup` 字段公告的兼容，并补充 Go 单元测试。
  - 涉及文件：`setting/console_setting/validation.go`、`setting/console_setting/validation_test.go`。
- **前台未读弹窗自动弹出与分页展示**
  - 仅在用户**已登录**且不在 `/setup` 及登录/注册/重置等认证页面时，基于实时 `/api/status` 检查尚未查看过的弹窗公告并自动弹窗展示。
  - 多条未查看的弹窗公告按页展示，底部提供页码与「上一页」「下一页」按钮；未翻到最后一页前隐藏关闭按钮并禁止点击遮罩或按 `Esc` 关闭，翻到最后一页后可关闭。
  - 已读状态基于公告 ID 与内容/时间/类型指纹持久化至前端 `localStorage`（`useNotificationStore`），关闭后不再重复弹出；若管理员更新公告内容，用户会重新收到弹窗，并同步通知中心已读状态。
  - 涉及文件：`web/src/components/announcement-popup-dialog.tsx`、`web/src/lib/announcement.ts`、`web/src/stores/notification-store.ts`、`web/src/hooks/use-notifications.ts`、`web/src/routes/__root.tsx`、`web/src/components/__tests__/announcement-popup-dialog.test.tsx`。
- **多语言支持**
  - 在 `web/src/i18n/config.ts` 中为 7 种界面语言（`en`、`zhCN`、`zhTW`、`fr`、`ru`、`ja`、`vi`）补充新增文案与校验错误翻译。

### 2. 版本号绑定与时效赠金（获赠余额）系统

- **版本号绑定**
  - 将仓库根目录 `VERSION` 写入 `v1.0.0-rc.52`，解决 Docker 镜像构建与启动后显示“未知版本”的问题。
- **用户钱包「获赠余额」与明细弹窗**
  - 用户钱包顶部统计卡片调整为 4 项，顺序为：**当前余额 → 获赠余额 → 总用量 → API 请求**，并在「获赠余额」卡片中新增「明细」按钮。
  - 点击「明细」实时请求 `GET /api/user/self/bonus_quotas`（对应 PAT 作用域 `wallet:read`）：若当前无有效赠金，则弹出红色错误提示「当前无赠金」；若存在有效赠金，则弹窗列表展示 **金额、获赠时间、失效时间、剩余额度**（仅展示未过期且剩余额度大于 0 的赠金，按失效时间从早到晚排序）。
  - 涉及文件：`router/api-router.go`、`middleware/access_token_routes.go`、`controller/user.go`、`web/src/features/wallet/types.ts`、`web/src/features/wallet/api.ts`、`web/src/features/wallet/components/wallet-stats-card.tsx`、`web/src/features/wallet/components/dialogs/bonus-quota-dialog.tsx`、`web/src/features/wallet/index.tsx`、`web/src/features/wallet/__tests__/wallet-bonus-quota.test.tsx`。
- **管理员用户额度调整支持「赠金」与时效设置**
  - 在用户管理列表额度列与「调整额度」弹窗中分别展示用户的 **真实额度** 与 **获赠额度**。
  - 「调整额度」弹窗保留原有模式（增加 / 扣除 / 覆盖），新增 **对象** 选择（`额度` / `赠金`）；当选择「赠金」时：
    - **增加 / 覆盖**：展示 **时效** 选择（默认 `3 天`，可选 `1 / 3 / 7 / 30 / 90 天`），按 `now + N × 86400s` 精确计算失效时间（覆盖模式先清空现有有效赠金，新值大于 0 时再生成一条对应时效的赠金记录）。
    - **扣除**：隐藏时效选择，按到期时间从早到晚（`expires_at ASC, id ASC`）扣减现有有效赠金，超出有效赠金总额时报错。
  - 管理员调整赠金均写入对应审计日志模板（`user.bonus_quota_add`、`user.bonus_quota_subtract`、`user.bonus_quota_override`）。
  - 涉及文件：`controller/user_quota.go`、`controller/audit.go`、`web/src/features/users/types.ts`、`web/src/features/users/components/user-quota-cell.tsx`、`web/src/features/users/components/user-quota-dialog.tsx`、`web/src/features/users/components/users-columns.tsx`、`web/src/features/users/components/users-mutate-drawer.tsx`、`web/src/features/users/components/__tests__/user-quota-dialog.test.tsx`。
- **先消耗赠金（到期早优先）后消耗真实余额与自动清理机制**
  - 新增 `user_bonus_quotas` 数据表（支持 SQLite / MySQL / PostgreSQL，随主库 `AutoMigrate` 自动创建），并在标准 API 代理（`WalletFunding` / `BillingSession`）、Realtime WebSocket 与异步任务（`TaskPrivateData` / `task_billing`）全链路生效。
  - 可用钱包额度检查与低余额预警均以 `真实余额 + 有效赠金` 合并计算；扣费时严格按 `expires_at ASC, id ASC` 优先消耗最早到期的有效赠金，不足部分无缝扣减真实余额（预扣失败时原子回滚赠金）。
  - 结算补扣（`delta > 0`）优先扣减有效赠金，超出部分记入真实余额；结算退差（`delta < 0`）或请求/任务失败退款时，优先退回真实余额，剩余部分按原扣减记录逆序（到期晚优先）退回仍未过期的赠金批次（已过期赠金不复活）。
  - 在 Master 节点定时清理任务（`service/auth_cleanup.go`）中接入过期/耗尽赠金记录自动物理清理（保留 24 小时宽限期以便在途任务对账），避免长期占用存储空间。
  - 涉及文件：`model/user_bonus_quota.go`、`model/user_bonus_quota_test.go`、`model/main.go`、`model/user.go`、`model/task.go`、`model/quota_reminder.go`、`service/funding_source.go`、`service/billing_session.go`、`service/quota.go`、`service/task_billing.go`、`service/auth_cleanup.go`、`controller/relay.go`、`web/src/i18n/config.ts`。

### 3. 顶部导航实时余额展示与管理员全站余额统计

- **顶部导航「余额 xx」实时展示**
  - 新增 `useWalletBalance` Hook（复用 `GET /api/user/self` 与钱包页同源），在顶部导航栏（控制台 `AppHeader` 与公共页 `PublicHeader`）新增「余额 xx」入口，实时展示 **当前真实余额 + 当前有效获赠额度** 的总和，点击可直达 `/wallet` 钱包页。
  - 仅用户登录后展示（未登录完全隐藏且不发起接口请求），并支持窗口聚焦、定时轮询及钱包页充值/兑换/划转/管理员调额后的即时缓存联动。
  - 涉及文件：`web/src/hooks/use-wallet-balance.ts`、`web/src/hooks/use-top-nav-links.ts`、`web/src/stores/auth-store.ts`、`web/src/components/layout/types.ts`、`web/src/components/layout/components/top-nav.tsx`、`web/src/components/layout/components/public-header.tsx`、`web/src/features/wallet/index.tsx`、`web/src/features/users/components/users-mutate-drawer.tsx`、`web/src/hooks/__tests__/use-top-nav-links-balance.test.tsx`。
- **管理员用户界面「余额统计」按钮与弹窗**
  - 后端新增管理员接口 `GET /api/user/balance_stats`（`AdminAuth` + PAT 作用域 `user:read`），汇总所有未软删除用户的正真实余额（**跳过负余额，不扣减全站总额**）以及当前有效未过期的赠送余额总和。
  - 管理员用户管理页面操作区新增「余额统计」按钮，弹窗实时展示精确的 **全站余额**、**赠送余额** 及底部 **合计可用余额**，支持手动刷新与失败重试。
  - 涉及文件：`model/user_bonus_quota.go`、`model/user_bonus_quota_test.go`、`controller/user.go`、`router/api-router.go`、`middleware/access_token_routes.go`、`web/src/features/users/types.ts`、`web/src/features/users/api.ts`、`web/src/features/users/index.tsx`、`web/src/features/users/components/users-primary-buttons.tsx`、`web/src/features/users/components/dialogs/user-balance-stats-dialog.tsx`、`web/src/features/users/components/dialogs/__tests__/user-balance-stats-dialog.test.tsx`、`web/src/i18n/config.ts`。

---

## 原项目与许可协议

本项目基于 [QuantumNous/new-api](https://github.com/QuantumNous/new-api)（原项目由 **QuantumNous** 维护，基于 [One API](https://github.com/songquanpeng/one-api) 开发）修改而来，遵循 [GNU Affero General Public License v3.0 (AGPLv3)](./LICENSE) 许可协议。

依据 AGPLv3 第 7 条附加条款，修改版本须保留作者署名声明 `Frontend design and development by New API contributors.` 以及指向原项目 <https://github.com/QuantumNous/new-api> 的可见链接。详细署名与第三方许可信息请参见 [NOTICE](./NOTICE) 与 [THIRD-PARTY-LICENSES.md](./THIRD-PARTY-LICENSES.md)。
