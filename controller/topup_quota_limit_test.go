package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestTopUpQuotaValidation(t *testing.T) {
	oldQuotaPerUnit := common.QuotaPerUnit
	oldDisplayType := operation_setting.GetGeneralSetting().QuotaDisplayType
	common.QuotaPerUnit = 500000
	t.Cleanup(func() {
		common.QuotaPerUnit = oldQuotaPerUnit
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplayType
	})

	testCases := []struct {
		name        string
		displayType string
		amount      int64
		wantQuota   int
		wantErr     bool
	}{
		{
			name:        "currency amount below limit",
			displayType: operation_setting.QuotaDisplayTypeUSD,
			amount:      4294,
			wantQuota:   2_147_000_000,
		},
		{
			name:        "currency amount above limit",
			displayType: operation_setting.QuotaDisplayTypeUSD,
			amount:      4295,
			wantQuota:   2_147_500_000,
		},
		{
			name:        "token amount preserves settlement truncation",
			displayType: operation_setting.QuotaDisplayTypeTokens,
			amount:      2_147_500_000,
			wantQuota:   2_147_500_000,
		},
		{
			name:        "token amount above legacy int32 range",
			displayType: operation_setting.QuotaDisplayTypeTokens,
			amount:      4_294_500_000,
			wantQuota:   4_294_500_000,
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			operation_setting.GetGeneralSetting().QuotaDisplayType = tc.displayType
			quota, err := getTopUpQuota(tc.amount)
			if tc.wantErr {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tc.wantQuota, quota)
		})
	}
}

func TestValidateTopUpQuotaReturnsMaximumAmount(t *testing.T) {
	oldQuotaPerUnit := common.QuotaPerUnit
	oldDisplayType := operation_setting.GetGeneralSetting().QuotaDisplayType
	common.QuotaPerUnit = 500000
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	t.Cleanup(func() {
		common.QuotaPerUnit = oldQuotaPerUnit
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplayType
	})

	maxAmount := decimal.NewFromInt(common.MaxWalletQuota).
		Div(decimal.NewFromFloat(common.QuotaPerUnit)).
		Floor().IntPart()

	_, err := validateTopUpQuota(maxAmount)
	require.NoError(t, err)
	_, err = validateTopUpQuota(maxAmount + 1)
	require.EqualError(t, err, fmt.Sprintf("Top-up amount cannot exceed %d", maxAmount))
}

func TestRequestAmountRejectsTopUpThatCannotBeSettled(t *testing.T) {
	oldQuotaPerUnit := common.QuotaPerUnit
	oldDisplayType := operation_setting.GetGeneralSetting().QuotaDisplayType
	common.QuotaPerUnit = 500000
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	t.Cleanup(func() {
		common.QuotaPerUnit = oldQuotaPerUnit
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplayType
	})

	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	maxAmount := decimal.NewFromInt(common.MaxWalletQuota).
		Div(decimal.NewFromFloat(common.QuotaPerUnit)).
		Floor().IntPart()
	ctx.Request = httptest.NewRequest(
		http.MethodPost,
		"/api/user/amount",
		strings.NewReader(fmt.Sprintf(`{"amount":%d}`, maxAmount+1)),
	)
	ctx.Request.Header.Set("Content-Type", "application/json")

	RequestAmount(ctx)

	assert.Equal(t, http.StatusOK, recorder.Code)
	assert.JSONEq(t, fmt.Sprintf(`{"message":"error","data":"Top-up amount cannot exceed %d","message_key":"Top-up amount cannot exceed {{max}}","message_params":{"max":%d}}`, maxAmount, maxAmount), recorder.Body.String())
}

func TestRequestAmountRejectsTopUpThatWouldOverflowWallet(t *testing.T) {
	oldQuotaPerUnit := common.QuotaPerUnit
	oldDisplayType := operation_setting.GetGeneralSetting().QuotaDisplayType
	oldDB := model.DB
	common.QuotaPerUnit = 500000
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD

	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.User{}))
	model.DB = db
	t.Cleanup(func() {
		common.QuotaPerUnit = oldQuotaPerUnit
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplayType
		model.DB = oldDB
		sqlDB, dbErr := db.DB()
		if dbErr == nil {
			require.NoError(t, sqlDB.Close())
		}
	})

	require.NoError(t, model.DB.Create(&model.User{
		Id:       42,
		Username: "topup_capacity_user",
		Quota:    common.MaxWalletQuota - 100_000,
		Status:   common.UserStatusEnabled,
	}).Error)

	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Set("id", 42)
	ctx.Request = httptest.NewRequest(
		http.MethodPost,
		"/api/user/amount",
		strings.NewReader(`{"amount":1}`),
	)
	ctx.Request.Header.Set("Content-Type", "application/json")

	RequestAmount(ctx)

	assert.Equal(t, http.StatusOK, recorder.Code)
	assert.JSONEq(t, `{"message":"error","data":"Top-up quota limit exceeded","message_key":"Top-up quota limit exceeded"}`, recorder.Body.String())
}

