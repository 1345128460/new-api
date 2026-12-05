package controller

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
	"github.com/smartwalle/alipay/v3"
	"github.com/thanhpk/randstr"
)

type AlipayPayRequest struct {
	Amount int64 `json:"amount"`
}

func getAlipayClient() *alipay.Client {
	if setting.AlipayAppId == "" || setting.AlipayPrivateKey == "" || setting.AlipayPublicKey == "" {
		return nil
	}
	client, err := alipay.New(setting.AlipayAppId, setting.AlipayPrivateKey, true)
	if err != nil {
		return nil
	}
	// 平台公钥用于验证异步通知签名；加载失败视为配置不完整。
	if err := client.LoadAliPayPublicKey(setting.AlipayPublicKey); err != nil {
		return nil
	}
	return client
}

func RequestAlipayPay(c *gin.Context) {
	if !isAlipayTopUpEnabled() {
		paymentError(c, common.NewMessage("Alipay configuration is incomplete"))
		return
	}

	var req AlipayPayRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		paymentError(c, common.NewMessage("Invalid parameters"))
		return
	}
	if req.Amount < getMinTopup() {
		paymentError(c, common.NewMessage("Top-up amount cannot be less than {{min}}", map[string]any{"min": getMinTopup()}))
		return
	}
	id := c.GetInt("id")
	if rejectInvalidTopUpQuota(c, id, req.Amount) {
		return
	}

	group, err := model.GetUserGroup(id, true)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to get the user group"))
		return
	}
	payMoney := getPayMoney(req.Amount, group)
	if payMoney < 0.01 {
		paymentError(c, common.NewMessage("Payment amount is too low"))
		return
	}

	client := getAlipayClient()
	if client == nil {
		paymentError(c, common.NewMessage("Payment information has not been configured by administrator"))
		return
	}

	callBackAddress := service.GetCallbackAddress()
	notifyUrl, _ := url.Parse(callBackAddress + "/api/alipay/notify")
	returnUrl, _ := url.Parse(paymentReturnPath("/usage-logs"))
	tradeNo := fmt.Sprintf("ALIPAY-%d-%d-%s", id, time.Now().UnixMilli(), randstr.String(6))

	amount := req.Amount
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		dAmount := decimal.NewFromInt(amount)
		dQuotaPerUnit := decimal.NewFromFloat(common.QuotaPerUnit)
		amount = dAmount.Div(dQuotaPerUnit).IntPart()
	}
	topUp := &model.TopUp{
		UserId:          id,
		Amount:          amount,
		Money:           payMoney,
		TradeNo:         tradeNo,
		PaymentMethod:   model.PaymentMethodAlipay,
		PaymentProvider: model.PaymentProviderAlipay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}
	if err := topUp.Insert(); err != nil {
		logger.LogError(c.Request.Context(), common.LogText("Alipay failed to create top-up order user_id=%d trade_no=%s amount=%d error=%q", id, tradeNo, req.Amount, err.Error()))
		paymentError(c, common.NewMessage("Failed to create order"))
		return
	}

	// TradePagePay 只做本地签名组 URL，不发起网络请求。
	pagePay := alipay.TradePagePay{}
	pagePay.NotifyURL = notifyUrl.String()
	pagePay.ReturnURL = returnUrl.String()
	pagePay.Trade.Subject = fmt.Sprintf("TUC%d", req.Amount)
	pagePay.Trade.OutTradeNo = tradeNo
	pagePay.Trade.ProductCode = "FAST_INSTANT_TRADE_PAY"
	pagePay.Trade.TotalAmount = decimal.NewFromFloat(payMoney).StringFixed(2)
	payUrl, err := client.TradePagePay(pagePay)
	if err != nil {
		topUp.Status = common.TopUpStatusFailed
		_ = topUp.Update()
		logger.LogError(c.Request.Context(), common.LogText("Alipay failed to build payment page user_id=%d trade_no=%s amount=%d error=%q", id, tradeNo, req.Amount, err.Error()))
		paymentError(c, common.NewMessage("Failed to start payment"))
		return
	}
	logger.LogInfo(c.Request.Context(), common.LogText("Alipay top-up order created user_id=%d trade_no=%s amount=%d money=%.2f", id, tradeNo, req.Amount, payMoney))
	c.JSON(http.StatusOK, gin.H{"message": "success", "url": payUrl.String()})
}

