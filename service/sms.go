package service

import (
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
)

var (
	ErrSmsNotConfigured  = errors.New("SMS service is not configured")
	ErrSmsDeliveryFailed = errors.New("Failed to send SMS, please try again later")
)

// smsAliyunEndpoint 阿里云短信服务（Dysmsapi）RPC API 入口
const smsAliyunEndpoint = "https://dysmsapi.aliyuncs.com/"

// SendSmsVerificationCode 通过阿里云 Dysmsapi 发送验证码短信。
// 使用官方 RPC 签名协议（HMAC-SHA1），避免引入额外的 SDK 依赖。
func SendSmsVerificationCode(phone string, code string) error {
	if common.SmsAccessKeyId == "" || common.SmsAccessKeySecret == "" ||
		common.SmsSignName == "" || common.SmsTemplateCode == "" {
		return ErrSmsNotConfigured
	}

	params := map[string]string{
		"AccessKeyId":      common.SmsAccessKeyId,
		"Action":           "SendSms",
		"Format":           "JSON",
		"PhoneNumbers":     phone,
		"RegionId":         "cn-hangzhou",
		"SignName":         common.SmsSignName,
		"SignatureMethod":  "HMAC-SHA1",
		"SignatureNonce":   common.GetRandomString(16),
		"SignatureVersion": "1.0",
		"TemplateCode":     common.SmsTemplateCode,
		"Timestamp":        time.Now().UTC().Format("2006-01-02T15:04:05Z"),
		"Version":          "2017-05-25",
	}
	// 模板变量需与模板内容完全匹配：code 为验证码，time 为有效期分钟数
	templateParam, err := common.Marshal(map[string]string{
		"code": code,
		"time": fmt.Sprintf("%d", common.SmsVerificationValidMinutes),
	})
	if err != nil {
		common.SysError(common.LogText("failed to marshal SMS template param: %s", err.Error()))
		return ErrSmsDeliveryFailed
	}
	params["TemplateParam"] = string(templateParam)
	signature, err := signAliyunRpcParams(params, common.SmsAccessKeySecret)
	if err != nil {
		return err
	}
	params["Signature"] = signature

	form := url.Values{}
	for key, value := range params {
		form.Set(key, value)
	}
	resp, err := http.PostForm(smsAliyunEndpoint, form)
	if err != nil {
		common.SysError(common.LogText("failed to call Aliyun SMS API: %s", err.Error()))
		return ErrSmsDeliveryFailed
	}
	defer resp.Body.Close()

	var result struct {
		Code    string `json:"Code"`
		Message string `json:"Message"`
	}
	if err := common.DecodeJson(resp.Body, &result); err != nil {
		common.SysError(common.LogText("failed to decode Aliyun SMS response: %s", err.Error()))
		return ErrSmsDeliveryFailed
	}
	if result.Code != "OK" {
		common.SysError(common.LogText("Aliyun SMS delivery to %s failed: %s %s", common.MaskPhone(phone), result.Code, result.Message))
		return ErrSmsDeliveryFailed
	}
	return nil
}

// signAliyunRpcParams implements the Aliyun RPC signature protocol:
// a sorted, percent-encoded query string signed with HMAC-SHA1 over
// "POST&%2F&<encoded query>", with the secret suffixed by "&".
func signAliyunRpcParams(params map[string]string, accessKeySecret string) (string, error) {
	keys := make([]string, 0, len(params))
	for key := range params {
		keys = append(keys, key)
	}
	sort.Strings(keys)

	query := url.Values{}
	for _, key := range keys {
		query.Set(key, params[key])
	}
	canonical := "POST&" + percentEncode("/") + "&" + percentEncode(query.Encode())

	mac := hmac.New(sha1.New, []byte(accessKeySecret+"&"))
	mac.Write([]byte(canonical))
	return base64.StdEncoding.EncodeToString(mac.Sum(nil)), nil
}

// percentEncode applies the Aliyun-specific percent encoding: RFC3986 plus
// the additional escapes for "*", "~" encoded as "%7E".
func percentEncode(value string) string {
	encoded := url.QueryEscape(value)
	encoded = strings.ReplaceAll(encoded, "+", "%20")
	encoded = strings.ReplaceAll(encoded, "*", "%2A")
	encoded = strings.ReplaceAll(encoded, "%7E", "~")
	return encoded
}
