package model

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"golang.org/x/sync/singleflight"
	"gorm.io/gorm"
)

const (
	DefaultBonusQuotaExpireDays           = 3
	BonusQuotaCleanupGraceSeconds   int64 = 24 * 60 * 60
	bonusSummaryNegativeCacheTTLSec       = int64(5)
	userBalanceStatsCacheTTL              = 5 * time.Second
)

var (
	ValidBonusQuotaExpireDays      = []int{1, 3, 7, 30, 90}
	ErrInvalidBonusQuotaExpireDays = errors.New("invalid bonus quota expiration days")
	ErrInsufficientBonusQuota      = errors.New("insufficient bonus quota")
)

type UserBonusQuota struct {
	Id             int   `json:"id" gorm:"primaryKey"`
	UserId         int   `json:"user_id" gorm:"not null;index:idx_user_bonus_user_exp,priority:1"`
	TotalQuota     int   `json:"total_quota" gorm:"type:bigint;not null;default:0"`
	RemainingQuota int   `json:"remaining_quota" gorm:"type:bigint;not null;default:0"`
	GrantedAt      int64 `json:"granted_at" gorm:"type:bigint;not null"`
	ExpiresAt      int64 `json:"expires_at" gorm:"type:bigint;not null;index:idx_user_bonus_user_exp,priority:2;index"`
	DepletedAt     int64 `json:"-" gorm:"type:bigint;not null;default:0;index"`
	OperatorId     int   `json:"-" gorm:"type:int;not null;default:0"`
}

func (UserBonusQuota) TableName() string {
	return "user_bonus_quotas"
}

type BonusQuotaDeduction struct {
	GrantId int `json:"grant_id"`
	Amount  int `json:"amount"`
}

type UserBonusQuotaAdjustment struct {
	UserID     int
	Username   string
	Before     int
	After      int
	ExpireDays int
	ExpiresAt  int64
}

func IsValidBonusQuotaExpireDays(days int) bool {
	return slices.Contains(ValidBonusQuotaExpireDays, days)
}

func isMissingBonusQuotaTableError(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "user_bonus_quotas") &&
		(strings.Contains(msg, "no such table") ||
			strings.Contains(msg, "doesn't exist") ||
			strings.Contains(msg, "does not exist"))
}

func clampBonusTotal(total int64) int {
	if total <= 0 {
		return 0
	}
	if total > int64(common.MaxWalletQuota) {
		return common.MaxWalletQuota
	}
	return int(total)
}

// GetActiveUserBonusQuotas returns non-expired bonus grants with remaining quota > 0,
// ordered by earliest expiration first (matching consumption order).
func GetActiveUserBonusQuotas(userID int) ([]UserBonusQuota, error) {
	if userID <= 0 {
		return []UserBonusQuota{}, nil
	}
	var grants []UserBonusQuota
	err := DB.Where("user_id = ? AND expires_at > ? AND remaining_quota > 0", userID, common.GetTimestamp()).
		Order("expires_at ASC, id ASC").
		Find(&grants).Error
	if err != nil {
		if isMissingBonusQuotaTableError(err) {
			return []UserBonusQuota{}, nil
		}
		return nil, err
	}
	if grants == nil {
		return []UserBonusQuota{}, nil
	}
	return grants, nil
}

type bonusQuotaSummary struct {
	total             int
	earliestExpiresAt int64
}

func getUserBonusSummaryCacheKey(userID int) string {
	return fmt.Sprintf("user_bonus_summary:%d", userID)
}

func cacheGetUserBonusSummary(userID int) (bonusQuotaSummary, bool) {
	if !common.RedisEnabled || common.RDB == nil || userID <= 0 {
		return bonusQuotaSummary{}, false
	}
	raw, err := common.RedisGet(getUserBonusSummaryCacheKey(userID))
	if err != nil {
		return bonusQuotaSummary{}, false
	}
	totalStr, expStr, ok := strings.Cut(raw, ":")
	if !ok {
		return bonusQuotaSummary{}, false
	}
	total, err := strconv.ParseInt(totalStr, 10, 64)
	if err != nil || total < 0 {
		return bonusQuotaSummary{}, false
	}
	earliestExpiresAt, err := strconv.ParseInt(expStr, 10, 64)
	if err != nil || earliestExpiresAt < 0 {
		return bonusQuotaSummary{}, false
	}
	if total > 0 && (earliestExpiresAt == 0 || earliestExpiresAt <= common.GetTimestamp()) {
		return bonusQuotaSummary{}, false
	}
	return bonusQuotaSummary{
		total:             clampBonusTotal(total),
		earliestExpiresAt: earliestExpiresAt,
	}, true
}

