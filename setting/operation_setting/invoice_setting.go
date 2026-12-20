package operation_setting

import (
	"github.com/QuantumNous/new-api/setting/config"
)

// InvoiceSetting 控制充值订单发票申请功能。平台仅收集抬头/税号/邮箱三要素，
// 由管理员人工开具电子普通发票并通过邮件交付给用户，不对接任何开票 API。
type InvoiceSetting struct {
	Enabled     bool    `json:"enabled"`
	MinAmount   float64 `json:"min_amount"`
	Description string  `json:"description"`
}

var invoiceSetting = InvoiceSetting{}

func init() {
	config.GlobalConfig.Register("invoice_setting", &invoiceSetting)
}

func GetInvoiceSetting() *InvoiceSetting {
	return &invoiceSetting
}
