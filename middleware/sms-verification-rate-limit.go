package middleware

import (
	"fmt"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

const (
	SmsVerificationRateLimitMark    = "SV"
	SmsVerificationMaxRequestsIP    = 2  // 30秒内每IP最多2次
	SmsVerificationDurationIP       = 30 // IP 维度时间窗口（秒）
	SmsVerificationMaxRequestsPhone = 1  // 同一手机号60秒内最多1次
	SmsVerificationDurationPhone    = 60 // 手机号维度时间窗口（秒）
)

// smsPathPhone 提取发码请求中的手机号（query 参数），供手机号维度限流使用。
func smsPathPhone(c *gin.Context) string {
	phone, _ := model.ValidatePhone(c.Query("phone"))
	return phone
}

func smsRateLimitAbort(c *gin.Context, waitSeconds int64) {
	common.ApiErrorStatus(c, http.StatusTooManyRequests, common.NewMessage("Please wait {{seconds}} seconds before requesting another SMS code.", map[string]any{"seconds": waitSeconds}))
	c.Abort()
}

func redisPhoneRateLimitKey(mark string, phone string) string {
	return fmt.Sprintf("%s:phone:%s:%s", redisRateLimitNamespace, mark, phone)
}

// redisSmsVerificationRateLimiter 同时执行 IP 维度与手机号维度的固定窗口限流。
func redisSmsVerificationRateLimiter(c *gin.Context, phone string) {
	allowed, _, ttlSeconds, err := redisFixedWindowTake(
		c.Request.Context(),
		redisIPRateLimitKey(SmsVerificationRateLimitMark, c.ClientIP()),
		SmsVerificationMaxRequestsIP,
		SmsVerificationDurationIP,
	)
	if err != nil {
		memorySmsVerificationRateLimiter(c, phone)
		return
	}
	if !allowed {
		waitSeconds := int64(SmsVerificationDurationIP)
		if ttlSeconds > 0 {
			waitSeconds = ttlSeconds
		}
		smsRateLimitAbort(c, waitSeconds)
		return
	}
	if phone != "" {
		allowed, _, ttlSeconds, err := redisFixedWindowTake(
			c.Request.Context(),
			redisPhoneRateLimitKey(SmsVerificationRateLimitMark, phone),
			SmsVerificationMaxRequestsPhone,
			SmsVerificationDurationPhone,
		)
		if err != nil {
			c.Next()
			return
		}
		if !allowed {
			waitSeconds := int64(SmsVerificationDurationPhone)
			if ttlSeconds > 0 {
				waitSeconds = ttlSeconds
			}
			smsRateLimitAbort(c, waitSeconds)
			return
		}
	}
	c.Next()
}

func memorySmsVerificationRateLimiter(c *gin.Context, phone string) {
	if !inMemoryRateLimiter.Request(SmsVerificationRateLimitMark+":"+c.ClientIP(), SmsVerificationMaxRequestsIP, SmsVerificationDurationIP) {
		smsRateLimitAbort(c, SmsVerificationDurationIP)
		return
	}
	if phone != "" && !inMemoryRateLimiter.Request(SmsVerificationRateLimitMark+":phone:"+phone, SmsVerificationMaxRequestsPhone, SmsVerificationDurationPhone) {
		smsRateLimitAbort(c, SmsVerificationDurationPhone)
		return
	}
	c.Next()
}

// SmsVerificationRateLimit 限制短信验证码发送频率：每 IP 30 秒 2 次，
// 同一手机号 60 秒 1 次（短信按条计费，必须严于邮箱限流）。
func SmsVerificationRateLimit() gin.HandlerFunc {
	inMemoryRateLimiter.Init(common.RateLimitKeyExpirationDuration)
	return func(c *gin.Context) {
		phone := smsPathPhone(c)
		if common.RedisEnabled {
			redisSmsVerificationRateLimiter(c, phone)
		} else {
			memorySmsVerificationRateLimiter(c, phone)
		}
	}
}
