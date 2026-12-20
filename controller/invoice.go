package controller

import (
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

const (
	invoiceMaxTitleLength = 255
	invoiceMaxTaxNoLength = 100
	invoiceMaxEmailLength = 255
	invoiceMaxNoteLength  = 255
)

type InvoiceApplyRequest struct {
	TradeNo string `json:"trade_no"`
	Title   string `json:"title"`
	TaxNo   string `json:"tax_no"`
	Email   string `json:"email"`
}

type AdminReviewInvoiceRequest struct {
	Id         int    `json:"id"`
	Action     string `json:"action"`
	InvoiceNo  string `json:"invoice_no"`
	ReviewNote string `json:"review_note"`
}

func validInvoiceEmail(email string) bool {
	at := strings.Index(email, "@")
	return at > 0 && at < len(email)-1 && !strings.Contains(email, " ")
}

// RequestInvoice 用户针对一笔已完成的充值订单提交发票申请。
// 平台只收集抬头/税号/邮箱三要素，管理员人工开票后邮件交付。
func RequestInvoice(c *gin.Context) {
	invoiceSetting := operation_setting.GetInvoiceSetting()
	if !invoiceSetting.Enabled {
		common.ApiErrorT(c, "Invoice requests are not enabled")
		return
	}

	var req InvoiceApplyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}

	tradeNo := strings.TrimSpace(req.TradeNo)
	title := strings.TrimSpace(req.Title)
	taxNo := strings.TrimSpace(req.TaxNo)
	email := strings.TrimSpace(req.Email)

	if tradeNo == "" {
		common.ApiErrorT(c, "The top-up order does not exist or is not eligible for invoicing")
		return
	}
	if title == "" || utf8.RuneCountInString(title) > invoiceMaxTitleLength {
		common.ApiErrorT(c, "The invoice title is required")
		return
	}
	if taxNo == "" || utf8.RuneCountInString(taxNo) > invoiceMaxTaxNoLength {
		common.ApiErrorT(c, "The tax number is required")
		return
	}
	if email == "" || utf8.RuneCountInString(email) > invoiceMaxEmailLength || !validInvoiceEmail(email) {
		common.ApiErrorT(c, "A valid email address is required")
		return
	}

	userId := c.GetInt("id")

	// 预检查金额门槛，归属与状态在 CreateInvoiceRequest 的事务内二次校验。
	topUp := model.GetTopUpByTradeNo(tradeNo)
	if topUp == nil || topUp.UserId != userId || topUp.Status != common.TopUpStatusSuccess {
		common.ApiErrorT(c, "The top-up order does not exist or is not eligible for invoicing")
		return
	}
	if invoiceSetting.MinAmount > 0 &&
		decimal.NewFromFloat(topUp.Money).LessThan(decimal.NewFromFloat(invoiceSetting.MinAmount)) {
		common.ApiErrorT(c, "Minimum invoice amount: {{amount}}", map[string]any{
			"amount": decimal.NewFromFloat(invoiceSetting.MinAmount).StringFixed(2),
		})
		return
	}

	invoice, err := model.CreateInvoiceRequest(userId, tradeNo, title, taxNo, email)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, invoice)
}

func GetMyInvoices(c *gin.Context) {
	userId := c.GetInt("id")
	pageInfo := common.GetPageQuery(c)

	invoices, total, err := model.GetUserInvoiceRequests(userId, pageInfo)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.Total = int(total)
	pageInfo.Items = invoices
	common.ApiSuccess(c, pageInfo)
}

func AdminListInvoices(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	keyword := c.Query("keyword")

	invoices, total, err := model.GetAllInvoiceRequests(keyword, pageInfo)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.Total = int(total)
	pageInfo.Items = invoices
	common.ApiSuccess(c, pageInfo)
}

// AdminReviewInvoice 管理员审核发票申请：approve 必须填写发票号，reject 必须填写原因。
func AdminReviewInvoice(c *gin.Context) {
	var req AdminReviewInvoiceRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.Id <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}

	var approved bool
	switch req.Action {
	case "approve":
		approved = true
		if strings.TrimSpace(req.InvoiceNo) == "" {
			common.ApiErrorT(c, "An invoice number is required to approve")
			return
		}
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

	invoiceNo := strings.TrimSpace(req.InvoiceNo)
	reviewNote := strings.TrimSpace(req.ReviewNote)
	if len(reviewNote) > invoiceMaxNoteLength {
		common.ApiErrorT(c, "Review note must be at most {{max}} characters", map[string]any{"max": invoiceMaxNoteLength})
		return
	}

	if err := model.ReviewInvoiceRequest(req.Id, approved, invoiceNo, reviewNote); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}
