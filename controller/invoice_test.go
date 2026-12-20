package controller

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupInvoiceTest(t *testing.T) (ownerId int, strangerId int) {
	t.Helper()
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
	previousMaster, previousCache, previousRedis, previousSQLite := common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled, common.SQLitePath
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.SetDatabaseTypes(previousType, previousLogType)
		common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled, common.SQLitePath = previousMaster, previousCache, previousRedis, previousSQLite
	})
	t.Setenv("SQL_DSN", "")
	t.Setenv("LOG_SQL_DSN", "")
	// IsMasterNode=true 让 InitDB 执行 migrateDB，建出包括 InvoiceRequest 在内的全部表。
	common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled = true, false, false
	common.SQLitePath = filepath.Join(t.TempDir(), "invoice.db")
	require.NoError(t, model.InitDB())
	database := model.DB
	sqlDB, err := database.DB()
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
	model.LOG_DB = database
	common.SetLogDatabaseType(common.MainDatabaseType())

	owner := &model.User{Username: "invoice-owner", DisplayName: "Invoice Owner", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, AffCode: "inv-owner-aff"}
	require.NoError(t, database.Create(owner).Error)
	stranger := &model.User{Username: "invoice-stranger", DisplayName: "Invoice Stranger", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, AffCode: "inv-stranger-aff"}
	require.NoError(t, database.Create(stranger).Error)

	return owner.Id, stranger.Id
}

func createInvoiceTopUp(t *testing.T, userId int, tradeNo string, money float64, status string) *model.TopUp {
	t.Helper()
	topUp := &model.TopUp{
		UserId:          userId,
		Amount:          int64(money),
		Money:           money,
		TradeNo:         tradeNo,
		PaymentMethod:   model.PaymentMethodAlipay,
		PaymentProvider: model.PaymentProviderAlipay,
		CreateTime:      common.GetTimestamp(),
		Status:          status,
	}
	require.NoError(t, topUp.Insert())
	return topUp
}

func performInvoiceApply(t *testing.T, userId int, body any) *httptest.ResponseRecorder {
	t.Helper()
	payload, err := common.Marshal(body)
	require.NoError(t, err)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodPost, "/api/user/invoice/apply", strings.NewReader(string(payload)))
	context.Set("id", userId)
	RequestInvoice(context)
	return recorder
}

func invoiceApplyBody(tradeNo string) gin.H {
	return gin.H{
		"trade_no": tradeNo,
		"title":    "Acme Corp",
		"tax_no":   "91330100MA2ABC1234",
		"email":    "billing@example.com",
	}
}

func TestRequestInvoice(t *testing.T) {
	ownerId, strangerId := setupInvoiceTest(t)
	setting := operation_setting.GetInvoiceSetting()
	previousSetting := *setting
	t.Cleanup(func() { *setting = previousSetting })
	setting.Enabled = true
	setting.MinAmount = 0
	setting.Description = ""

	successTradeNo := "INV-SUCCESS-1"
	createInvoiceTopUp(t, ownerId, successTradeNo, 100, common.TopUpStatusSuccess)
	pendingTradeNo := "INV-PENDING-1"
	createInvoiceTopUp(t, ownerId, pendingTradeNo, 100, common.TopUpStatusPending)
	strangerTradeNo := "INV-STRANGER-1"
	createInvoiceTopUp(t, strangerId, strangerTradeNo, 100, common.TopUpStatusSuccess)

	t.Run("rejects when disabled", func(t *testing.T) {
		setting.Enabled = false
		recorder := performInvoiceApply(t, ownerId, invoiceApplyBody(successTradeNo))
		assert.Contains(t, recorder.Body.String(), `"success":false`)
		assert.Contains(t, recorder.Body.String(), "Invoice requests are not enabled")
		setting.Enabled = true
	})

	t.Run("rejects invalid fields", func(t *testing.T) {
		for name, body := range map[string]gin.H{
			"missing title": {"trade_no": successTradeNo, "tax_no": "91330100MA2ABC1234", "email": "billing@example.com"},
			"missing taxNo": {"trade_no": successTradeNo, "title": "Acme Corp", "email": "billing@example.com"},
			"invalid email": {"trade_no": successTradeNo, "title": "Acme Corp", "tax_no": "91330100MA2ABC1234", "email": "not-an-email"},
		} {
			recorder := performInvoiceApply(t, ownerId, body)
			assert.Contains(t, recorder.Body.String(), `"success":false`, name)
		}
	})

	t.Run("rejects non-success order", func(t *testing.T) {
		recorder := performInvoiceApply(t, ownerId, invoiceApplyBody(pendingTradeNo))
		assert.Contains(t, recorder.Body.String(), `"success":false`)
		assert.Contains(t, recorder.Body.String(), "not eligible for invoicing")
	})

	t.Run("rejects order of another user", func(t *testing.T) {
		recorder := performInvoiceApply(t, ownerId, invoiceApplyBody(strangerTradeNo))
		assert.Contains(t, recorder.Body.String(), `"success":false`)
		assert.Contains(t, recorder.Body.String(), "not eligible for invoicing")
	})

	t.Run("creates request for eligible order", func(t *testing.T) {
		recorder := performInvoiceApply(t, ownerId, invoiceApplyBody(successTradeNo))
		require.Contains(t, recorder.Body.String(), `"success":true`)

		var invoices []*model.InvoiceRequest
		require.NoError(t, model.DB.Where("trade_no = ?", successTradeNo).Find(&invoices).Error)
		require.Len(t, invoices, 1)
		assert.Equal(t, ownerId, invoices[0].UserId)
		assert.Equal(t, 100.0, invoices[0].Amount)
		assert.Equal(t, common.InvoiceStatusPending, invoices[0].Status)
		assert.Equal(t, "Acme Corp", invoices[0].Title)
		assert.Equal(t, "91330100MA2ABC1234", invoices[0].TaxNo)
		assert.Equal(t, "billing@example.com", invoices[0].Email)
	})

	t.Run("rejects duplicate active request", func(t *testing.T) {
		recorder := performInvoiceApply(t, ownerId, invoiceApplyBody(successTradeNo))
		assert.Contains(t, recorder.Body.String(), `"success":false`)
		assert.Contains(t, recorder.Body.String(), "already exists for this order")
	})

	t.Run("rejects below minimum amount", func(t *testing.T) {
		smallTradeNo := "INV-SMALL-1"
		createInvoiceTopUp(t, ownerId, smallTradeNo, 50, common.TopUpStatusSuccess)
		setting.MinAmount = 200
		recorder := performInvoiceApply(t, ownerId, invoiceApplyBody(smallTradeNo))
		assert.Contains(t, recorder.Body.String(), `"success":false`)
		assert.Contains(t, recorder.Body.String(), "Minimum invoice amount: 200.00")
		setting.MinAmount = 0
	})

	t.Run("allows re-apply after rejection", func(t *testing.T) {
		require.NoError(t, model.ReviewInvoiceRequest(invoiceIdForTrade(t, successTradeNo), false, "", "wrong title"))
		recorder := performInvoiceApply(t, ownerId, invoiceApplyBody(successTradeNo))
		assert.Contains(t, recorder.Body.String(), `"success":true`)
	})
}