func cacheSetUserBonusSummary(userID int, summary bonusQuotaSummary, onlyIfAbsent bool) {
	if !common.RedisEnabled || common.RDB == nil || userID <= 0 {
		return
	}
	ttlSec := int64(userCacheTTLSeconds())
	if summary.total == 0 {
		ttlSec = min(ttlSec, bonusSummaryNegativeCacheTTLSec)
	} else if summary.earliestExpiresAt > 0 {
		remaining := summary.earliestExpiresAt - common.GetTimestamp()
		if remaining <= 0 {
			invalidateUserBonusSummaryCache(userID)
			return
		}
		ttlSec = min(ttlSec, remaining)
	}
	if ttlSec <= 0 {
		ttlSec = 1
	}
	value := fmt.Sprintf("%d:%d", summary.total, summary.earliestExpiresAt)
	ttl := time.Duration(ttlSec) * time.Second
	var err error
	if onlyIfAbsent {
		_, err = common.RDB.SetNX(context.Background(), getUserBonusSummaryCacheKey(userID), value, ttl).Result()
	} else {
		err = common.RedisSet(getUserBonusSummaryCacheKey(userID), value, ttl)
	}
	if err != nil {
		common.SysLog(common.LogText("failed to cache bonus quota summary for user %d: %s", userID, err.Error()))
	}
}

func invalidateUserBonusSummaryCache(userID int) {
	if !common.RedisEnabled || common.RDB == nil || userID <= 0 {
		return
	}
	if err := common.RedisDelKey(getUserBonusSummaryCacheKey(userID)); err != nil {
		common.SysLog(common.LogText("failed to invalidate bonus quota summary cache for user %d: %s", userID, err.Error()))
	}
}

func getUserBonusSummaryFromDB(userID int) (bonusQuotaSummary, error) {
	if userID <= 0 {
		return bonusQuotaSummary{}, nil
	}
	var row struct {
		Total             int64 `gorm:"column:total"`
		EarliestExpiresAt int64 `gorm:"column:earliest_expires_at"`
	}
	err := DB.Model(&UserBonusQuota{}).
		Where("user_id = ? AND expires_at > ? AND remaining_quota > 0", userID, common.GetTimestamp()).
		Select("COALESCE(SUM(remaining_quota), 0) AS total, COALESCE(MIN(expires_at), 0) AS earliest_expires_at").
		Scan(&row).Error
	if err != nil {
		if isMissingBonusQuotaTableError(err) {
			return bonusQuotaSummary{}, nil
		}
		return bonusQuotaSummary{}, err
	}
	total := clampBonusTotal(row.Total)
	earliest := row.EarliestExpiresAt
	if total == 0 {
		earliest = 0
	}
	return bonusQuotaSummary{
		total:             total,
		earliestExpiresAt: earliest,
	}, nil
}

func getUserBonusSummary(userID int, fromDB bool) (bonusQuotaSummary, error) {
	if userID <= 0 {
		return bonusQuotaSummary{}, nil
	}
	if !fromDB {
		if cached, ok := cacheGetUserBonusSummary(userID); ok {
			return cached, nil
		}
	}
	summary, err := getUserBonusSummaryFromDB(userID)
	if err != nil {
		return bonusQuotaSummary{}, err
	}
	// Cache-miss hydration uses SET NX so a lagging reader cannot overwrite a
	// fresh write-through summary published by a concurrent grant/adjustment.
	cacheSetUserBonusSummary(userID, summary, !fromDB)
	return summary, nil
}

// GetUserActiveBonusQuotaTotal returns the sum of remaining quota across all active bonus grants.
func GetUserActiveBonusQuotaTotal(userID int) (int, error) {
	summary, err := getUserBonusSummary(userID, false)
	if err != nil {
		return 0, err
	}
	return summary.total, nil
}

