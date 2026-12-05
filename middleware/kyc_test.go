package middleware

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupKycGateTest(t *testing.T) {
	t.Helper()
	previousDB := model.DB
	previousLogDB := model.LOG_DB
	previousRedis := common.RedisEnabled
	previousEnabled := common.KYCEnabled
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.UserVerification{}, &model.UserVerificationSession{}))
	model.DB = db
	model.LOG_DB = db
	common.RedisEnabled = false
	t.Cleanup(func() {
		model.DB = previousDB
		model.LOG_DB = previousLogDB
		common.RedisEnabled = previousRedis
		common.KYCEnabled = previousEnabled
		model.ResetKycVerifiedCacheForTest()
	})
}

func TestUserBlockedByKycExemptsAdmins(t *testing.T) {
	setupKycGateTest(t)
	common.KYCEnabled = true

	assert.False(t, userBlockedByKyc(1, common.RoleAdminUser))
	assert.False(t, userBlockedByKyc(1, common.RoleRootUser))
}

func TestUserBlockedByKycFollowsVerificationRecord(t *testing.T) {
	setupKycGateTest(t)
	common.KYCEnabled = true

	assert.True(t, userBlockedByKyc(42, common.RoleCommonUser))

	record := &model.UserVerification{
		UserId:       42,
		Type:         model.VerificationTypePersonal,
		Status:       model.VerificationStatusVerified,
		IdNumberHash: "kyc-gate-hash",
	}
	require.NoError(t, model.CreateUserVerification(record))
	model.ResetKycVerifiedCacheForTest()

	assert.False(t, userBlockedByKyc(42, common.RoleCommonUser))
}

func TestKycPathAllowedCoversVerificationFlow(t *testing.T) {
	assert.True(t, kycPathAllowed("POST", "/api/user/verification/start"))
	assert.True(t, kycPathAllowed("GET", "/api/user/verification/status"))
	assert.True(t, kycPathAllowed("GET", "/api/user/verification"))
	assert.True(t, kycPathAllowed("POST", "/api/user/auth/logout"))
	assert.True(t, kycPathAllowed("POST", "/api/user/auth/refresh"))
	assert.True(t, kycPathAllowed("GET", "/api/user/self"))
	assert.False(t, kycPathAllowed("GET", "/api/user/dashboard"))
}
