package kyc

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSetNormalizesProtocolOptions(t *testing.T) {
	t.Cleanup(func() {
		Set("KYCProductCode", "ID_PRO")
		Set("KYCCertifyUrlType", "")
	})

	assert.Equal(t, "ID_PRO", defaultConfig().ProductCode)
	assert.Empty(t, defaultConfig().CertifyUrlType)

	for _, tc := range []struct {
		name  string
		value string
		want  string
	}{
		{name: "stored invalid value falls back", value: "ALIYUN", want: "ID_PRO"},
		{name: "empty value falls back", value: "", want: "ID_PRO"},
		{name: "PV_FV is preserved", value: "PV_FV", want: "PV_FV"},
		{name: "LR_FR is preserved", value: "LR_FR", want: "LR_FR"},
		{name: "ID_PRO is preserved", value: "ID_PRO", want: "ID_PRO"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			Set("KYCProductCode", tc.value)
			assert.Equal(t, tc.want, Snapshot().ProductCode)
		})
	}

	for _, tc := range []struct {
		name  string
		value string
		want  string
	}{
		{name: "stored invalid value is omitted", value: "HTTPS", want: ""},
		{name: "empty value stays omitted", value: "", want: ""},
		{name: "WEB is preserved", value: "WEB", want: "WEB"},
		{name: "H5 is preserved", value: "H5", want: "H5"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			Set("KYCCertifyUrlType", tc.value)
			assert.Equal(t, tc.want, Snapshot().CertifyUrlType)
		})
	}
}

func TestSetNormalizesReturnUrl(t *testing.T) {
	t.Cleanup(func() {
		Set("KYCReturnUrl", "")
	})

	for _, tc := range []struct {
		name  string
		value string
		want  string
	}{
		{name: "https URL is preserved", value: "https://example.com/verify-identity", want: "https://example.com/verify-identity"},
		{name: "http URL is preserved", value: "http://example.com/verify-identity", want: "http://example.com/verify-identity"},
		{name: "surrounding spaces are trimmed", value: "  https://example.com/back  ", want: "https://example.com/back"},
		{name: "non-http scheme is rejected", value: "javascript:alert(1)", want: ""},
		{name: "missing host is rejected", value: "/verify-identity", want: ""},
		{name: "empty value stays empty", value: "", want: ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			Set("KYCReturnUrl", tc.value)
			assert.Equal(t, tc.want, Snapshot().ReturnUrl)
		})
	}
}
