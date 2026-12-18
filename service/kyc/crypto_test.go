package kyc

import (
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func withPiiSecret(t *testing.T, secret string) {
	t.Helper()
	t.Setenv("KYC_AES_KEY", secret)
}

func TestEncryptPIIRoundtrip(t *testing.T) {
	withPiiSecret(t, "test-secret")

	for _, plain := range []string{"张三", "330106199001011234", "91310000MA1K35XYZ0"} {
		sealed, err := EncryptPII(plain)
		require.NoError(t, err)
		assert.NotEqual(t, plain, sealed)
		decrypted, err := DecryptPII(sealed)
		require.NoError(t, err)
		assert.Equal(t, plain, decrypted)
	}
}

func TestEncryptPIIRejectsEmptySecret(t *testing.T) {
	t.Setenv("KYC_AES_KEY", "")
	_, err := EncryptPII("330106199001011234")
	require.ErrorIs(t, err, ErrPIINotProvisioned)
	_, err = HashPII("330106199001011234")
	require.ErrorIs(t, err, ErrPIINotProvisioned)
}

func TestEncryptPIIEmptyValuePassesThrough(t *testing.T) {
	withPiiSecret(t, "test-secret")
	sealed, err := EncryptPII("")
	require.NoError(t, err)
	assert.Empty(t, sealed)
	decrypted, err := DecryptPII("")
	require.NoError(t, err)
	assert.Empty(t, decrypted)
}

func TestValidateChinaIDNumber(t *testing.T) {
	assert.True(t, ValidateChinaIDNumber("11010519491231002X"))
	assert.True(t, ValidateChinaIDNumber("11010519491231002x"))
	assert.False(t, ValidateChinaIDNumber("110105194912310021"))
	assert.False(t, ValidateChinaIDNumber("110105194913310021"))
	assert.False(t, ValidateChinaIDNumber("11010520491231002X"))
	assert.False(t, ValidateChinaIDNumber("12345"))
	assert.False(t, ValidateChinaIDNumber(""))
}

func TestValidateUnifiedSocialCreditCode(t *testing.T) {
	assert.True(t, ValidateUnifiedSocialCreditCode("91350100M000100Y4B"))
	assert.True(t, ValidateUnifiedSocialCreditCode("91350100m000100y4b"))
	assert.False(t, ValidateUnifiedSocialCreditCode("91350100M000100Y43"))
	assert.False(t, ValidateUnifiedSocialCreditCode("91350100M000100Y4IO"))
	assert.False(t, ValidateUnifiedSocialCreditCode("91350100"))
	assert.False(t, ValidateUnifiedSocialCreditCode(""))
}

func TestDecryptPIIFailsWithDifferentSecret(t *testing.T) {
	withPiiSecret(t, "secret-a")
	sealed, err := EncryptPII("330106199001011234")
	require.NoError(t, err)

	withPiiSecret(t, "secret-b")
	_, err = DecryptPII(sealed)
	require.ErrorIs(t, err, ErrPIIMalformed)
}

func TestHashPIIIsStableAndDifferentPerValue(t *testing.T) {
	withPiiSecret(t, "test-secret")

	hashOne, err := HashPII("330106199001011234")
	require.NoError(t, err)
	hashOneAgain, err := HashPII("330106199001011234")
	require.NoError(t, err)
	assert.Equal(t, hashOne, hashOneAgain)

	hashTwo, err := HashPII("330106199001015678")
	require.NoError(t, err)
	assert.NotEqual(t, hashOne, hashTwo)
}

func TestHashPIIDiffersAcrossSecrets(t *testing.T) {
	withPiiSecret(t, "secret-a")
	hashA, err := HashPII("330106199001011234")
	require.NoError(t, err)

	withPiiSecret(t, "secret-b")
	hashB, err := HashPII("330106199001011234")
	require.NoError(t, err)
	assert.NotEqual(t, hashA, hashB)
}

func TestMaskingHelpers(t *testing.T) {
	assert.Equal(t, "330***1234", MaskNumber("330106199001011234"))
	assert.Equal(t, "****", MaskNumber("1234"))
	assert.Equal(t, "张**", MaskName("张三"))
	assert.Equal(t, "李**", MaskName("李白"))
	assert.Equal(t, "*", MaskName("王"))
	assert.Equal(t, "91310000****XYZ0", MaskCreditCode("91310000MA1K35XYZ0"))
	assert.Equal(t, "****", MaskCreditCode("short"))
}

func TestReasonForSubCode(t *testing.T) {
	assert.Empty(t, ReasonForSubCode(""))
	assert.NotEmpty(t, ReasonForSubCode("CERT_NOT_MATCH"))
	assert.Contains(t, ReasonForSubCode("UNKNOWN_CODE_42"), "UNKNOWN_CODE_42")
}

func TestSetAndSnapshot(t *testing.T) {
	Set("KYCSceneId", "12345")
	cfg := Snapshot()
	assert.Equal(t, int64(12345), cfg.SceneId)

	Set("KYCMaxAttemptsPerDay", "7")
	cfg = Snapshot()
	assert.Equal(t, 7, cfg.MaxAttemptsPerDay)

	SetEnabled("KYCEnterpriseEnabled", true)
	cfg = Snapshot()
	assert.True(t, cfg.EnterpriseEnabled)
}

func TestConfigErrorImplementsError(t *testing.T) {
	var err error = &ConfigError{Reason: "missing"}
	assert.Equal(t, "missing", err.Error())
	assert.True(t, errors.Is(err, err))
}
