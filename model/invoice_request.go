package model

import (
	"github.com/QuantumNous/new-api/common"

	"gorm.io/gorm"
)

// InvoiceRequest 是用户针对单笔 success 充值订单提交的发票申请。
// 平台只收集抬头/税号/邮箱三要素，管理员人工开具电子普通发票并邮件交付。
// TradeNo 不加数据库唯一约束：订单被驳回后允许重新申请，
// "同一订单最多存在一条 pending/issued 申请"的唯一性由应用层保证——
// CreateInvoiceRequest 在 TopUp 行锁事务内校验，并发提交会被串行化。
type InvoiceRequest struct {
	Id           int     `json:"id"`
	UserId       int     `json:"user_id" gorm:"index"`
	TradeNo      string  `json:"trade_no" gorm:"index;type:varchar(255)"`
	Amount       float64 `json:"amount"`
	Title        string  `json:"title" gorm:"type:varchar(255)"`
	TaxNo        string  `json:"tax_no" gorm:"type:varchar(100)"`
	Email        string  `json:"email" gorm:"type:varchar(255)"`
	Status       string  `json:"status" gorm:"type:varchar(20);index"`
	InvoiceNo    string  `json:"invoice_no" gorm:"type:varchar(255)"`
	ReviewNote   string  `json:"review_note" gorm:"type:varchar(255)"`
	CreateTime   int64   `json:"create_time"`
	CompleteTime int64   `json:"complete_time"`
}

var (
	ErrInvoiceOrderNotEligible  error = common.NewMessage("The top-up order does not exist or is not eligible for invoicing")
	ErrInvoiceRequestExists     error = common.NewMessage("Invoice request already exists for this order")
	ErrInvoiceRequestNotFound   error = common.NewMessage("Invoice request does not exist")
	ErrInvoiceRequestNotPending error = common.NewMessage("Invoice request is not pending review")
)

func CreateInvoiceRequest(userId int, tradeNo string, title string, taxNo string, email string) (*InvoiceRequest, error) {
	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}

	invoice := &InvoiceRequest{}
	err := DB.Transaction(func(tx *gorm.DB) error {
		topUp := &TopUp{}
		if err := lockForUpdate(tx).Where(refCol+" = ?", tradeNo).First(topUp).Error; err != nil {
			return ErrInvoiceOrderNotEligible
		}
		if topUp.UserId != userId || topUp.Status != common.TopUpStatusSuccess {
			return ErrInvoiceOrderNotEligible
		}

		// 同一订单同时只允许一条待处理/已开票的申请；rejected 不占用名额。
		var count int64
		if err := tx.Model(&InvoiceRequest{}).
			Where("trade_no = ? AND status IN ?", tradeNo, []string{common.InvoiceStatusPending, common.InvoiceStatusIssued}).
			Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			return ErrInvoiceRequestExists
		}

		invoice = &InvoiceRequest{
			UserId:     userId,
			TradeNo:    tradeNo,
			Amount:     topUp.Money,
			Title:      title,
			TaxNo:      taxNo,
			Email:      email,
			Status:     common.InvoiceStatusPending,
			CreateTime: common.GetTimestamp(),
		}
		return tx.Create(invoice).Error
	})
	if err != nil {
		return nil, err
	}
	return invoice, nil
}

func GetUserInvoiceRequests(userId int, pageInfo *common.PageInfo) ([]*InvoiceRequest, int64, error) {
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	var total int64
	if err := tx.Model(&InvoiceRequest{}).Where("user_id = ?", userId).Count(&total).Error; err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	var invoices []*InvoiceRequest
	if err := tx.Where("user_id = ?", userId).Order("id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&invoices).Error; err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	if err := tx.Commit().Error; err != nil {
		return nil, 0, err
	}
	return invoices, total, nil
}

// GetAllInvoiceRequests 获取全平台发票申请（管理员使用）。keyword 匹配订单号、抬头或邮箱。
func GetAllInvoiceRequests(keyword string, pageInfo *common.PageInfo) ([]*InvoiceRequest, int64, error) {
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	query := tx.Model(&InvoiceRequest{})
	if keyword != "" {
		pattern, perr := sanitizeLikePattern(keyword)
		if perr != nil {
			tx.Rollback()
			return nil, 0, perr
		}
		query = query.Where("trade_no LIKE ? ESCAPE '!' OR title LIKE ? ESCAPE '!' OR email LIKE ? ESCAPE '!'", pattern, pattern, pattern)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	var invoices []*InvoiceRequest
	if err := query.Order("id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&invoices).Error; err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	if err := tx.Commit().Error; err != nil {
		return nil, 0, err
	}
	return invoices, total, nil
}

// ReviewInvoiceRequest 原子完成发票申请审核：approve 需要发票号并置为 issued，
// reject 仅记录原因。对已 issued 的申请重复 approve 幂等返回 nil，
// 已 issued 或 rejected 的申请不能再被驳回。
func ReviewInvoiceRequest(id int, approved bool, invoiceNo string, reviewNote string) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		invoice := &InvoiceRequest{}
		if err := lockForUpdate(tx).Where("id = ?", id).First(invoice).Error; err != nil {
			return ErrInvoiceRequestNotFound
		}
		if invoice.Status == common.InvoiceStatusIssued && approved {
			return nil
		}
		if invoice.Status != common.InvoiceStatusPending {
			return ErrInvoiceRequestNotPending
		}

		invoice.CompleteTime = common.GetTimestamp()
		if approved {
			invoice.Status = common.InvoiceStatusIssued
			invoice.InvoiceNo = invoiceNo
		} else {
			invoice.Status = common.InvoiceStatusRejected
			invoice.ReviewNote = reviewNote
		}
		return tx.Save(invoice).Error
	})
}

// HasActiveInvoiceRequestForTradeNo 判断订单是否已存在待处理/已开票的申请，
// 供前端展示"申请开票/开票中/已开票"状态徽章时复用。
func GetLatestInvoiceRequestsByTradeNos(tradeNos []string) (map[string]*InvoiceRequest, error) {
	result := make(map[string]*InvoiceRequest)
	if len(tradeNos) == 0 {
		return result, nil
	}
	var invoices []*InvoiceRequest
	err := DB.Where("trade_no IN ?", tradeNos).Order("id desc").Find(&invoices).Error
	if err != nil {
		return nil, err
	}
	for _, invoice := range invoices {
		if _, exists := result[invoice.TradeNo]; !exists {
			result[invoice.TradeNo] = invoice
		}
	}
	return result, nil
}