// GetUsersActiveBonusQuotaTotals batch-fetches active bonus totals for multiple users.
func GetUsersActiveBonusQuotaTotals(userIDs []int) (map[int]int, error) {
	result := make(map[int]int, len(userIDs))
	if len(userIDs) == 0 {
		return result, nil
	}
	type row struct {
		UserId int
		Total  int64
	}
	var rows []row
	err := DB.Model(&UserBonusQuota{}).
		Where("user_id IN ? AND expires_at > ? AND remaining_quota > 0", userIDs, common.GetTimestamp()).
		Select("user_id, COALESCE(SUM(remaining_quota), 0) AS total").
		Group("user_id").
		Scan(&rows).Error
	if err != nil {
		if isMissingBonusQuotaTableError(err) {
			return result, nil
		}
		return nil, err
	}
	for _, r := range rows {
		result[r.UserId] = clampBonusTotal(r.Total)
	}
	return result, nil
}

// FillUsersBonusQuota populates BonusQuota on each user slice entry in one batch query.
func FillUsersBonusQuota(users []*User) {
	if len(users) == 0 {
		return
	}
	ids := make([]int, 0, len(users))
	for _, u := range users {
		if u != nil && u.Id > 0 {
			ids = append(ids, u.Id)
		}
	}
	totals, err := GetUsersActiveBonusQuotaTotals(ids)
	if err != nil {
		common.SysError(common.LogText("failed to load active bonus quotas for users: %s", err.Error()))
		return
	}
	for _, u := range users {
		if u != nil {
			u.BonusQuota = totals[u.Id]
		}
	}
}

// GetUserSpendableWalletQuota returns the net spendable wallet quota (realQuota + active bonusQuota).
// By design, any negative real balance (debt from a prior post-settlement overage) offsets
// available bonus quota for admission checks: net spendable quota must be positive and cover
// the pre-consume amount before new requests are admitted.
func GetUserSpendableWalletQuota(userID int, fromDB bool) (int, error) {
	realQuota, err := GetUserQuota(userID, fromDB)
	if err != nil {
		return 0, err
	}
	bonusSummary, err := getUserBonusSummary(userID, fromDB)
	if err != nil {
		return 0, err
	}
	sum := int64(realQuota) + int64(bonusSummary.total)
	if sum > int64(common.MaxWalletQuota) {
		return common.MaxWalletQuota, nil
	}
	return int(sum), nil
}

// MergeBonusQuotaDeductions coalesces deductions for identical grant IDs while preserving
// earliest-expiring consumption order.
func MergeBonusQuotaDeductions(existing []BonusQuotaDeduction, added []BonusQuotaDeduction) []BonusQuotaDeduction {
	if len(added) == 0 {
		return existing
	}
	result := make([]BonusQuotaDeduction, len(existing))
	copy(result, existing)
	indexByGrant := make(map[int]int, len(result))
	for i, d := range result {
		indexByGrant[d.GrantId] = i
	}
	for _, d := range added {
		if d.Amount <= 0 {
			continue
		}
		if idx, ok := indexByGrant[d.GrantId]; ok {
			result[idx].Amount += d.Amount
		} else {
			indexByGrant[d.GrantId] = len(result)
			result = append(result, d)
		}
	}
	return result
}

// ReserveUserBonusQuota atomically consumes up to maxAmount from the user's active
// bonus grants in earliest-expiration-first order.
func ReserveUserBonusQuota(userID int, maxAmount int) (int, []BonusQuotaDeduction, error) {
	return reserveUserBonusQuota(userID, maxAmount, false)
}

