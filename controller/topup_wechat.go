package controller

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
	"github.com/thanhpk/randstr"
	"github.com/wechatpay-apiv3/wechatpay-go/core"
	"github.com/wechatpay-apiv3/wechatpay-go/core/auth/verifiers"
	"github.com/wechatpay-apiv3/wechatpay-go/core/downloader"
	"github.com/wechatpay-apiv3/wechatpay-go/core/notify"
	"github.com/wechatpay-apiv3/wechatpay-go/core/option"
	"github.com/wechatpay-apiv3/wechatpay-go/services/payments"
	"github.com/wechatpay-apiv3/wechatpay-go/services/payments/native"
	"github.com/wechatpay-apiv3/wechatpay-go/utils"
)

type WechatPayRequest struct {
	Amount int64 `json:"amount"`
}

// getWechatPayClient 创建带自动证书管理的 APIv3 客户端。首次创建时注册
// 平台证书下载器（需访问微信支付服务器），证书由 SDK 定时刷新；同商户号
// 重复创建复用已注册的下载器。
func getWechatPayClient(ctx context.Context) (*core.Client, error) {
	privateKey, err := utils.LoadPrivateKey(setting.WeChatPayPrivateKey)
	if err != nil {
		return nil, fmt.Errorf("invalid merchant private key: %w", err)
	}
	return core.NewClient(ctx,
		option.WithWechatPayAutoAuthCipher(
			setting.WeChatPayMerchantId,
			setting.WeChatPaySerialNo,
			privateKey,
			setting.WeChatPayApiV3Key,
		),
	)
}

// ensureWechatPayDownloader 确保平台证书下载器已注册（首次注册需访问
// 微信支付服务器下载证书，之后由 SDK 定时刷新）。回调验签依赖它。
func ensureWechatPayDownloader(ctx context.Context) error {
	if downloader.MgrInstance().HasDownloader(ctx, setting.WeChatPayMerchantId) {
		return nil
	}
	privateKey, err := utils.LoadPrivateKey(setting.WeChatPayPrivateKey)
	if err != nil {
		return fmt.Errorf("invalid merchant private key: %w", err)
	}
	return downloader.MgrInstance().RegisterDownloaderWithPrivateKey(
		ctx, privateKey, setting.WeChatPaySerialNo, setting.WeChatPayMerchantId, setting.WeChatPayApiV3Key,
	)
}

// wechatPayStr 空安全读取 SDK 模型的字符串指针字段。
func wechatPayStr(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// wechatPayTotalFen 把应付金额（元）换算为微信支付的分（整数）。
func wechatPayTotalFen(payMoney float64) int64 {
	return decimal.NewFromFloat(payMoney).Mul(decimal.NewFromInt(100)).Round(0).IntPart()
}

func RequestWechatPay(c *gin.Context) {
	if !isWechatTopUpEnabled() {
		paymentError(c, common.NewMessage("WeChat Pay configuration is incomplete"))
		return
	}

	var req WechatPayRequest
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
	totalFen := wechatPayTotalFen(payMoney)
	if totalFen <= 0 {
		paymentError(c, common.NewMessage("Payment amount is too low"))
		return
	}

	callBackAddress := service.GetCallbackAddress()
	notifyUrl := callBackAddress + "/api/wechat/notify"
	tradeNo := fmt.Sprintf("WXPAY-%d-%d-%s", id, time.Now().UnixMilli(), randstr.String(6))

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
		PaymentMethod:   model.PaymentMethodWechat,
		PaymentProvider: model.PaymentProviderWechat,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}
	if err := topUp.Insert(); err != nil {
		logger.LogError(c.Request.Context(), common.LogText("WeChat Pay failed to create top-up order user_id=%d trade_no=%s amount=%d error=%q", id, tradeNo, req.Amount, err.Error()))
		paymentError(c, common.NewMessage("Failed to create order"))
		return
	}

	client, err := getWechatPayClient(c.Request.Context())
	if err != nil {
		topUp.Status = common.TopUpStatusFailed
		_ = topUp.Update()
		logger.LogError(c.Request.Context(), common.LogText("WeChat Pay failed to create client user_id=%d trade_no=%s error=%q", id, tradeNo, err.Error()))
		paymentError(c, common.NewMessage("Failed to start payment"))
		return
	}

	svc := native.NativeApiService{Client: client}
	prepayResp, _, err := svc.Prepay(c.Request.Context(), native.PrepayRequest{
		Appid:       core.String(setting.WeChatPayAppId),
		Mchid:       core.String(setting.WeChatPayMerchantId),
		Description: core.String(fmt.Sprintf("TUC%d", req.Amount)),
		OutTradeNo:  core.String(tradeNo),
		NotifyUrl:   core.String(notifyUrl),
		Amount:      &native.Amount{Total: core.Int64(totalFen)},
	})
	if err != nil || prepayResp == nil || prepayResp.CodeUrl == nil {
		topUp.Status = common.TopUpStatusFailed
		_ = topUp.Update()
		logger.LogError(c.Request.Context(), common.LogText("WeChat Pay failed to prepay user_id=%d trade_no=%s amount=%d error=%q", id, tradeNo, req.Amount, err.Error()))
		paymentError(c, common.NewMessage("Failed to start payment"))
		return
	}
	logger.LogInfo(c.Request.Context(), common.LogText("WeChat Pay top-up order created user_id=%d trade_no=%s amount=%d money=%.2f", id, tradeNo, req.Amount, payMoney))
	c.JSON(http.StatusOK, gin.H{
		"message": "success",
		"data": gin.H{
			"code_url": *prepayResp.CodeUrl,
			"order_id": tradeNo,
		},
	})
}