func TestValidateCreditedQuotaRejectsOverflow(t *testing.T) {
	_, err := validateCreditedQuota(decimal.NewFromInt(int64(common.MaxWalletQuota / 2)))
	require.NoError(t, err)
	_, err = validateCreditedQuota(decimal.Zero)
	require.EqualError(t, err, "Top-up quota must be greater than 0")
	_, err = validateCreditedQuota(decimal.NewFromInt(common.MaxWalletQuota + 1))
	require.EqualError(
		t,
		err,
		"Top-up quota exceeds the range the system can represent",
	)
}

func TestStripeCreditedQuotaIncludesGroupRatio(t *testing.T) {
	oldQuotaPerUnit := common.QuotaPerUnit
	oldTopupGroupRatio := common.TopupGroupRatio2JSONString()
	common.QuotaPerUnit = 500000
	require.NoError(t, common.UpdateTopupGroupRatioByJSONString(`{"vip":2}`))
	t.Cleanup(func() {
		common.QuotaPerUnit = oldQuotaPerUnit
		require.NoError(t, common.UpdateTopupGroupRatioByJSONString(oldTopupGroupRatio))
	})

	_, err := validateCreditedQuota(getStripeCreditedQuota(2147, "vip"))
	require.NoError(t, err)
	_, err = validateCreditedQuota(getStripeCreditedQuota(2148, "vip"))
	require.NoError(t, err)
	_, err = validateCreditedQuota(getStripeCreditedQuota(int64(common.MaxWalletQuota), "vip"))
	require.Error(t, err)

	require.NoError(t, common.UpdateTopupGroupRatioByJSONString(`{"free":0}`))
	assert.True(t, decimal.NewFromInt(500000).Equal(getStripeCreditedQuota(1, "free")))
}