func reserveUserBonusQuota(userID int, maxAmount int, bypassCache bool) (int, []BonusQuotaDeduction, error) {
	if userID <= 0 || maxAmount <= 0 {
		return 0, nil, nil
	}

	// Fast-path check: skip opening a FOR UPDATE transaction when the user has
	// no active bonus grants (avoids DB round-trip with Redis and prevents
	// MySQL InnoDB empty-range gap lock contention).
	summary, err := getUserBonusSummary(userID, bypassCache)
	if err != nil {
		return 0, nil, err
	}
	if summary.total <= 0 {
		return 0, nil, nil
	}

	var consumed int
	var deductions []BonusQuotaDeduction
	err = DB.Transaction(func(tx *gorm.DB) error {
		now := common.GetTimestamp()
		var grants []UserBonusQuota
		if err := lockForUpdate(tx).
			Where("user_id = ? AND expires_at > ? AND remaining_quota > 0", userID, now).
			Order("expires_at ASC, id ASC").
			Find(&grants).Error; err != nil {
			return err
		}
		need := maxAmount
		for _, grant := range grants {
			if need <= 0 {
				break
			}
			take := min(need, grant.RemainingQuota)
			if take <= 0 {
				continue
			}
			newRemaining := grant.RemainingQuota - take
			updates := map[string]any{"remaining_quota": newRemaining}
			if newRemaining == 0 {
				updates["depleted_at"] = now
			}
			if err := tx.Model(&UserBonusQuota{}).Where("id = ?", grant.Id).Updates(updates).Error; err != nil {
				return err
			}
			deductions = append(deductions, BonusQuotaDeduction{
				GrantId: grant.Id,
				Amount:  take,
			})
			consumed += take
			need -= take
		}
		return nil
	})
	if err != nil {
		if isMissingBonusQuotaTableError(err) {
			return 0, nil, nil
		}
		return 0, nil, err
	}
	invalidateUserBonusSummaryCache(userID)
	return consumed, deductions, nil
}

// RefundUserBonusDeductions refunds up to amount across the recorded bonus deductions
// in reverse order (latest-expiring grant first). When allowExpired is false, grants
// that have already expired are not revived.
func RefundUserBonusDeductions(userID int, deductions []BonusQuotaDeduction, amount int, allowExpired bool) (int, []BonusQuotaDeduction, error) {
	if userID <= 0 || amount <= 0 || len(deductions) == 0 {
		return 0, deductions, nil
	}

	updated := make([]BonusQuotaDeduction, len(deductions))
	copy(updated, deductions)
	var refunded int

	err := DB.Transaction(func(tx *gorm.DB) error {
		now := common.GetTimestamp()
		toRefund := amount
		for i := len(updated) - 1; i >= 0 && toRefund > 0; i-- {
			if updated[i].Amount <= 0 {
				continue
			}
			want := min(toRefund, updated[i].Amount)
			var grant UserBonusQuota
			err := lockForUpdate(tx).Where("id = ? AND user_id = ?", updated[i].GrantId, userID).First(&grant).Error
			if errors.Is(err, gorm.ErrRecordNotFound) {
				updated[i].Amount -= want
				toRefund -= want
				continue
			}
			if err != nil {
				return err
			}
			if !allowExpired && grant.ExpiresAt <= now {
				// Expired grant is not revived on settle/refund.
				updated[i].Amount -= want
				toRefund -= want
				continue
			}
			maxRestore := max(grant.TotalQuota-grant.RemainingQuota, 0)
			add := min(want, maxRestore)
			if add > 0 {
				if err := tx.Model(&UserBonusQuota{}).Where("id = ?", grant.Id).Updates(map[string]any{
					"remaining_quota": grant.RemainingQuota + add,
					"depleted_at":     int64(0),
				}).Error; err != nil {
					return err
				}
				refunded += add
			}
			updated[i].Amount -= want
			toRefund -= want
		}
		return nil
	})
	if err != nil {
		if isMissingBonusQuotaTableError(err) {
			return 0, nil, nil
		}
		return 0, deductions, err
	}

	if refunded > 0 {
		invalidateUserBonusSummaryCache(userID)
	}

	remaining := make([]BonusQuotaDeduction, 0, len(updated))
	for _, d := range updated {
		if d.Amount > 0 {
			remaining = append(remaining, d)
		}
	}
	return refunded, remaining, nil
}

