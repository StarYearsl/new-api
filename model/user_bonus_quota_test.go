package model

import (
	"fmt"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupBonusQuotaTestDB(t *testing.T) *User {
	t.Helper()
	origDB := DB
	origRedis := common.RedisEnabled
	origBatch := common.BatchUpdateEnabled

	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&User{}, &UserBonusQuota{}))

	DB = db
	common.RedisEnabled = false
	common.BatchUpdateEnabled = false

	t.Cleanup(func() {
		DB = origDB
		common.RedisEnabled = origRedis
		common.BatchUpdateEnabled = origBatch
	})

	user := &User{
		Username: "bonus_tester",
		Password: "hashedpassword",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Quota:    100,
		AffCode:  "BONU",
	}
	require.NoError(t, DB.Create(user).Error)
	return user
}

func TestAdjustUserBonusQuotaModesAndValidation(t *testing.T) {
	user := setupBonusQuotaTestDB(t)

	// Invalid expiration days rejected.
	_, err := AdjustUserBonusQuota(user.Id, 1, common.RoleRootUser, "add", 500, 5)
	require.ErrorIs(t, err, ErrInvalidBonusQuotaExpireDays)

	// Add two grants with different expiration windows (7d then 1d).
	adj1, err := AdjustUserBonusQuota(user.Id, 1, common.RoleRootUser, "add", 300, 7)
	require.NoError(t, err)
	assert.Equal(t, 0, adj1.Before)
	assert.Equal(t, 300, adj1.After)
	assert.Equal(t, 7, adj1.ExpireDays)

	adj2, err := AdjustUserBonusQuota(user.Id, 1, common.RoleRootUser, "add", 200, 1)
	require.NoError(t, err)
	assert.Equal(t, 300, adj2.Before)
	assert.Equal(t, 500, adj2.After)

	// Active list is sorted earliest expiration first.
	grants, err := GetActiveUserBonusQuotas(user.Id)
	require.NoError(t, err)
	require.Len(t, grants, 2)
	assert.Equal(t, 200, grants[0].RemainingQuota)
	assert.Equal(t, 300, grants[1].RemainingQuota)

	// Subtract exceeding active total fails cleanly.
	_, err = AdjustUserBonusQuota(user.Id, 1, common.RoleRootUser, "subtract", 600, 0)
	require.ErrorIs(t, err, ErrInsufficientBonusQuota)

	// Subtract deducts earliest-expiring grant first.
	adjSub, err := AdjustUserBonusQuota(user.Id, 1, common.RoleRootUser, "subtract", 250, 0)
	require.NoError(t, err)
	assert.Equal(t, 500, adjSub.Before)
	assert.Equal(t, 250, adjSub.After)

	grants, err = GetActiveUserBonusQuotas(user.Id)
	require.NoError(t, err)
	require.Len(t, grants, 1)
	assert.Equal(t, 250, grants[0].RemainingQuota)

	// Override with positive value clears existing and creates one new grant.
	adjOverride, err := AdjustUserBonusQuota(user.Id, 1, common.RoleRootUser, "override", 400, 30)
	require.NoError(t, err)
	assert.Equal(t, 250, adjOverride.Before)
	assert.Equal(t, 400, adjOverride.After)

	grants, err = GetActiveUserBonusQuotas(user.Id)
	require.NoError(t, err)
	require.Len(t, grants, 1)
	assert.Equal(t, 400, grants[0].TotalQuota)
	assert.Equal(t, 400, grants[0].RemainingQuota)

	// Override with 0 clears all active grants without creating a new row.
	adjClear, err := AdjustUserBonusQuota(user.Id, 1, common.RoleRootUser, "override", 0, 0)
	require.NoError(t, err)
	assert.Equal(t, 400, adjClear.Before)
	assert.Equal(t, 0, adjClear.After)

	grants, err = GetActiveUserBonusQuotas(user.Id)
	require.NoError(t, err)
	assert.Empty(t, grants)
}

