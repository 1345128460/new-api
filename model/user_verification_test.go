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
