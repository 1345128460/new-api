// Package kyc implements the identity-verification (KYC) domain: PII
// cryptography, the provider abstraction over Aliyun's financial-grade
// face verification (Alipay-face scheme: the certifyUrl opens directly in
// Alipay, so a PC shows it as a QR code), and the optional enterprise
// legal-representative business check.
package kyc

import (
	"os"
	"strconv"
	"strings"
	"sync"
)

// Config carries every runtime-configurable KYC option. It is a plain value
// snapshot; the guarded copy lives in settings.
type Config struct {
	Provider          string // reserved for future providers; only "aliyun" exists
	SceneId           int64
	PersonalEnabled   bool
	EnterpriseEnabled bool

	BizCheckEnabled    bool
	BizCheckSceneCode  string
	BizCheckVerifyType string
	MaxAttemptsPerDay  int
}

func defaultConfig() Config {
	return Config{
		Provider:          "aliyun",
		PersonalEnabled:   true,
		EnterpriseEnabled: false,
		BizCheckEnabled:   true,
		// Four-element check (company name + credit code + legal person
		// name + legal person ID number); switch to ENT_3META for entity
		// types the four-element check does not cover.
		BizCheckVerifyType: "ENT_4META",
		MaxAttemptsPerDay:  5,
	}
}

var (
	settingsMu sync.RWMutex
	settings   = defaultConfig()
	// secrets holds the credential values configured through the options
	// system. They are kept apart from the Config snapshot so snapshots never
	// carry secrets.
	secrets struct {
		accessKeyId     string
		accessKeySecret string
		aesKey          string
	}
)

// Set updates the string/numeric options pushed from model/option.go.
func Set(key, value string) {
	settingsMu.Lock()
	defer settingsMu.Unlock()
	switch key {
	case "KYCProvider":
		settings.Provider = value
	case "KYCSceneId":
		sceneId, _ := strconv.ParseInt(strings.TrimSpace(value), 10, 64)
		settings.SceneId = sceneId
	case "KYCBizCheckSceneCode":
		settings.BizCheckSceneCode = strings.TrimSpace(value)
	case "KYCBizCheckVerifyType":
		value = strings.TrimSpace(value)
		switch value {
		case "ENT_2META", "ENT_3META", "ENT_4META":
			settings.BizCheckVerifyType = value
		default:
			settings.BizCheckVerifyType = defaultConfig().BizCheckVerifyType
		}
	case "KYCMaxAttemptsPerDay":
		attempts, _ := strconv.Atoi(value)
		if attempts > 0 {
			settings.MaxAttemptsPerDay = attempts
		}
	case "KYCAccessKeyId":
		secrets.accessKeyId = strings.TrimSpace(value)
	case "KYCAccessKeySecret":
		secrets.accessKeySecret = strings.TrimSpace(value)
	case "KYCAesKey":
		secrets.aesKey = strings.TrimSpace(value)
	}
}

// SetEnabled updates one of the KYC boolean options.
func SetEnabled(key string, value bool) {
	settingsMu.Lock()
	defer settingsMu.Unlock()
	switch key {
	case "KYCPersonalEnabled":
		settings.PersonalEnabled = value
	case "KYCEnterpriseEnabled":
		settings.EnterpriseEnabled = value
	case "KYCBizCheckEnabled":
		settings.BizCheckEnabled = value
	}
}

// Snapshot returns a copy of the current settings for the API layer.
func Snapshot() Config {
	settingsMu.RLock()
	defer settingsMu.RUnlock()
	return settings
}

// ErrNotConfigured marks a missing provider credential or scene so the API
// layer can answer with an explicit operator-facing message instead of
// silently failing.
type ConfigError struct{ Reason string }

func (e *ConfigError) Error() string { return e.Reason }

// aliyunCredentials resolves the Aliyun AK pair: the dashboard-configured
// values take precedence, the environment variables are a deployment-time
// fallback.
func aliyunCredentials() (accessKeyId, accessKeySecret string, err error) {
	settingsMu.RLock()
	accessKeyId = secrets.accessKeyId
	accessKeySecret = secrets.accessKeySecret
	settingsMu.RUnlock()
	if accessKeyId == "" {
		accessKeyId = strings.TrimSpace(os.Getenv("ALIYUN_ACCESS_KEY_ID"))
	}
	if accessKeySecret == "" {
		accessKeySecret = strings.TrimSpace(os.Getenv("ALIYUN_ACCESS_KEY_SECRET"))
	}
	if accessKeyId == "" || accessKeySecret == "" {
		return "", "", &ConfigError{
			Reason: "Aliyun credentials are not configured: set them on the identity verification settings page",
		}
	}
	return accessKeyId, accessKeySecret, nil
}

// piiSecret returns the AES key material; an empty secret means PII
// encryption has not been provisioned and the API layer must refuse to start
// a verification.
func piiSecret() string {
	settingsMu.RLock()
	aesKey := secrets.aesKey
	settingsMu.RUnlock()
	if aesKey == "" {
		aesKey = strings.TrimSpace(os.Getenv("KYC_AES_KEY"))
	}
	return aesKey
}

// AliyunCredentialsConfigured reports whether the Aliyun AK pair is
// provisioned; the settings page uses it for a read-only status hint.
func AliyunCredentialsConfigured() bool {
	_, _, err := aliyunCredentials()
	return err == nil
}

// PiiKeyConfigured reports whether the PII encryption key is provisioned.
func PiiKeyConfigured() bool {
	return piiSecret() != ""
}