func TestBankTransferApplyAndReview(t *testing.T) {
	oldQuotaPerUnit := common.QuotaPerUnit
	oldDisplayType := operation_setting.GetGeneralSetting().QuotaDisplayType
	oldPrice := operation_setting.Price
	paymentSetting := operation_setting.GetPaymentSetting()
	oldCompliance := *paymentSetting
	bankTransferSetting := operation_setting.GetBankTransferSetting()
	oldBankTransfer := *bankTransferSetting

	common.QuotaPerUnit = 500000
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	operation_setting.Price = 7.3
	paymentSetting.ComplianceConfirmed = true
	paymentSetting.ComplianceTermsVersion = operation_setting.CurrentComplianceTermsVersion
	bankTransferSetting.PayeeName = "Test Ltd"
	bankTransferSetting.PayeeAccount = "6222000011112222"
	bankTransferSetting.BankName = "Test Bank"

	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
	previousMaster, previousCache, previousRedis, previousSQLite := common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled, common.SQLitePath
	t.Cleanup(func() {
		common.QuotaPerUnit = oldQuotaPerUnit
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplayType
		operation_setting.Price = oldPrice
		*paymentSetting = oldCompliance
		*bankTransferSetting = oldBankTransfer
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.SetDatabaseTypes(previousType, previousLogType)
		common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled, common.SQLitePath = previousMaster, previousCache, previousRedis, previousSQLite
	})

	t.Setenv("SQL_DSN", "")
	t.Setenv("LOG_SQL_DSN", "")
	common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled = false, false, false
	common.SQLitePath = filepath.Join(t.TempDir(), "bank_transfer.db")
	require.NoError(t, model.InitDB())
	database := model.DB
	sqlDB, err := database.DB()
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
	model.LOG_DB = database
	common.SetLogDatabaseType(common.MainDatabaseType())
	require.NoError(t, database.AutoMigrate(&model.User{}, &model.TopUp{}, &model.Log{}))

	require.NoError(t, database.Create(&model.User{
		Id:       42,
		Username: "bank_transfer_user",
		Quota:    0,
		Status:   common.UserStatusEnabled,
		Group:    "default",
		AffCode:  "btu42",
	}).Error)
	require.NoError(t, database.Create(&model.User{
		Id:       43,
		Username: "bank_transfer_user2",
		Quota:    0,
		Status:   common.UserStatusEnabled,
		Group:    "default",
		AffCode:  "btu43",
	}).Error)

	gin.SetMode(gin.TestMode)

	applyBankTransfer := func(userId int, body string) *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(recorder)
		ctx.Set("id", userId)
		ctx.Request = httptest.NewRequest(
			http.MethodPost,
			"/api/user/bank_transfer/apply",
			strings.NewReader(body),
		)
		ctx.Request.Header.Set("Content-Type", "application/json")
		RequestBankTransfer(ctx)
		return recorder
	}

	reviewOrder := func(body string) *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(recorder)
		ctx.Request = httptest.NewRequest(
			http.MethodPost,
			"/api/user/topup/review",
			strings.NewReader(body),
		)
		ctx.Request.Header.Set("Content-Type", "application/json")
		AdminReviewTopUp(ctx)
		return recorder
	}

	t.Run("apply is rejected when no payee account is configured", func(t *testing.T) {
		bankTransferSetting.PayeeAccount = ""
		defer func() { bankTransferSetting.PayeeAccount = "6222000011112222" }()

		recorder := applyBankTransfer(42, `{"amount":1,"money":7.3,"bank_serial":"TX-DISABLED"}`)
		assert.Equal(t, http.StatusOK, recorder.Code)
		assert.Contains(t, recorder.Body.String(), "Bank transfer top-up is not enabled")
	})

	t.Run("apply rejects mismatched transfer amount and missing serial", func(t *testing.T) {
		recorder := applyBankTransfer(42, `{"amount":1,"money":9.99,"bank_serial":"TX-BAD-MONEY"}`)
		assert.Equal(t, http.StatusOK, recorder.Code)
		assert.Contains(t, recorder.Body.String(), "does not match")

		recorder = applyBankTransfer(42, `{"amount":1,"money":7.3,"bank_serial":""}`)
		assert.Equal(t, http.StatusOK, recorder.Code)
		assert.Contains(t, recorder.Body.String(), "Bank serial number is required")
	})

	t.Run("apply creates a pending review order and enforces in-flight and serial uniqueness", func(t *testing.T) {
		recorder := applyBankTransfer(42, `{"amount":1,"money":7.3,"bank_serial":"TX100","user_remark":"first"}`)
		require.Equal(t, http.StatusOK, recorder.Code)
		require.Contains(t, recorder.Body.String(), `"message":"success"`, recorder.Body.String())

		order := &model.TopUp{}
		require.NoError(t, database.Where("user_id = ?", 42).First(order).Error)
		assert.Equal(t, common.TopUpStatusPendingReview, order.Status)
		assert.Equal(t, model.PaymentProviderBankTransfer, order.PaymentProvider)
		assert.Equal(t, model.PaymentMethodBankTransfer, order.PaymentMethod)
		assert.Equal(t, "TX100", order.BankSerial)
		assert.Equal(t, "first", order.UserRemark)
		assert.Contains(t, order.PayeeSnapshot, "6222000011112222")

		var user model.User
		require.NoError(t, database.Where("id = ?", 42).First(&user).Error)
		assert.Equal(t, 0, user.Quota, "quota must not change before review")

		// One in-flight application per user.
		recorder = applyBankTransfer(42, `{"amount":1,"money":7.3,"bank_serial":"TX-SECOND"}`)
		assert.Contains(t, recorder.Body.String(), "pending bank transfer request")

		// Bank serial numbers cannot be reused across users.
		recorder = applyBankTransfer(43, `{"amount":1,"money":7.3,"bank_serial":"TX100"}`)
		assert.Contains(t, recorder.Body.String(), "already been submitted")
	})

	t.Run("review approve credits quota once and reject requires a reason", func(t *testing.T) {
		order := &model.TopUp{}
		require.NoError(t, database.Where("user_id = ?", 42).First(order).Error)

		// Reject without a reason is refused.
		recorder := reviewOrder(fmt.Sprintf(`{"trade_no":%q,"action":"reject"}`, order.TradeNo))
		assert.Contains(t, recorder.Body.String(), "rejection reason is required")

		recorder = reviewOrder(fmt.Sprintf(`{"trade_no":%q,"action":"approve"}`, order.TradeNo))
		require.Equal(t, http.StatusOK, recorder.Code)

		var user model.User
		require.NoError(t, database.Where("id = ?", 42).First(&user).Error)
		assert.Equal(t, 500000, user.Quota)

		require.NoError(t, database.Where("trade_no = ?", order.TradeNo).First(order).Error)
		assert.Equal(t, common.TopUpStatusSuccess, order.Status)

		// Repeated approve is idempotent and must not credit twice.
		recorder = reviewOrder(fmt.Sprintf(`{"trade_no":%q,"action":"approve"}`, order.TradeNo))
		require.Equal(t, http.StatusOK, recorder.Code)
		require.NoError(t, database.Where("id = ?", 42).First(&user).Error)
		assert.Equal(t, 500000, user.Quota)
	})

	t.Run("review reject keeps quota unchanged and stores the reason", func(t *testing.T) {
		recorder := applyBankTransfer(43, `{"amount":2,"money":14.6,"bank_serial":"TX200"}`)
		require.Equal(t, http.StatusOK, recorder.Code)

		order := &model.TopUp{}
		require.NoError(t, database.Where("user_id = ?", 43).First(order).Error)

		recorder = reviewOrder(fmt.Sprintf(`{"trade_no":%q,"action":"reject","review_note":"serial not found in bank statement"}`, order.TradeNo))
		require.Equal(t, http.StatusOK, recorder.Code)

		require.NoError(t, database.Where("trade_no = ?", order.TradeNo).First(order).Error)
		assert.Equal(t, common.TopUpStatusRejected, order.Status)
		assert.Equal(t, "serial not found in bank statement", order.ReviewNote)

		var user model.User
		require.NoError(t, database.Where("id = ?", 43).First(&user).Error)
		assert.Equal(t, 0, user.Quota)
	})
}
