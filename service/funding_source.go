package service

import (
	"errors"
	"time"

	"github.com/QuantumNous/new-api/model"
)

// ---------------------------------------------------------------------------
// FundingSource — 资金来源接口（钱包 or 订阅）
// ---------------------------------------------------------------------------

// FundingSource 抽象了预扣费的资金来源。
type FundingSource interface {
	// Source 返回资金来源标识："wallet" 或 "subscription"
	Source() string
	// PreConsume 从该资金来源预扣 amount 额度
	PreConsume(amount int) error
	// Settle 根据差额调整资金来源（正数补扣，负数退还）
	Settle(delta int) error
	// Refund 退还所有预扣费
	Refund() error
}

// ---------------------------------------------------------------------------
// WalletFunding — 钱包资金来源实现（赠金优先于真实余额，到期早优先）
// ---------------------------------------------------------------------------

// ErrInsufficientWalletQuota 钱包原子预扣失败（余额不足），未发生任何扣减。
// BillingSession 据此映射为 ErrorCodeInsufficientUserQuota，
// 使 wallet_first 等计费偏好可以回退到订阅。
var ErrInsufficientWalletQuota = errors.New("wallet quota insufficient")

type WalletFunding struct {
	userId          int
	consumed        int // 实际预扣的钱包总额（赠金 + 真实余额）
	realConsumed    int // 从真实余额扣除的部分
	bonusDeductions []model.BonusQuotaDeduction
}

func (w *WalletFunding) Source() string { return BillingSourceWallet }

func (w *WalletFunding) PreConsume(amount int) error {
	if amount <= 0 {
		return nil
	}
	reserved, _, realConsumed, deductions, err := model.TryReserveWalletPool(w.userId, amount)
	if err != nil {
		return err
	}
	if !reserved {
		return ErrInsufficientWalletQuota
	}
	// 发送前补扣会再次预扣，累加后退款才能退回全部预扣。
	w.consumed += amount
	w.realConsumed += realConsumed
	w.bonusDeductions = model.MergeBonusQuotaDeductions(w.bonusDeductions, deductions)
	return nil
}

// ConsumeUnconditional 无条件扣减钱包资金池（先扣到期早的有效赠金，剩余从真实余额扣除，
// 允许真实余额在结算补扣场景下扣至负数，但赠金剩余额度始终非负）。
func (w *WalletFunding) ConsumeUnconditional(amount int) error {
	if amount <= 0 {
		return nil
	}
	_, realConsumed, deductions, err := model.ConsumeWalletPoolUnconditional(w.userId, amount)
	if err != nil {
		return err
	}
	w.consumed += amount
	w.realConsumed += realConsumed
	w.bonusDeductions = model.MergeBonusQuotaDeductions(w.bonusDeductions, deductions)
	return nil
}

func (w *WalletFunding) refundAmount(amount int, allowExpired bool) error {
	if amount <= 0 {
		return nil
	}
	remainingToRefund := amount

	// 1) 先退回本次消耗的真实余额
	refundReal := min(remainingToRefund, w.realConsumed)
	if refundReal > 0 {
		if err := model.IncreaseUserQuota(w.userId, refundReal, false); err != nil {
			return err
		}
		w.realConsumed -= refundReal
		remainingToRefund -= refundReal
	}

	// 2) 再按原扣减逆序（到期晚 -> 早）退回尚未过期的原赠金批次
	if remainingToRefund > 0 && len(w.bonusDeductions) > 0 {
		_, nextDeductions, err := model.RefundUserBonusDeductions(w.userId, w.bonusDeductions, remainingToRefund, allowExpired)
		if err != nil {
			return err
		}
		w.bonusDeductions = nextDeductions
		return nil
	}

	// 无预扣记录时的兼容退额路径
	if remainingToRefund > 0 && w.consumed == 0 {
		return model.IncreaseUserQuota(w.userId, remainingToRefund, false)
	}
	return nil
}

// RollbackReserve 在令牌预扣失败时立即回滚刚刚预扣的资金池额度。
func (w *WalletFunding) RollbackReserve(amount int) error {
	if amount <= 0 {
		return nil
	}
	if err := w.refundAmount(amount, true); err != nil {
		return err
	}
	w.consumed = max(w.consumed-amount, 0)
	return nil
}

