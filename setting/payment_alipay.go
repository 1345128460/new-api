package setting

// Alipay direct (alipay.trade.page.pay) gateway configuration.
// Presence-of-credentials = enabled, matching Stripe / Creem / Waffo Pancake.
var (
	AlipayAppId      string
	AlipayPrivateKey string // merchant application private key (RSA2, PKCS1/PKCS8)
	AlipayPublicKey  string // Alipay platform public key, verifies async notifications
)
