package setting

// WeChat Pay APIv3 Native (scan-code) gateway configuration.
// Presence-of-credentials = enabled, matching Stripe / Creem / Waffo Pancake.
var (
	WeChatPayAppId      string
	WeChatPayMerchantId string
	WeChatPaySerialNo   string // merchant certificate serial number
	WeChatPayPrivateKey string // merchant API certificate private key
	WeChatPayApiV3Key   string // APIv3 key, decrypts platform certificates and notify payloads
)