func (w *WalletFunding) Settle(delta int) error {
	if delta == 0 {
		return nil
	}
	if delta > 0 {
		return w.ConsumeUnconditional(delta)
	}
	if err := w.refundAmount(-delta, false); err != nil {
		return err
	}
	w.consumed = max(w.consumed+delta, 0)
	return nil
}

func (w *WalletFunding) Refund() error {
	if w.consumed <= 0 {
		return nil
	}
	// IncreaseUserQuota 是 quota += N 的非幂等操作，不能重试，否则会多退额度。
	// 订阅的 RefundSubscriptionPreConsume 有 requestId 幂等保护所以可以重试。
	toRefund := w.consumed
	if err := w.refundAmount(toRefund, false); err != nil {
		return err
	}
	w.consumed = 0
	return nil
}

// SnapshotDeductions 返回当前会话已扣减的真实余额与赠金批次快照。
func (w *WalletFunding) SnapshotDeductions() (int, []model.BonusQuotaDeduction) {
	if w == nil {
		return 0, nil
	}
	if len(w.bonusDeductions) == 0 {
		return w.realConsumed, nil
	}
	copied := make([]model.BonusQuotaDeduction, len(w.bonusDeductions))
	copy(copied, w.bonusDeductions)
	return w.realConsumed, copied
}

// ---------------------------------------------------------------------------
// SubscriptionFunding — 订阅资金来源实现
// ---------------------------------------------------------------------------

type SubscriptionFunding struct {
	requestId      string
	userId         int
	modelName      string
	amount         int64 // 预扣的订阅额度（subConsume）
	subscriptionId int
	preConsumed    int64
	settledDelta   int64
	// 以下字段在 PreConsume 成功后填充，供 RelayInfo 同步使用
	AmountTotal     int64
	AmountUsedAfter int64
	PlanId          int
	PlanTitle       string
}

func (s *SubscriptionFunding) Source() string { return BillingSourceSubscription }

func (s *SubscriptionFunding) PreConsume(_ int) error {
	// amount 参数被忽略，使用内部 s.amount（已在构造时根据 preConsumedQuota 计算）
	res, err := model.PreConsumeUserSubscription(s.requestId, s.userId, s.modelName, 0, s.amount)
	if err != nil {
		return err
	}
	s.subscriptionId = res.UserSubscriptionId
	s.preConsumed = res.PreConsumed
	s.AmountTotal = res.AmountTotal
	s.AmountUsedAfter = res.AmountUsedAfter
	// 获取订阅计划信息
	if planInfo, err := model.GetSubscriptionPlanInfoByUserSubscriptionId(res.UserSubscriptionId); err == nil && planInfo != nil {
		s.PlanId = planInfo.PlanId
		s.PlanTitle = planInfo.PlanTitle
	}
	return nil
}

func (s *SubscriptionFunding) Settle(delta int) error {
	if delta == 0 {
		s.settledDelta = 0
		return nil
	}
	applied, err := model.SettleUserSubscriptionDelta(s.subscriptionId, int64(delta))
	if err != nil {
		return err
	}
	s.settledDelta = applied
	return nil
}

func (s *SubscriptionFunding) Refund() error {
	if s.preConsumed <= 0 {
		return nil
	}
	return refundWithRetry(func() error {
		return model.RefundSubscriptionPreConsume(s.requestId)
	})
}

// refundWithRetry 尝试多次执行退款操作以提高成功率，只能用于基于事务的退款函数！！！！！！
// try to refund with retries, only for refund functions based on transactions!!!
func refundWithRetry(fn func() error) error {
	if fn == nil {
		return nil
	}
	const maxAttempts = 3
	var lastErr error
	for i := range maxAttempts {
		if err := fn(); err == nil {
			return nil
		} else {
			lastErr = err
		}
		if i < maxAttempts-1 {
			time.Sleep(time.Duration(200*(i+1)) * time.Millisecond)
		}
	}
	return lastErr
}
