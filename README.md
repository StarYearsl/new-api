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

---

## 原项目与许可协议

本项目基于 [QuantumNous/new-api](https://github.com/QuantumNous/new-api)（原项目由 **QuantumNous** 维护，基于 [One API](https://github.com/songquanpeng/one-api) 开发）修改而来，遵循 [GNU Affero General Public License v3.0 (AGPLv3)](./LICENSE) 许可协议。

依据 AGPLv3 第 7 条附加条款，修改版本须保留作者署名声明 `Frontend design and development by New API contributors.` 以及指向原项目 <https://github.com/QuantumNous/new-api> 的可见链接。详细署名与第三方许可信息请参见 [NOTICE](./NOTICE) 与 [THIRD-PARTY-LICENSES.md](./THIRD-PARTY-LICENSES.md)。