func TestWalletPoolReserveConsumeAndReverseRefund(t *testing.T) {
	user := setupBonusQuotaTestDB(t)
	now := common.GetTimestamp()

	// Seed two bonus grants: grantEarly expires in 1h (50), grantLate expires in 5h (80).
	grantEarly := &UserBonusQuota{UserId: user.Id, TotalQuota: 50, RemainingQuota: 50, GrantedAt: now, ExpiresAt: now + 3600}
	grantLate := &UserBonusQuota{UserId: user.Id, TotalQuota: 80, RemainingQuota: 80, GrantedAt: now, ExpiresAt: now + 5*3600}
	require.NoError(t, DB.Create(grantEarly).Error)
	require.NoError(t, DB.Create(grantLate).Error)

	// Total spendable wallet quota = real(100) + bonus(130) = 230.
	spendable, err := GetUserSpendableWalletQuota(user.Id, true)
	require.NoError(t, err)
	assert.Equal(t, 230, spendable)

	// Reserving more than total spendable fails atomically and leaves bonus intact.
	ok, _, _, _, err := TryReserveWalletPool(user.Id, 250)
	require.NoError(t, err)
	assert.False(t, ok)
	bonusAfterFail, err := GetUserActiveBonusQuotaTotal(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 130, bonusAfterFail)

	// Reserve 160 -> takes 50 (early) + 80 (late) + 30 (real).
	ok, bonusUsed, realUsed, deductions, err := TryReserveWalletPool(user.Id, 160)
	require.NoError(t, err)
	assert.True(t, ok)
	assert.Equal(t, 130, bonusUsed)
	assert.Equal(t, 30, realUsed)
	require.Len(t, deductions, 2)
	assert.Equal(t, BonusQuotaDeduction{GrantId: grantEarly.Id, Amount: 50}, deductions[0])
	assert.Equal(t, BonusQuotaDeduction{GrantId: grantLate.Id, Amount: 80}, deductions[1])

	realBalance, err := GetUserQuota(user.Id, true)
	require.NoError(t, err)
	assert.Equal(t, 70, realBalance)

	// Expire grantEarly before refunding 100 across bonus deductions:
	// refund should restore 80 to grantLate first, then skip expired grantEarly.
	require.NoError(t, DB.Model(&UserBonusQuota{}).Where("id = ?", grantEarly.Id).Update("expires_at", now-10).Error)

	refunded, remainingDeductions, err := RefundUserBonusDeductions(user.Id, deductions, 100, false)
	require.NoError(t, err)
	assert.Equal(t, 80, refunded)
	assert.Len(t, remainingDeductions, 1)
	assert.Equal(t, grantEarly.Id, remainingDeductions[0].GrantId)
	assert.Equal(t, 30, remainingDeductions[0].Amount)

	var refreshedEarly, refreshedLate UserBonusQuota
	require.NoError(t, DB.First(&refreshedEarly, grantEarly.Id).Error)
	require.NoError(t, DB.First(&refreshedLate, grantLate.Id).Error)
	assert.Equal(t, 0, refreshedEarly.RemainingQuota)
	assert.Equal(t, 80, refreshedLate.RemainingQuota)
	assert.Equal(t, int64(0), refreshedLate.DepletedAt)
}

func TestDeleteStaleUserBonusQuotas(t *testing.T) {
	user := setupBonusQuotaTestDB(t)
	now := common.GetTimestamp()

	rows := []*UserBonusQuota{
		// Expired > 24h ago -> should delete
		{UserId: user.Id, TotalQuota: 10, RemainingQuota: 10, GrantedAt: now - 3*86400, ExpiresAt: now - 86400 - 10},
		// Depleted > 24h ago -> should delete
		{UserId: user.Id, TotalQuota: 10, RemainingQuota: 0, GrantedAt: now - 3*86400, ExpiresAt: now + 86400, DepletedAt: now - 86400 - 10},
		// Expired 1h ago (within 24h grace) -> should keep
		{UserId: user.Id, TotalQuota: 10, RemainingQuota: 10, GrantedAt: now - 86400, ExpiresAt: now - 3600},
		// Active -> should keep
		{UserId: user.Id, TotalQuota: 20, RemainingQuota: 20, GrantedAt: now, ExpiresAt: now + 86400},
	}
	for _, r := range rows {
		require.NoError(t, DB.Create(r).Error)
	}

	deleted, err := DeleteStaleUserBonusQuotas(now)
	require.NoError(t, err)
	assert.Equal(t, int64(2), deleted)

	var count int64
	require.NoError(t, DB.Model(&UserBonusQuota{}).Count(&count).Error)
	assert.Equal(t, int64(2), count)
}

