package operation_setting

import (
	"github.com/QuantumNous/new-api/setting/config"
)

// BankTransferSetting 保存线下对公转账的收款信息。银行转账没有支付网关，
// 这里配置的是展示给用户的静态收款方数据，审核入账走独立的 controller。
// 收款账号保存后即生效（与支付宝/微信直连等渠道一致），清空并保存即下线。
type BankTransferSetting struct {
	PayeeName    string `json:"payee_name"`
	PayeeAccount string `json:"payee_account"`
	BankName     string `json:"bank_name"`
	Description  string `json:"description"`
}

var bankTransferSetting = BankTransferSetting{}

func init() {
	config.GlobalConfig.Register("bank_transfer", &bankTransferSetting)
}

func GetBankTransferSetting() *BankTransferSetting {
	return &bankTransferSetting
}