// WechatPayNotify 处理微信支付 APIv3 异步通知：验签（平台证书）+ AES-GCM
// 解密回执报文，成功后按订单号幂等入账。应答遵循微信支付 V3 应答规范，
// 非 2xx 应答会触发微信重试。
func WechatPayNotify(c *gin.Context) {
	if !isWechatWebhookEnabled() {
		logger.LogWarn(c.Request.Context(), common.LogText("WeChat Pay webhook rejected reason=webhook_disabled path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		c.JSON(http.StatusForbidden, gin.H{"code": "FAILED", "message": "webhook disabled"})
		return
	}

	// 回调验签依赖平台证书下载器；只注册下载器即可，无需完整 API 客户端。
	if err := ensureWechatPayDownloader(c.Request.Context()); err != nil {
		logger.LogError(c.Request.Context(), common.LogText("WeChat Pay webhook failed to prepare platform certificates path=%q client_ip=%s error=%q", c.Request.RequestURI, c.ClientIP(), err.Error()))
		c.JSON(http.StatusInternalServerError, gin.H{"code": "FAILED", "message": "certificates unavailable"})
		return
	}

	handler := notify.NewNotifyHandler(
		setting.WeChatPayApiV3Key,
		verifiers.NewSHA256WithRSAVerifier(downloader.MgrInstance().GetCertificateVisitor(setting.WeChatPayMerchantId)),
	)
	var transaction payments.Transaction
	if _, err := handler.ParseNotifyRequest(c.Request.Context(), c.Request, &transaction); err != nil {
		logger.LogWarn(c.Request.Context(), common.LogText("WeChat Pay webhook signature verification failed path=%q client_ip=%s error=%q", c.Request.RequestURI, c.ClientIP(), err.Error()))
		c.JSON(http.StatusUnauthorized, gin.H{"code": "FAILED", "message": "invalid signature"})
		return
	}
	tradeNo := wechatPayStr(transaction.OutTradeNo)
	tradeState := wechatPayStr(transaction.TradeState)
	logger.LogInfo(c.Request.Context(), common.LogText("WeChat Pay webhook notification parsed trade_no=%s trade_state=%s transaction_id=%s client_ip=%s", tradeNo, tradeState, wechatPayStr(transaction.TransactionId), c.ClientIP()))

	if tradeNo == "" || (transaction.Mchid != nil && wechatPayStr(transaction.Mchid) != setting.WeChatPayMerchantId) {
		logger.LogError(c.Request.Context(), common.LogText("WeChat Pay webhook order mismatch trade_no=%s merchant_id=%q client_ip=%s", tradeNo, wechatPayStr(transaction.Mchid), c.ClientIP()))
		c.JSON(http.StatusOK, gin.H{"code": "SUCCESS", "message": "OK"})
		return
	}

	if tradeState != "SUCCESS" {
		logger.LogInfo(c.Request.Context(), common.LogText("WeChat Pay webhook ignored event trade_no=%s trade_state=%s client_ip=%s", tradeNo, tradeState, c.ClientIP()))
		c.JSON(http.StatusOK, gin.H{"code": "SUCCESS", "message": "OK"})
		return
	}

	// 金额一致性校验：通知金额（分）必须与订单应付金额一致。
	if topUp := model.GetTopUpByTradeNo(tradeNo); topUp != nil && transaction.Amount != nil && transaction.Amount.Total != nil {
		expectedFen := wechatPayTotalFen(topUp.Money)
		if *transaction.Amount.Total != expectedFen {
			logger.LogError(c.Request.Context(), common.LogText(
				"WeChat Pay webhook amount mismatch trade_no=%s expected=%d actual=%d client_ip=%s",
				tradeNo, expectedFen, *transaction.Amount.Total, c.ClientIP()))
			c.JSON(http.StatusOK, gin.H{"code": "SUCCESS", "message": "OK"})
			return
		}
	}

	// 进程内锁只是优化；正确性由 RechargeWechat 的数据库行锁 + 事务内状态
	// 校验保证（多实例部署下同样安全）。
	LockOrder(tradeNo)
	defer UnlockOrder(tradeNo)

	alreadyDone, err := model.RechargeWechat(tradeNo, c.ClientIP())
	if err != nil {
		switch {
		case errors.Is(err, model.ErrTopUpNotFound):
			// 未知订单无法在重试后变有效，直接应答成功阻止无效重试。
			logger.LogWarn(c.Request.Context(), common.LogText("WeChat Pay callback order not found trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
			c.JSON(http.StatusOK, gin.H{"code": "SUCCESS", "message": "OK"})
		case errors.Is(err, model.ErrPaymentMethodMismatch):
			logger.LogWarn(c.Request.Context(), common.LogText("WeChat Pay order payment gateway mismatch trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
			c.JSON(http.StatusOK, gin.H{"code": "SUCCESS", "message": "OK"})
		case errors.Is(err, model.ErrTopUpStatusInvalid):
			logger.LogWarn(c.Request.Context(), common.LogText("WeChat Pay order status invalid trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
			c.JSON(http.StatusOK, gin.H{"code": "SUCCESS", "message": "OK"})
		default:
			logger.LogError(c.Request.Context(), common.LogText("WeChat Pay top-up processing failed trade_no=%s client_ip=%s error=%q", tradeNo, c.ClientIP(), err.Error()))
			c.JSON(http.StatusInternalServerError, gin.H{"code": "FAILED", "message": "retry"})
		}
		return
	}
	if alreadyDone {
		logger.LogInfo(c.Request.Context(), common.LogText("WeChat Pay duplicate callback ignored trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
	} else {
		logger.LogInfo(c.Request.Context(), common.LogText("WeChat Pay top-up succeeded trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
	}
	c.JSON(http.StatusOK, gin.H{"code": "SUCCESS", "message": "OK"})
}