func invoiceIdForTrade(t *testing.T, tradeNo string) int {
	t.Helper()
	var invoice model.InvoiceRequest
	require.NoError(t, model.DB.Where("trade_no = ?", tradeNo).Order("id desc").First(&invoice).Error)
	return invoice.Id
}

func performInvoiceReview(t *testing.T, body gin.H) *httptest.ResponseRecorder {
	t.Helper()
	payload, err := common.Marshal(body)
	require.NoError(t, err)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodPost, "/api/user/invoice/review", strings.NewReader(string(payload)))
	AdminReviewInvoice(context)
	return recorder
}

func TestAdminReviewInvoice(t *testing.T) {
	_, _ = setupInvoiceTest(t)
	tradeNo := "INV-REVIEW-1"
	createInvoiceTopUp(t, 1, tradeNo, 100, common.TopUpStatusSuccess)
	setting := operation_setting.GetInvoiceSetting()
	previousSetting := *setting
	t.Cleanup(func() { *setting = previousSetting })
	setting.Enabled = true

	recorder := performInvoiceApply(t, 1, invoiceApplyBody(tradeNo))
	require.Contains(t, recorder.Body.String(), `"success":true`)
	invoiceId := invoiceIdForTrade(t, tradeNo)

	t.Run("approve requires invoice number", func(t *testing.T) {
		recorder := performInvoiceReview(t, gin.H{"id": invoiceId, "action": "approve"})
		assert.Contains(t, recorder.Body.String(), `"success":false`)
		assert.Contains(t, recorder.Body.String(), "An invoice number is required to approve")
	})

	t.Run("reject requires reason", func(t *testing.T) {
		recorder := performInvoiceReview(t, gin.H{"id": invoiceId, "action": "reject"})
		assert.Contains(t, recorder.Body.String(), `"success":false`)
		assert.Contains(t, recorder.Body.String(), "A rejection reason is required")
	})

	t.Run("approve issues invoice", func(t *testing.T) {
		recorder := performInvoiceReview(t, gin.H{"id": invoiceId, "action": "approve", "invoice_no": "INV-2026-001"})
		require.Contains(t, recorder.Body.String(), `"success":true`)

		var invoice model.InvoiceRequest
		require.NoError(t, model.DB.Where("id = ?", invoiceId).First(&invoice).Error)
		assert.Equal(t, common.InvoiceStatusIssued, invoice.Status)
		assert.Equal(t, "INV-2026-001", invoice.InvoiceNo)
		assert.NotZero(t, invoice.CompleteTime)
	})

	t.Run("re-approve is idempotent", func(t *testing.T) {
		recorder := performInvoiceReview(t, gin.H{"id": invoiceId, "action": "approve", "invoice_no": "INV-2026-001"})
		assert.Contains(t, recorder.Body.String(), `"success":true`)
	})

	t.Run("issued request cannot be rejected", func(t *testing.T) {
		recorder := performInvoiceReview(t, gin.H{"id": invoiceId, "action": "reject", "review_note": "late"})
		assert.Contains(t, recorder.Body.String(), `"success":false`)
		assert.Contains(t, recorder.Body.String(), "not pending review")
	})

	t.Run("rejects pending request", func(t *testing.T) {
		otherTradeNo := "INV-REVIEW-2"
		createInvoiceTopUp(t, 1, otherTradeNo, 50, common.TopUpStatusSuccess)
		recorder := performInvoiceApply(t, 1, invoiceApplyBody(otherTradeNo))
		require.Contains(t, recorder.Body.String(), `"success":true`)
		otherId := invoiceIdForTrade(t, otherTradeNo)

		recorder = performInvoiceReview(t, gin.H{"id": otherId, "action": "reject", "review_note": "wrong amount"})
		require.Contains(t, recorder.Body.String(), `"success":true`)

		var invoice model.InvoiceRequest
		require.NoError(t, model.DB.Where("id = ?", otherId).First(&invoice).Error)
		assert.Equal(t, common.InvoiceStatusRejected, invoice.Status)
		assert.Equal(t, "wrong amount", invoice.ReviewNote)
	})
}