// TryReserveWalletPool atomically reserves amount from the user's wallet pool:
// earliest-expiring bonus grants first, then real balance for any remainder.
// If real balance cannot cover the remainder, any reserved bonus grants are rolled back.
func TryReserveWalletPool(userID int, amount int) (bool, int, int, []BonusQuotaDeduction, error) {
	if amount < 0 {
		return false, 0, 0, nil, errors.New("quota cannot be negative")
	}
	if amount == 0 {
		return true, 0, 0, nil, nil
	}

	bonusConsumed, deductions, err := reserveUserBonusQuota(userID, amount, false)
	if err != nil {
		return false, 0, 0, nil, err
	}
	needReal := amount - bonusConsumed
	if needReal == 0 {
		return true, bonusConsumed, 0, deductions, nil
	}

	reserved, err := TryReserveUserQuota(userID, needReal)
	if err != nil {
		if bonusConsumed > 0 {
			if _, _, rollbackErr := RefundUserBonusDeductions(userID, deductions, bonusConsumed, true); rollbackErr != nil {
				common.SysError(common.LogText("failed to roll back reserved bonus quota for user %d: %s", userID, rollbackErr.Error()))
			}
		}
		return false, 0, 0, nil, err
	}
	if !reserved && bonusConsumed == 0 && common.RedisEnabled {
		// Guard against stale negative Redis bonus cache: bypass cache once to
		// check DB for newly granted bonus quota before rejecting the user.
		bonusConsumed, deductions, err = reserveUserBonusQuota(userID, amount, true)
		if err != nil {
			return false, 0, 0, nil, err
		}
		if bonusConsumed > 0 {
			needReal = amount - bonusConsumed
			if needReal == 0 {
				return true, bonusConsumed, 0, deductions, nil
			}
			reserved, err = TryReserveUserQuota(userID, needReal)
			if err != nil {
				if _, _, rollbackErr := RefundUserBonusDeductions(userID, deductions, bonusConsumed, true); rollbackErr != nil {
					common.SysError(common.LogText("failed to roll back reserved bonus quota for user %d: %s", userID, rollbackErr.Error()))
				}
				return false, 0, 0, nil, err
			}
		}
	}
	if !reserved {
		if bonusConsumed > 0 {
			if _, _, rollbackErr := RefundUserBonusDeductions(userID, deductions, bonusConsumed, true); rollbackErr != nil {
				common.SysError(common.LogText("failed to roll back reserved bonus quota for user %d: %s", userID, rollbackErr.Error()))
			}
		}
		return false, 0, 0, nil, nil
	}
	return true, bonusConsumed, needReal, deductions, nil
}

// ConsumeWalletPoolUnconditional consumes amount from active bonus grants first
// (never pushing bonus grants below zero), then deducts any remaining amount from
// real balance (allowing negative real balance on post-settlement overages).
func ConsumeWalletPoolUnconditional(userID int, amount int) (int, int, []BonusQuotaDeduction, error) {
	if amount < 0 {
		return 0, 0, nil, errors.New("quota cannot be negative")
	}
	if amount == 0 {
		return 0, 0, nil, nil
	}

	bonusConsumed, deductions, err := ReserveUserBonusQuota(userID, amount)
	if err != nil {
		return 0, 0, nil, err
	}
	needReal := amount - bonusConsumed
	if needReal > 0 {
		if err := DecreaseUserQuota(userID, needReal, false); err != nil {
			if bonusConsumed > 0 {
				if _, _, rollbackErr := RefundUserBonusDeductions(userID, deductions, bonusConsumed, true); rollbackErr != nil {
					common.SysError(common.LogText("failed to roll back bonus quota after real balance error for user %d: %s", userID, rollbackErr.Error()))
				}
			}
			return 0, 0, nil, err
		}
	}
	return bonusConsumed, needReal, deductions, nil
}

