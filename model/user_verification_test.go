package model

import (
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupVerificationTables(t *testing.T) {
	t.Helper()
	require.NoError(t, DB.AutoMigrate(&UserVerification{}, &UserVerificationSession{}))
	t.Cleanup(func() {
		DB.Exec("DELETE FROM user_verifications")
		DB.Exec("DELETE FROM user_verification_sessions")
		DB.Exec("DELETE FROM user_verification_drafts")
	})
}

func resetVerificationCache(t *testing.T, userId int) {
	t.Helper()
	kycVerifiedCacheInvalidate(userId)
	t.Cleanup(func() {
		kycVerifiedCacheInvalidate(userId)
	})
}

func TestKycStatusOfExplicitTriState(t *testing.T) {
	setupVerificationTables(t)
	resetVerificationCache(t, 9600)

	// Normal user without a record: unverified.
	assert.Equal(t, common.KycStatusUnverified, KycStatusOf(common.RoleCommonUser, 9600))

	// Admin/root without a record: exempt — never reported as factually
	// verified even though no verification exists.
	assert.Equal(t, common.KycStatusExempt, KycStatusOf(common.RoleAdminUser, 9601))
	assert.Equal(t, common.KycStatusExempt, KycStatusOf(common.RoleRootUser, 9602))

	// Normal user with a settled record: verified.
	record := &UserVerification{
		UserId:       9600,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusVerified,
		IdNumberHash: "hash-9600",
	}
	require.NoError(t, CreateUserVerification(record))
	resetVerificationCache(t, 9600)
	assert.Equal(t, common.KycStatusVerified, KycStatusOf(common.RoleCommonUser, 9600))
}

func TestIsUserVerifiedTransitionsWithRecord(t *testing.T) {
	setupVerificationTables(t)
	resetVerificationCache(t, 9001)

	assert.False(t, IsUserVerified(9001))

	record := &UserVerification{
		UserId:       9001,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusVerified,
		RealName:     "ciphertext",
		IdNumber:     "ciphertext",
		IdNumberHash: "hash-9001",
		VerifiedAt:   time.Now().Unix(),
	}
	require.NoError(t, CreateUserVerification(record))

	resetVerificationCache(t, 9001)
	assert.True(t, IsUserVerified(9001))
}

func TestIsUserVerifiedIgnoresFailedRecords(t *testing.T) {
	setupVerificationTables(t)
	resetVerificationCache(t, 9002)

	record := &UserVerification{
		UserId:       9002,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusFailed,
		IdNumberHash: "hash-9002",
	}
	require.NoError(t, CreateUserVerification(record))
	resetVerificationCache(t, 9002)

	assert.False(t, IsUserVerified(9002))
}

func TestCreateUserVerificationRejectsUnknownType(t *testing.T) {
	setupVerificationTables(t)
	record := &UserVerification{
		UserId: 9003,
		Type:   "unknown",
		Status: VerificationStatusVerified,
	}
	require.Error(t, CreateUserVerification(record))
}

func TestIdNumberHashUniqueAcrossUsers(t *testing.T) {
	setupVerificationTables(t)

	first := &UserVerification{
		UserId:       9010,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusVerified,
		IdNumberHash: "shared-id-hash",
	}
	require.NoError(t, CreateUserVerification(first))

	second := &UserVerification{
		UserId:       9011,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusVerified,
		IdNumberHash: "shared-id-hash",
	}
	require.Error(t, CreateUserVerification(second))
}

func TestClaimVerificationSessionForSettlementIsIdempotent(t *testing.T) {
	setupVerificationTables(t)

	session := &UserVerificationSession{
		UserId:    9020,
		Type:      VerificationTypePersonal,
		CertifyId: "certify-claim",
		Status:    VerificationSessionFacePending,
		ExpiresAt: time.Now().Add(time.Minute).Unix(),
	}
	require.NoError(t, CreateUserVerificationSession(session))

	claimed, err := ClaimVerificationSessionForSettlement(session.Id)
	require.NoError(t, err)
	assert.True(t, claimed)

	claimed, err = ClaimVerificationSessionForSettlement(session.Id)
	require.NoError(t, err)
	assert.False(t, claimed)
}

func TestExpireStaleVerificationSessionsOnlyTouchesUnfinished(t *testing.T) {
	setupVerificationTables(t)

	stale := &UserVerificationSession{
		UserId:    9030,
		Type:      VerificationTypePersonal,
		CertifyId: "certify-stale",
		Status:    VerificationSessionFacePending,
		ExpiresAt: time.Now().Add(-time.Minute).Unix(),
	}
	require.NoError(t, CreateUserVerificationSession(stale))
	passed := &UserVerificationSession{
		UserId:    9030,
		Type:      VerificationTypeEnterprise,
		CertifyId: "certify-passed",
		Status:    VerificationSessionPassed,
		ExpiresAt: time.Now().Add(-time.Minute).Unix(),
	}
	require.NoError(t, CreateUserVerificationSession(passed))

	require.NoError(t, ExpireStaleVerificationSessions(9030))

	var staleAfter, passedAfter UserVerificationSession
	require.NoError(t, DB.First(&staleAfter, stale.Id).Error)
	assert.Equal(t, VerificationSessionExpired, staleAfter.Status)
	require.NoError(t, DB.First(&passedAfter, passed.Id).Error)
	assert.Equal(t, VerificationSessionPassed, passedAfter.Status)
}

func TestCountVerificationSessionsToday(t *testing.T) {
	setupVerificationTables(t)

	count, err := CountVerificationSessionsToday(9040)
	require.NoError(t, err)
	assert.Equal(t, int64(0), count)

	session := &UserVerificationSession{
		UserId:    9040,
		Type:      VerificationTypePersonal,
		CertifyId: "certify-count",
		Status:    VerificationSessionFacePending,
		ExpiresAt: time.Now().Add(time.Minute).Unix(),
	}
	require.NoError(t, CreateUserVerificationSession(session))

	count, err = CountVerificationSessionsToday(9040)
	require.NoError(t, err)
	assert.Equal(t, int64(1), count)
}

func TestDeleteUserVerificationDataByUserId(t *testing.T) {
	setupVerificationTables(t)
	resetVerificationCache(t, 9050)

	record := &UserVerification{
		UserId:       9050,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusVerified,
		IdNumberHash: "hash-9050",
	}
	require.NoError(t, CreateUserVerification(record))
	session := &UserVerificationSession{
		UserId:    9050,
		Type:      VerificationTypePersonal,
		CertifyId: "certify-9050",
		Status:    VerificationSessionFacePending,
		ExpiresAt: time.Now().Add(time.Minute).Unix(),
	}
	require.NoError(t, CreateUserVerificationSession(session))

	require.NoError(t, deleteUserVerificationDataByUserId(DB, 9050))

	var count int64
	DB.Model(&UserVerification{}).Where("user_id = ?", 9050).Count(&count)
	assert.Equal(t, int64(0), count)
	DB.Model(&UserVerificationSession{}).Where("user_id = ?", 9050).Count(&count)
	assert.Equal(t, int64(0), count)
}

func TestAttachKycStatusToUsers(t *testing.T) {
	t.Setenv("KYC_AES_KEY", "test-secret")
	setupVerificationTables(t)

	verifiedAt := time.Now().Unix()
	require.NoError(t, CreateUserVerification(&UserVerification{
		UserId:       9700,
		Type:         VerificationTypeEnterprise,
		Status:       VerificationStatusVerified,
		Method:       "aliyun-enterprise",
		IdNumberHash: "hash-9700",
		VerifiedAt:   verifiedAt,
	}))
	require.NoError(t, CreateUserVerification(&UserVerification{
		UserId:       9701,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusFailed,
		IdNumberHash: "hash-9701",
	}))
	require.NoError(t, SetUserKycExempt(9704, true))

	users := []*User{
		{Id: 9700, Role: common.RoleCommonUser},
		{Id: 9701, Role: common.RoleCommonUser},
		{Id: 9702, Role: common.RoleCommonUser},
		{Id: 9703, Role: common.RoleAdminUser},
		{Id: 9704, Role: common.RoleCommonUser},
	}
	AttachKycStatusToUsers(users)

	require.Len(t, users, 5)
	// Verified record carries type, source method and time.
	assert.Equal(t, common.KycStatusVerified, users[0].KycStatus)
	assert.Equal(t, VerificationTypeEnterprise, users[0].KycType)
	assert.Equal(t, "aliyun-enterprise", users[0].KycMethod)
	assert.Equal(t, verifiedAt, users[0].KycVerifiedAt)
	// A failed record does not count as verified.
	assert.Equal(t, common.KycStatusUnverified, users[1].KycStatus)
	assert.Empty(t, users[1].KycType)
	assert.Empty(t, users[1].KycMethod)
	assert.Equal(t, int64(0), users[1].KycVerifiedAt)
	// No record: unverified.
	assert.Equal(t, common.KycStatusUnverified, users[2].KycStatus)
	// Admin: exempt regardless of records.
	assert.Equal(t, common.KycStatusExempt, users[3].KycStatus)
	// Exempt record: exempt with its method.
	assert.Equal(t, common.KycStatusExempt, users[4].KycStatus)
	assert.Equal(t, "exempt", users[4].KycMethod)

	// Empty input is a no-op.
	assert.NotPanics(t, func() { AttachKycStatusToUsers(nil) })
}

func TestSetUserKycExemptLifecycle(t *testing.T) {
	t.Setenv("KYC_AES_KEY", "test-secret")
	setupVerificationTables(t)
	resetVerificationCache(t, 9800)

	require.NoError(t, SetUserKycExempt(9800, true))
	// The gate passes via exemption, but the status is exempt, not verified.
	assert.True(t, IsUserVerified(9800))
	assert.Equal(t, common.KycStatusExempt, KycStatusOf(common.RoleCommonUser, 9800))
	assert.False(t, HasSettledVerification(9800))

	var record UserVerification
	require.NoError(t, DB.Where("user_id = ?", 9800).First(&record).Error)
	assert.Equal(t, VerificationStatusExempt, record.Status)
	assert.Equal(t, VerificationTypeExempt, record.Type)
	assert.Empty(t, record.RealName)
	assert.Empty(t, record.IdNumber)

	// Granting twice is idempotent (the row is replaced).
	require.NoError(t, SetUserKycExempt(9800, true))
	require.NoError(t, SetUserKycExempt(9800, false))
	assert.False(t, IsUserVerified(9800))
	assert.Equal(t, common.KycStatusUnverified, KycStatusOf(common.RoleCommonUser, 9800))
}

func TestSetUserKycExemptRefusesVerifiedUser(t *testing.T) {
	t.Setenv("KYC_AES_KEY", "test-secret")
	setupVerificationTables(t)
	require.NoError(t, CreateUserVerification(&UserVerification{
		UserId:       9810,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusVerified,
		IdNumberHash: "hash-9810",
	}))

	require.Error(t, SetUserKycExempt(9810, true))
	assert.Equal(t, common.KycStatusVerified, KycStatusOf(common.RoleCommonUser, 9810))
	assert.True(t, HasSettledVerification(9810))
}

func TestUpsertUserVerificationUpgradesExemptRecord(t *testing.T) {
	t.Setenv("KYC_AES_KEY", "test-secret")
	setupVerificationTables(t)
	require.NoError(t, SetUserKycExempt(9820, true))
	var exemptRecord UserVerification
	require.NoError(t, DB.Where("user_id = ?", 9820).First(&exemptRecord).Error)

	newRecord := &UserVerification{
		UserId:       9820,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusVerified,
		IdNumberHash: "hash-9820",
		VerifiedAt:   time.Now().Unix(),
	}
	require.NoError(t, UpsertUserVerification(newRecord))

	var upgraded UserVerification
	require.NoError(t, DB.Where("user_id = ?", 9820).First(&upgraded).Error)
	assert.Equal(t, VerificationStatusVerified, upgraded.Status)
	assert.Equal(t, VerificationTypePersonal, upgraded.Type)
	assert.Equal(t, "hash-9820", upgraded.IdNumberHash)
	// Same row upgraded in place, not a second insert.
	assert.Equal(t, exemptRecord.Id, upgraded.Id)

	// A settled verification is never overwritten.
	require.Error(t, UpsertUserVerification(&UserVerification{
		UserId:       9820,
		Type:         VerificationTypePersonal,
		Status:       VerificationStatusVerified,
		IdNumberHash: "hash-9821",
	}))
}
