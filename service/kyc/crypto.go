package kyc

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
)

var (
	// ErrPIINotProvisioned is returned when KYC_AES_KEY is missing: PII must
	// never be stored in plaintext, so starting a verification without the
	// key is refused.
	ErrPIINotProvisioned = errors.New("KYC_AES_KEY is not configured: identity data cannot be stored securely")
	ErrPIIMalformed      = errors.New("stored identity data cannot be decrypted: the KYC_AES_KEY changed")
)

// piiKeys derives the AES-GCM and HMAC keys from the configured secret. Two
// independent derivations keep the encryption and lookup domains separated.
func piiKeys() (cipherKey, hmacKey []byte, err error) {
	secret := piiSecret()
	if secret == "" {
		return nil, nil, ErrPIINotProvisioned
	}
	root := sha256.Sum256([]byte(secret))
	cipherKey = root[:]
	hashRoot := sha256.Sum256(append([]byte(secret), []byte("|hash")...))
	hmacKey = hashRoot[:]
	return cipherKey, hmacKey, nil
}

// EncryptPII seals plain with AES-256-GCM and returns base64(nonce+ciphertext).
func EncryptPII(plain string) (string, error) {
	if plain == "" {
		return "", nil
	}
	key, _, err := piiKeys()
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	sealed := gcm.Seal(nonce, nonce, []byte(plain), nil)
	return base64.StdEncoding.EncodeToString(sealed), nil
}

// DecryptPII opens a value produced by EncryptPII.
func DecryptPII(sealed string) (string, error) {
	if sealed == "" {
		return "", nil
	}
	key, _, err := piiKeys()
	if err != nil {
		return "", err
	}
	raw, err := base64.StdEncoding.DecodeString(sealed)
	if err != nil {
		return "", ErrPIIMalformed
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(raw) < gcm.NonceSize() {
		return "", ErrPIIMalformed
	}
	plain, err := gcm.Open(nil, raw[:gcm.NonceSize()], raw[gcm.NonceSize():], nil)
	if err != nil {
		return "", ErrPIIMalformed
	}
	return string(plain), nil
}

// HashPII returns the HMAC-SHA256 lookup hash for uniqueness checks.
func HashPII(plain string) (string, error) {
	if plain == "" {
		return "", nil
	}
	_, hmacKey, err := piiKeys()
	if err != nil {
		return "", err
	}
	mac := hmac.New(sha256.New, hmacKey)
	mac.Write([]byte(plain))
	return hex.EncodeToString(mac.Sum(nil)), nil
}

// MaskNumber keeps the first 3 and last 4 characters, e.g. 330***********1234.
func MaskNumber(value string) string {
	runes := []rune(value)
	if len(runes) <= 7 {
		return "****"
	}
	return fmt.Sprintf("%s%s%s", string(runes[:3]), "***", string(runes[len(runes)-4:]))
}

// MaskName keeps the first character, e.g. 张**.
func MaskName(value string) string {
	runes := []rune(value)
	if len(runes) <= 1 {
		return "*"
	}
	return string(runes[0]) + "**"
}

// MaskCreditCode keeps the first 8 and last 4 characters of a unified social
// credit code.
func MaskCreditCode(value string) string {
	runes := []rune(value)
	if len(runes) <= 12 {
		return "****"
	}
	return fmt.Sprintf("%s****%s", string(runes[:8]), string(runes[len(runes)-4:]))
}