// AdjustUserBonusQuota applies an administrator adjustment (add/subtract/override)
// to a user's bonus quota grants.
func AdjustUserBonusQuota(userID, operatorID, operatorRole int, mode string, value int, expireDays int) (*UserBonusQuotaAdjustment, error) {
	if userID <= 0 || (mode != "add" && mode != "subtract" && mode != "override") {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	if mode != "override" && value <= 0 {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	if mode == "override" && value < 0 {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	if value > common.MaxWalletQuota {
		return nil, ErrWalletQuotaLimitExceeded
	}
	needsExpiry := mode == "add" || (mode == "override" && value > 0)
	if needsExpiry {
		if expireDays == 0 {
			expireDays = DefaultBonusQuotaExpireDays
		}
		if !IsValidBonusQuotaExpireDays(expireDays) {
			return nil, ErrInvalidBonusQuotaExpireDays
		}
	}

	var adjustment UserBonusQuotaAdjustment
	var afterSummary bonusQuotaSummary
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).First(&user, userID).Error; err != nil {
			return err
		}
		if operatorRole != common.RoleRootUser && operatorRole <= user.Role {
			return ErrUserQuotaPermission
		}

		now := common.GetTimestamp()
		var activeGrants []UserBonusQuota
		if err := lockForUpdate(tx).
			Where("user_id = ? AND expires_at > ? AND remaining_quota > 0", userID, now).
			Order("expires_at ASC, id ASC").
			Find(&activeGrants).Error; err != nil {
			return err
		}

		beforeDec := decimal.Zero
		for _, g := range activeGrants {
			beforeDec = beforeDec.Add(decimal.NewFromInt(int64(g.RemainingQuota)))
		}
		beforeTotal, err := common.WalletQuotaFromDecimalStrict(beforeDec)
		if err != nil {
			return ErrWalletQuotaLimitExceeded
		}

		var afterTotal int
		var expiresAt int64
		var earliestActiveExp int64

		switch mode {
		case "add":
			afterDec := beforeDec.Add(decimal.NewFromInt(int64(value)))
			afterTotal, err = common.WalletQuotaFromDecimalStrict(afterDec)
			if err != nil {
				return ErrWalletQuotaLimitExceeded
			}
			expiresAt = now + int64(expireDays)*24*60*60
			grant := &UserBonusQuota{
				UserId:         userID,
				TotalQuota:     value,
				RemainingQuota: value,
				GrantedAt:      now,
				ExpiresAt:      expiresAt,
				OperatorId:     operatorID,
			}
			if err := tx.Create(grant).Error; err != nil {
				return err
			}
			earliestActiveExp = expiresAt
			if len(activeGrants) > 0 && activeGrants[0].ExpiresAt < earliestActiveExp {
				earliestActiveExp = activeGrants[0].ExpiresAt
			}
		case "subtract":
			if value > beforeTotal {
				return ErrInsufficientBonusQuota
			}
			need := value
			for _, g := range activeGrants {
				if need <= 0 {
					if earliestActiveExp == 0 {
						earliestActiveExp = g.ExpiresAt
					}
					continue
				}
				take := min(need, g.RemainingQuota)
				newRemaining := g.RemainingQuota - take
				updates := map[string]any{"remaining_quota": newRemaining}
				if newRemaining == 0 {
					updates["depleted_at"] = now
				} else if earliestActiveExp == 0 {
					earliestActiveExp = g.ExpiresAt
				}
				if err := tx.Model(&UserBonusQuota{}).Where("id = ?", g.Id).Updates(updates).Error; err != nil {
					return err
				}
				need -= take
			}
			afterTotal = beforeTotal - value
		case "override":
			if len(activeGrants) > 0 {
				ids := make([]int, 0, len(activeGrants))
				for _, g := range activeGrants {
					ids = append(ids, g.Id)
				}
				if err := tx.Model(&UserBonusQuota{}).Where("id IN ?", ids).Updates(map[string]any{
					"remaining_quota": 0,
					"depleted_at":     now,
				}).Error; err != nil {
					return err
				}
			}
			if value > 0 {
				expiresAt = now + int64(expireDays)*24*60*60
				grant := &UserBonusQuota{
					UserId:         userID,
					TotalQuota:     value,
					RemainingQuota: value,
					GrantedAt:      now,
					ExpiresAt:      expiresAt,
					OperatorId:     operatorID,
				}
				if err := tx.Create(grant).Error; err != nil {
					return err
				}
				earliestActiveExp = expiresAt
			}
			afterTotal = value
		}

		afterSummary = bonusQuotaSummary{
			total:             afterTotal,
			earliestExpiresAt: earliestActiveExp,
		}
		adjustment = UserBonusQuotaAdjustment{
			UserID:     user.Id,
			Username:   user.Username,
			Before:     beforeTotal,
			After:      afterTotal,
			ExpireDays: expireDays,
			ExpiresAt:  expiresAt,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	// Write-through the committed summary so concurrent cache-miss readers using
	// SET NX cannot overwrite the newly granted or adjusted balance with stale data.
	cacheSetUserBonusSummary(userID, afterSummary, false)
	if adjustment.After > adjustment.Before {
		rearmWalletQuotaReminderIfRecovered(userID)
	}
	return &adjustment, nil
}

// DeleteStaleUserBonusQuotas physically removes bonus quota records that have been
// expired or depleted beyond the cleanup grace period.
// Split into two separate DELETE statements so each predicate can use its own index
// (expires_at and depleted_at) without cross-column OR full table scans.
func DeleteStaleUserBonusQuotas(now int64) (int64, error) {
	cutoff := now - BonusQuotaCleanupGraceSeconds
	expiredRes := DB.Where("expires_at <= ?", cutoff).Delete(&UserBonusQuota{})
	if expiredRes.Error != nil {
		if isMissingBonusQuotaTableError(expiredRes.Error) {
			return 0, nil
		}
		return 0, expiredRes.Error
	}

	depletedRes := DB.Where(
		"remaining_quota <= 0 AND depleted_at > 0 AND depleted_at <= ?",
		cutoff,
	).Delete(&UserBonusQuota{})
	if depletedRes.Error != nil {
		if isMissingBonusQuotaTableError(depletedRes.Error) {
			return expiredRes.RowsAffected, nil
		}
		return expiredRes.RowsAffected, depletedRes.Error
	}
	return expiredRes.RowsAffected + depletedRes.RowsAffected, nil
}

type UserBalanceStats struct {
	RealQuota  int64 `json:"real_quota"`
	BonusQuota int64 `json:"bonus_quota"`
	TotalQuota int64 `json:"total_quota"`
}

var (
	userBalanceStatsGroup singleflight.Group
	userBalanceStatsMu    sync.RWMutex
	userBalanceStatsCache struct {
		db        *gorm.DB
		stats     UserBalanceStats
		expiresAt time.Time
	}
)

// GetUserBalanceStats aggregates site-wide positive real balances and active
// unexpired bonus balances across all non-deleted users, skipping negative
// real balances so they do not reduce the site total. Results are coalesced
// via singleflight and cached briefly to protect the database from bursts.
func GetUserBalanceStats() (*UserBalanceStats, error) {
	db := DB
	now := time.Now()

	userBalanceStatsMu.RLock()
	if userBalanceStatsCache.db == db && now.Before(userBalanceStatsCache.expiresAt) {
		cached := userBalanceStatsCache.stats
		userBalanceStatsMu.RUnlock()
		return &cached, nil
	}
	userBalanceStatsMu.RUnlock()

	v, err, _ := userBalanceStatsGroup.Do("balance_stats", func() (any, error) {
		var realQuota int64
		if err := db.Model(&User{}).
			Where("quota > 0").
			Select("COALESCE(SUM(quota), 0)").
			Scan(&realQuota).Error; err != nil {
			return nil, err
		}

		var bonusQuota int64
		err := db.Table("user_bonus_quotas").
			Joins("INNER JOIN users ON users.id = user_bonus_quotas.user_id AND users.deleted_at IS NULL").
			Where("user_bonus_quotas.expires_at > ? AND user_bonus_quotas.remaining_quota > 0", common.GetTimestamp()).
			Select("COALESCE(SUM(user_bonus_quotas.remaining_quota), 0)").
			Scan(&bonusQuota).Error
		if err != nil && !isMissingBonusQuotaTableError(err) {
			return nil, err
		}

		stats := UserBalanceStats{
			RealQuota:  realQuota,
			BonusQuota: bonusQuota,
			TotalQuota: realQuota + bonusQuota,
		}
		userBalanceStatsMu.Lock()
		userBalanceStatsCache.db = db
		userBalanceStatsCache.stats = stats
		userBalanceStatsCache.expiresAt = time.Now().Add(userBalanceStatsCacheTTL)
		userBalanceStatsMu.Unlock()
		return stats, nil
	})
	if err != nil {
		return nil, err
	}
	stats := v.(UserBalanceStats)
	return &stats, nil
}
