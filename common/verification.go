package common

import (
	crand "crypto/rand"
	"math/big"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

type verificationValue struct {
	code string
	time time.Time
}

const (
	EmailVerificationPurpose = "v"
	PasswordResetPurpose     = "r"
	// PhoneVerificationPurpose 短信验证码（注册、绑定/换绑手机号）
	PhoneVerificationPurpose = "p"
	// SmsLoginPurpose 手机号验证码快速登录
	SmsLoginPurpose = "l"
)

const verificationRedisPrefix = "verification:"

var verificationMutex sync.Mutex
var verificationMap map[string]verificationValue
var verificationMapMaxSize = 10
var VerificationValidMinutes = 10
var SmsVerificationValidMinutes = 5

// verificationValidMinutes returns the validity of a code for the given purpose.
// Short-lived SMS codes are charged per message, so they expire sooner.
func verificationValidMinutes(purpose string) int {
	switch purpose {
	case PhoneVerificationPurpose, SmsLoginPurpose:
		return SmsVerificationValidMinutes
	default:
		return VerificationValidMinutes
	}
}

func GenerateVerificationCode(length int) string {
	code := uuid.New().String()
	code = strings.Replace(code, "-", "", -1)
	if length == 0 {
		return code
	}
	return code[:length]
}

// GenerateNumericVerificationCode 生成指定长度的纯数字验证码，
// 用于短信模板中声明为“数字验证码”规范的变量（阿里云只允许纯数字）。
func GenerateNumericVerificationCode(length int) string {
	digits := make([]byte, length)
	for i := range digits {
		n, err := crand.Int(crand.Reader, big.NewInt(10))
		if err != nil {
			digits[i] = byte('0' + i%10)
			continue
		}
		digits[i] = byte('0' + n.Int64())
	}
	return string(digits)
}

func verificationRedisKey(key string, purpose string) string {
	return verificationRedisPrefix + purpose + ":" + key
}

func RegisterVerificationCodeWithKey(key string, code string, purpose string) {
	if RedisEnabled {
		ttl := time.Duration(verificationValidMinutes(purpose)) * time.Minute
		if err := RedisSet(verificationRedisKey(key, purpose), code, ttl); err != nil {
			SysError(LogText("failed to store verification code in Redis: %s", err.Error()))
		}
		return
	}
	verificationMutex.Lock()
	defer verificationMutex.Unlock()
	verificationMap[purpose+key] = verificationValue{
		code: code,
		time: time.Now(),
	}
	if len(verificationMap) > verificationMapMaxSize {
		removeExpiredPairs(purpose)
	}
}

func VerifyCodeWithKey(key string, code string, purpose string) bool {
	if RedisEnabled {
		value, err := RedisGet(verificationRedisKey(key, purpose))
		if err != nil {
			return false
		}
		return value == code
	}
	verificationMutex.Lock()
	defer verificationMutex.Unlock()
	value, okay := verificationMap[purpose+key]
	now := time.Now()
	if !okay || int(now.Sub(value.time).Seconds()) >= verificationValidMinutes(purpose)*60 {
		return false
	}
	return code == value.code
}

func DeleteKey(key string, purpose string) {
	if RedisEnabled {
		if err := RedisDel(verificationRedisKey(key, purpose)); err != nil {
			SysError(LogText("failed to delete verification code from Redis: %s", err.Error()))
		}
		return
	}
	verificationMutex.Lock()
	defer verificationMutex.Unlock()
	delete(verificationMap, purpose+key)
}

// no lock inside, so the caller must lock the verificationMap before calling!
func removeExpiredPairs(purpose string) {
	now := time.Now()
	validity := verificationValidMinutes(purpose) * 60
	for key := range verificationMap {
		if int(now.Sub(verificationMap[key].time).Seconds()) >= validity {
			delete(verificationMap, key)
		}
	}
}

func init() {
	verificationMutex.Lock()
	defer verificationMutex.Unlock()
	verificationMap = make(map[string]verificationValue)
}