func TestGetUserBalanceStatsSkipsNegativeAndDeletedUsers(t *testing.T) {
	positiveUser := setupBonusQuotaTestDB(t) // Quota: 100
	now := common.GetTimestamp()

	secondPositive := &User{
		Username: "positive_two",
		Password: "hashedpassword",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusDisabled, // Disabled but not deleted: still included
		Quota:    250,
		AffCode:  "POS2",
	}
	negativeUser := &User{
		Username: "negative_user",
		Password: "hashedpassword",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Quota:    -80, // Must be skipped, not subtracted
		AffCode:  "NEGA",
	}
	zeroUser := &User{
		Username: "zero_user",
		Password: "hashedpassword",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Quota:    0,
		AffCode:  "ZERO",
	}
	deletedUser := &User{
		Username: "deleted_user",
		Password: "hashedpassword",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Quota:    999, // Soft-deleted: excluded from both real and bonus totals
		AffCode:  "DELU",
	}
	for _, u := range []*User{secondPositive, negativeUser, zeroUser, deletedUser} {
		require.NoError(t, DB.Create(u).Error)
	}
	require.NoError(t, DB.Delete(deletedUser).Error)

	grants := []*UserBonusQuota{
		// Active bonus on positive user -> counted (40)
		{UserId: positiveUser.Id, TotalQuota: 50, RemainingQuota: 40, GrantedAt: now, ExpiresAt: now + 3600},
		// Active bonus on negative user -> counted (60)
		{UserId: negativeUser.Id, TotalQuota: 60, RemainingQuota: 60, GrantedAt: now, ExpiresAt: now + 7200},
		// Expired bonus -> skipped
		{UserId: positiveUser.Id, TotalQuota: 100, RemainingQuota: 100, GrantedAt: now - 7200, ExpiresAt: now - 10},
		// Depleted bonus -> skipped
		{UserId: secondPositive.Id, TotalQuota: 50, RemainingQuota: 0, GrantedAt: now, ExpiresAt: now + 3600, DepletedAt: now},
		// Active bonus on soft-deleted user -> skipped
		{UserId: deletedUser.Id, TotalQuota: 300, RemainingQuota: 300, GrantedAt: now, ExpiresAt: now + 3600},
	}
	for _, g := range grants {
		require.NoError(t, DB.Create(g).Error)
	}

	stats, err := GetUserBalanceStats()
	require.NoError(t, err)
	assert.Equal(t, int64(350), stats.RealQuota)  // 100 + 250 (negative -80 and deleted 999 skipped)
	assert.Equal(t, int64(100), stats.BonusQuota) // 40 + 60
	assert.Equal(t, int64(450), stats.TotalQuota)

	// Within the short TTL window, GetUserBalanceStats serves the cached result.
	require.NoError(t, DB.Model(&User{}).Where("id = ?", positiveUser.Id).Update("quota", 500).Error)
	cachedStats, err := GetUserBalanceStats()
	require.NoError(t, err)
	assert.Equal(t, int64(350), cachedStats.RealQuota)

	// Once TTL expires, GetUserBalanceStats recomputes fresh totals.
	userBalanceStatsMu.Lock()
	userBalanceStatsCache.expiresAt = time.Now().Add(-time.Second)
	userBalanceStatsMu.Unlock()
	freshStats, err := GetUserBalanceStats()
	require.NoError(t, err)
	assert.Equal(t, int64(750), freshStats.RealQuota)
	assert.Equal(t, int64(850), freshStats.TotalQuota)
}