// AlipayNotify 处理支付宝异步通知（application/x-www-form-urlencoded POST）。
// GetTradeNotification 内部先做 RSA2 验签，失败直接返回错误。
func AlipayNotify(c *gin.Context) {
	if !isAlipayWebhookEnabled() {
		logger.LogWarn(c.Request.Context(), common.LogText("Alipay webhook rejected reason=webhook_disabled path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		_, _ = c.Writer.Write([]byte("failure"))
		return
	}

	client := getAlipayClient()
	if client == nil {
		logger.LogError(c.Request.Context(), common.LogText("Alipay client is not initialized path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		_, _ = c.Writer.Write([]byte("failure"))
		return
	}

	notification, err := client.GetTradeNotification(c.Request)
	if err != nil {
		logger.LogWarn(c.Request.Context(), common.LogText("Alipay webhook signature verification failed path=%q client_ip=%s error=%q", c.Request.RequestURI, c.ClientIP(), err.Error()))
		_, _ = c.Writer.Write([]byte("failure"))
		return
	}
	logger.LogInfo(c.Request.Context(), common.LogText("Alipay webhook signature verified trade_no=%s trade_status=%s total_amount=%s client_ip=%s", notification.OutTradeNo, notification.TradeStatus, notification.TotalAmount, c.ClientIP()))

	if notification.TradeStatus != alipay.TradeStatusSuccess && notification.TradeStatus != alipay.TradeStatusFinished {
		logger.LogInfo(c.Request.Context(), common.LogText("Alipay webhook ignored event trade_no=%s trade_status=%s client_ip=%s", notification.OutTradeNo, notification.TradeStatus, c.ClientIP()))
		_, _ = c.Writer.Write([]byte("success"))
		return
	}

	// 金额一致性校验：通知金额（元，两位小数）必须与订单应付金额一致，
	// 防止伪造的低价回调通过网关校验（理论上验签已保证来源，此处双保险）。
	if topUp := model.GetTopUpByTradeNo(notification.OutTradeNo); topUp != nil {
		expected := decimal.NewFromFloat(topUp.Money).StringFixed(2)
		if notification.TotalAmount != expected {
			logger.LogError(c.Request.Context(), common.LogText(
				"Alipay webhook amount mismatch trade_no=%s expected=%q actual=%q client_ip=%s",
				notification.OutTradeNo, expected, notification.TotalAmount, c.ClientIP()))
			_, _ = c.Writer.Write([]byte("failure"))
			return
		}
	}

	// 进程内锁只是优化；正确性由 RechargeAlipay 的数据库行锁 + 事务内状态
	// 校验保证（多实例部署下同样安全）。
	LockOrder(notification.OutTradeNo)
	defer UnlockOrder(notification.OutTradeNo)

	alreadyDone, err := model.RechargeAlipay(notification.OutTradeNo, c.ClientIP())
	if err != nil {
		switch {
		case errors.Is(err, model.ErrTopUpNotFound):
			logger.LogWarn(c.Request.Context(), common.LogText("Alipay callback order not found trade_no=%s client_ip=%s", notification.OutTradeNo, c.ClientIP()))
		case errors.Is(err, model.ErrPaymentMethodMismatch):
			logger.LogWarn(c.Request.Context(), common.LogText("Alipay order payment gateway mismatch trade_no=%s client_ip=%s", notification.OutTradeNo, c.ClientIP()))
		case errors.Is(err, model.ErrTopUpStatusInvalid):
			logger.LogWarn(c.Request.Context(), common.LogText("Alipay order status invalid trade_no=%s client_ip=%s", notification.OutTradeNo, c.ClientIP()))
		default:
			logger.LogError(c.Request.Context(), common.LogText("Alipay top-up processing failed trade_no=%s client_ip=%s error=%q", notification.OutTradeNo, c.ClientIP(), err.Error()))
		}
		_, _ = c.Writer.Write([]byte("failure"))
		return
	}
	if alreadyDone {
		logger.LogInfo(c.Request.Context(), common.LogText("Alipay duplicate callback ignored trade_no=%s client_ip=%s", notification.OutTradeNo, c.ClientIP()))
	} else {
		logger.LogInfo(c.Request.Context(), common.LogText("Alipay top-up succeeded trade_no=%s client_ip=%s", notification.OutTradeNo, c.ClientIP()))
	}
	_, _ = c.Writer.Write([]byte("success"))
}
