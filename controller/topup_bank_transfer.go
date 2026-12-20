package controller

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

const (
	bankTransferMaxSerialLength    = 128
	bankTransferMaxRemarkLength    = 255
	bankTransferMaxInFlightPerUser = 1
)

type BankTransferApplyRequest struct {
	Amount     int64   `json:"amount"`
	Money      float64 `json:"money"`
	BankSerial string  `json:"bank_serial"`
	UserRemark string  `json:"user_remark"`
}

type AdminReviewTopupRequest struct {
	TradeNo    string `json:"trade_no"`
	Action     string `json:"action"`
	ReviewNote string `json:"review_note"`
}

func bankTransferPayeeSnapshot() string {
	setting := operation_setting.GetBankTransferSetting()
	snapshot, err := common.Marshal(map[string]string{
		"payee_name":    setting.PayeeName,
		"payee_account": setting.PayeeAccount,
		"bank_name":     setting.BankName,
	})
	if err != nil {
		return ""
	}
	return string(snapshot)
}

// RequestBankTransfer 用户提交对公转账充值申请：
// 校验金额与系统折算应转账金额一致、银行流水号唯一，生成 pending_review 订单，
// 由管理员核对银行到账后在后台通过/驳回。
func RequestBankTransfer(c *gin.Context) {
	if !isBankTransferTopUpEnabled() {
		paymentError(c, common.NewMessage("Bank transfer top-up is not enabled"))
		return
	}

	var req BankTransferApplyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		paymentError(c, common.NewMessage("Invalid parameters"))
		return
	}

	userId := c.GetInt("id")

	if req.Amount < getMinTopup() {
		paymentError(c, common.NewMessage("Top-up amount cannot be less than {{min}}", map[string]any{"min": getMinTopup()}))
		return
	}
	if rejectInvalidTopUpQuota(c, userId, req.Amount) {
		return
	}

	bankSerial := strings.TrimSpace(req.BankSerial)
	if bankSerial == "" || len(bankSerial) > bankTransferMaxSerialLength {
		paymentError(c, common.NewMessage("Bank serial number is required and must be at most {{max}} characters", map[string]any{"max": bankTransferMaxSerialLength}))
		return
	}
	userRemark := strings.TrimSpace(req.UserRemark)
	if len(userRemark) > bankTransferMaxRemarkLength {
		paymentError(c, common.NewMessage("Remark must be at most {{max}} characters", map[string]any{"max": bankTransferMaxRemarkLength}))
		return
	}

	group, err := model.GetUserGroup(userId, true)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to get the user group"))
		return
	}
	payMoney := getPayMoney(req.Amount, group)
	if payMoney < 0.01 {
		paymentError(c, common.NewMessage("Payment amount is too low"))
		return
	}

	// 申请时用户填写的实转金额必须与系统折算出的应转账金额一致（2 位小数），
	// 管理员审核时仍会按银行到账记录二次核对。
	expectedMoney := decimal.NewFromFloat(payMoney).Round(2)
	claimedMoney := decimal.NewFromFloat(req.Money).Round(2)
	if !expectedMoney.Equal(claimedMoney) {
		paymentError(c, common.NewMessage("The transfer amount does not match, expected {{amount}}", map[string]any{
			"amount": expectedMoney.StringFixed(2),
		}))
		return
	}

	if pending, err := model.HasPendingBankTransferTopUp(userId); err != nil {
		logger.LogError(c.Request.Context(), common.LogText("Bank transfer apply failed to check pending orders user_id=%d error=%q", userId, err.Error()))
		paymentError(c, common.NewMessage("Failed to create order"))
		return
	} else if pending {
		paymentError(c, common.NewMessage("You already have a pending bank transfer request"))
		return
	}

	if exists, err := model.BankTransferSerialExists(bankSerial); err != nil {
		logger.LogError(c.Request.Context(), common.LogText("Bank transfer apply failed to check bank serial user_id=%d error=%q", userId, err.Error()))
		paymentError(c, common.NewMessage("Failed to create order"))
		return
	} else if exists {
		paymentError(c, common.NewMessage("This bank serial number has already been submitted"))
		return
	}

	tradeNo := fmt.Sprintf("USR%dBT%s%d", userId, common.GetRandomString(6), time.Now().Unix())
	topUp := &model.TopUp{
		UserId:          userId,
		Amount:          req.Amount,
		Money:           payMoney,
		TradeNo:         tradeNo,
		PaymentMethod:   model.PaymentMethodBankTransfer,
		PaymentProvider: model.PaymentProviderBankTransfer,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPendingReview,
		BankSerial:      bankSerial,
		PayeeSnapshot:   bankTransferPayeeSnapshot(),
		UserRemark:      userRemark,
	}
	if err := topUp.Insert(); err != nil {
		logger.LogError(c.Request.Context(), common.LogText("Bank transfer apply failed to create order user_id=%d trade_no=%s error=%q", userId, tradeNo, err.Error()))
		paymentError(c, common.NewMessage("Failed to create order"))
		return
	}

	logger.LogInfo(c.Request.Context(), common.LogText("Bank transfer request created user_id=%d trade_no=%s amount=%d money=%.2f bank_serial=%q", userId, tradeNo, req.Amount, payMoney, bankSerial))
	c.JSON(http.StatusOK, gin.H{
		"message": "success",
		"data": gin.H{
			"trade_no":    tradeNo,
			"amount":      req.Amount,
			"money":       payMoney,
			"bank_serial": bankSerial,
		},
	})
}

// AdminReviewTopUp 管理员审核对公转账申请：approve 入账，reject 需要填写原因。
func AdminReviewTopUp(c *gin.Context) {
	var req AdminReviewTopupRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.TradeNo == "" {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}

	var approved bool
	switch req.Action {
	case "approve":
		approved = true
	case "reject":
		approved = false
		if strings.TrimSpace(req.ReviewNote) == "" {
			common.ApiErrorT(c, "A rejection reason is required")
			return
		}
	default:
		common.ApiErrorT(c, "Invalid parameters")
		return
	}

	// 订单级互斥，防止并发审核
	LockOrder(req.TradeNo)
	defer UnlockOrder(req.TradeNo)

	reviewNote := strings.TrimSpace(req.ReviewNote)
	if len(reviewNote) > bankTransferMaxRemarkLength {
		common.ApiErrorT(c, "Review note must be at most {{max}} characters", map[string]any{"max": bankTransferMaxRemarkLength})
		return
	}

	if err := model.ReviewBankTransferTopUp(req.TradeNo, approved, reviewNote, c.ClientIP()); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}