func TestBonusQuotaSummaryRedisCacheAndInvalidation(t *testing.T) {
	user := setupBonusQuotaTestDB(t)
	mr := useUserCacheMiniRedis(t)
	common.SyncFrequency = 60

	cacheKey := getUserBonusSummaryCacheKey(user.Id)

	// 1. User with no active bonus hydrates "0:0" with a short negative-cache TTL (<= 5s).
	total, err := GetUserActiveBonusQuotaTotal(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 0, total)
	cached, err := mr.Get(cacheKey)
	require.NoError(t, err)
	assert.Equal(t, "0:0", cached)
	negTTL := mr.TTL(cacheKey)
	assert.Greater(t, negTTL, time.Duration(0))
	assert.LessOrEqual(t, negTTL, time.Duration(bonusSummaryNegativeCacheTTLSec)*time.Second)

	// Fast-path skip: ReserveUserBonusQuota returns 0 without mutating DB when Redis says 0:0.
	// Insert a row directly behind Redis's back to prove ReserveUserBonusQuota honors the 0:0 fast path.
	now := common.GetTimestamp()
	sneakyGrant := &UserBonusQuota{UserId: user.Id, TotalQuota: 50, RemainingQuota: 50, GrantedAt: now, ExpiresAt: now + 3600}
	require.NoError(t, DB.Create(sneakyGrant).Error)
	consumed, deductions, err := ReserveUserBonusQuota(user.Id, 20)
	require.NoError(t, err)
	assert.Equal(t, 0, consumed)
	assert.Empty(t, deductions)

	// TryReserveWalletPool fallback: when real balance cannot cover the request and
	// Redis holds stale "0:0", it bypasses cache once and uses the newly granted bonus.
	require.NoError(t, DB.Model(&User{}).Where("id = ?", user.Id).Update("quota", 0).Error)
	require.NoError(t, populateUserCache(User{Id: user.Id, Username: user.Username, Role: user.Role, Status: user.Status, AuthVersion: 1, Quota: 0}))
	require.NoError(t, mr.Set(cacheKey, "0:0"))
	ok, bonusUsed, realUsed, poolDeductions, err := TryReserveWalletPool(user.Id, 20)
	require.NoError(t, err)
	assert.True(t, ok)
	assert.Equal(t, 20, bonusUsed)
	assert.Equal(t, 0, realUsed)
	require.Len(t, poolDeductions, 1)
	// Restore grant and user quota for remaining assertions.
	require.NoError(t, DB.Model(&UserBonusQuota{}).Where("id = ?", sneakyGrant.Id).Update("remaining_quota", 50).Error)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", user.Id).Update("quota", 100).Error)
	require.NoError(t, populateUserCache(User{Id: user.Id, Username: user.Username, Role: user.Role, Status: user.Status, AuthVersion: 1, Quota: 100}))

	// GetUserSpendableWalletQuota with fromDB=true bypasses Redis cache and refreshes it.
	spendable, err := GetUserSpendableWalletQuota(user.Id, true)
	require.NoError(t, err)
	assert.Equal(t, 150, spendable) // real 100 + bonus 50
	cached, err = mr.Get(cacheKey)
	require.NoError(t, err)
	assert.Equal(t, fmt.Sprintf("50:%d", sneakyGrant.ExpiresAt), cached)

	// 2. Admin adjustment writes through the fresh summary so a lagging SetNX reader cannot clobber it with stale "0:0".
	_, err = AdjustUserBonusQuota(user.Id, 1, common.RoleRootUser, "add", 70, 1)
	require.NoError(t, err)
	cached, err = mr.Get(cacheKey)
	require.NoError(t, err)
	assert.Equal(t, fmt.Sprintf("120:%d", sneakyGrant.ExpiresAt), cached)

	// Simulate a lagging cache-miss reader trying to write stale "0:0" via SetNX.
	cacheSetUserBonusSummary(user.Id, bonusQuotaSummary{total: 0, earliestExpiresAt: 0}, true)
	cached, err = mr.Get(cacheKey)
	require.NoError(t, err)
	assert.Equal(t, fmt.Sprintf("120:%d", sneakyGrant.ExpiresAt), cached)

	total, err = GetUserActiveBonusQuotaTotal(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 120, total)

	// 3. ReserveUserBonusQuota consumes and invalidates Redis cache.
	consumed, deductions, err = ReserveUserBonusQuota(user.Id, 30)
	require.NoError(t, err)
	assert.Equal(t, 30, consumed)
	require.Len(t, deductions, 1)
	assert.False(t, mr.Exists(cacheKey))

	// Re-hydrate after reserve -> 90 remaining.
	total, err = GetUserActiveBonusQuotaTotal(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 90, total)
	assert.True(t, mr.Exists(cacheKey))

	// 4. RefundUserBonusDeductions invalidates Redis cache.
	refunded, _, err := RefundUserBonusDeductions(user.Id, deductions, 10, false)
	require.NoError(t, err)
	assert.Equal(t, 10, refunded)
	assert.False(t, mr.Exists(cacheKey))

	total, err = GetUserActiveBonusQuotaTotal(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 100, total)

	// 5. TTL is capped by earliest_expires_at - now when grant expires sooner than SYNC_FREQUENCY.
	soonExp := common.GetTimestamp() + 5
	require.NoError(t, DB.Model(&UserBonusQuota{}).Where("id = ?", sneakyGrant.Id).Update("expires_at", soonExp).Error)
	invalidateUserBonusSummaryCache(user.Id)
	total, err = GetUserActiveBonusQuotaTotal(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 100, total)
	ttl := mr.TTL(cacheKey)
	assert.Greater(t, ttl, time.Duration(0))
	assert.LessOrEqual(t, ttl, 5*time.Second)

	// 6. Expired earliest_expires_at in Redis is treated as cache miss and re-queried.
	require.NoError(t, mr.Set(cacheKey, fmt.Sprintf("999:%d", common.GetTimestamp()-5)))
	total, err = GetUserActiveBonusQuotaTotal(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 100, total)
}
