package kyc

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	cloudauth "github.com/alibabacloud-go/cloudauth-20190307/v4/client"
	openapiutil "github.com/alibabacloud-go/darabonba-openapi/v2/utils"
	dara "github.com/alibabacloud-go/tea/dara"

	"github.com/QuantumNous/new-api/common"
)

// Provider abstracts the face-verification backend. The Aliyun Cloudauth
// implementation below is the only one; the interface keeps a future
// WeChat-scan provider drop-in.
type Provider interface {
	// Initiate creates a verification session and returns the scannable URL.
	Initiate(ctx context.Context, req *InitRequest) (*InitResult, error)
	// Query reads the settled result of one session.
	Query(ctx context.Context, certifyId string) (*QueryResult, error)
}

// InitRequest carries the identity of the person who will scan: the user
// themselves for personal verification, the legal representative for
// enterprise verification.
type InitRequest struct {
	Type     string // VerificationTypePersonal / VerificationTypeEnterprise
	UserId   int
	RealName string
	IdNumber string
	// MetaInfo carries the browser environment params collected by the
	// verification page via window.getMetaInfo(). The PC/H5 web scheme does
	// not return a CertifyUrl without it.
	MetaInfo string
}

type InitResult struct {
	CertifyId  string
	CertifyUrl string
	ExpiresAt  time.Time
}

type QueryResult struct {
	Passed  bool
	SubCode string
}

// BizChecker validates that the legal representative actually belongs to the
// company (enterprise three-element business check).
type BizChecker interface {
	Check(ctx context.Context, req *BizCheckRequest) error
}

type BizCheckRequest struct {
	CompanyName         string
	CreditCode          string
	LegalPersonName     string
	LegalPersonIdNumber string
}

var (
	providerOnce sync.Once
	providerInst Provider
	providerErr  error
	bizOnce      sync.Once
	bizInst      BizChecker
)

// GetProvider returns the configured provider, or a ConfigError when the
// operator has not provisioned credentials.
func GetProvider() (Provider, error) {
	providerOnce.Do(func() {
		providerInst, providerErr = newAliyunProvider()
	})
	return providerInst, providerErr
}

// GetBizChecker returns the enterprise business checker, or nil when the
// check is disabled or unconfigured.
func GetBizChecker() (BizChecker, error) {
	bizOnce.Do(func() {
		cfg := Snapshot()
		if !cfg.BizCheckEnabled {
			return
		}
		if cfg.BizCheckEndpoint == "" || cfg.BizCheckAppCode == "" {
			return
		}
		bizInst = &marketBizChecker{cfg: cfg}
	})
	return bizInst, nil
}

// BizCheckEnabled reports whether the business check will actually run.
func BizCheckEnabled() bool {
	cfg := Snapshot()
	return cfg.BizCheckEnabled && cfg.BizCheckEndpoint != "" && cfg.BizCheckAppCode != ""
}

// ---------------------------------------------------------------------------

type aliyunProvider struct{}

func newAliyunProvider() (Provider, error) {
	if _, _, err := aliyunCredentials(); err != nil {
		return nil, err
	}
	cfg := Snapshot()
	if cfg.SceneId <= 0 {
		return nil, &ConfigError{Reason: "KYC scene is not configured: set KYCSceneId in the console options"}
	}
	return &aliyunProvider{}, nil
}

func (p *aliyunProvider) client() (*cloudauth.Client, error) {
	accessKeyId, accessKeySecret, err := aliyunCredentials()
	if err != nil {
		return nil, err
	}
	config := &openapiutil.Config{
		AccessKeyId:     dara.String(accessKeyId),
		AccessKeySecret: dara.String(accessKeySecret),
		Endpoint:        dara.String("cloudauth.aliyuncs.com"),
	}
	return cloudauth.NewClient(config)
}

func (p *aliyunProvider) Initiate(ctx context.Context, req *InitRequest) (*InitResult, error) {
	cfg := Snapshot()
	client, err := p.client()
	if err != nil {
		return nil, err
	}
	outerOrderNo := fmt.Sprintf("NAPI%s%d%d", req.Type, time.Now().UnixMilli(), req.UserId)
	// The PC/H5 web scheme requires the browser-collected MetaInfo: without
	// it Aliyun returns Code=200 but no CertifyUrl.
	if req.MetaInfo == "" {
		return nil, fmt.Errorf("MetaInfo is required: the verification page must pass the browser environment params")
	}
	request := &cloudauth.InitFaceVerifyRequest{
		SceneId:      dara.Int64(cfg.SceneId),
		OuterOrderNo: dara.String(outerOrderNo),
		ProductCode:  dara.String(cfg.ProductCode),
		CertType:     dara.String("IDENTITY_CARD"),
		CertName:     dara.String(req.RealName),
		CertNo:       dara.String(req.IdNumber),
		MetaInfo:     dara.String(req.MetaInfo),
	}
	// CertifyUrlType is optional: PC pages pass WEB and mobile pages pass H5;
	// when omitted, Aliyun detects the device type from MetaInfo.
	if cfg.CertifyUrlType != "" {
		request.CertifyUrlType = dara.String(cfg.CertifyUrlType)
	}
	// ReturnUrl sends the user back to the configured page after face scan.
	if cfg.ReturnUrl != "" {
		request.ReturnUrl = dara.String(cfg.ReturnUrl)
	}
	response, err := client.InitFaceVerifyWithOptions(request, runtimeOptions(ctx))
	if err != nil {
		return nil, err
	}
	if response == nil || response.Body == nil {
		return nil, fmt.Errorf("InitFaceVerify failed: empty response body")
	}
	body := response.Body
	if body.Code == nil || *body.Code != "200" {
		message := "unknown provider error"
		if body.Message != nil {
			message = *body.Message
		}
		return nil, fmt.Errorf("InitFaceVerify failed (Code=%s, RequestId=%s): %s",
			deref(body.Code), deref(body.RequestId), message)
	}
	result := body.ResultObject
	if result == nil || result.CertifyId == nil || result.CertifyUrl == nil {
		return nil, fmt.Errorf("InitFaceVerify returned no CertifyUrl (RequestId=%s, has CertifyId=%t)",
			deref(body.RequestId), result != nil && result.CertifyId != nil)
	}
	return &InitResult{
		CertifyId:  *result.CertifyId,
		CertifyUrl: *result.CertifyUrl,
		ExpiresAt:  time.Now().Add(30 * time.Minute),
	}, nil
}

func (p *aliyunProvider) Query(ctx context.Context, certifyId string) (*QueryResult, error) {
	cfg := Snapshot()
	client, err := p.client()
	if err != nil {
		return nil, err
	}
	request := &cloudauth.DescribeFaceVerifyRequest{
		SceneId:   dara.Int64(cfg.SceneId),
		CertifyId: dara.String(certifyId),
	}
	response, err := client.DescribeFaceVerifyWithOptions(request, runtimeOptions(ctx))
	if err != nil {
		return nil, err
	}
	body := response.Body
	if body == nil || body.Code == nil || *body.Code != "200" {
		message := "unknown provider error"
		if body != nil && body.Message != nil {
			message = *body.Message
		}
		return nil, fmt.Errorf("DescribeFaceVerify failed: %s", message)
	}
	result := body.ResultObject
	if result == nil || result.Passed == nil {
		// The session exists but the user has not finished the face scan yet.
		return &QueryResult{Passed: false, SubCode: ""}, nil
	}
	return &QueryResult{
		Passed:  *result.Passed == "T",
		SubCode: deref(result.SubCode),
	}, nil
}

func runtimeOptions(ctx context.Context) *dara.RuntimeOptions {
	options := &dara.RuntimeOptions{}
	if deadline, ok := ctx.Deadline(); ok {
		ms := int(time.Until(deadline).Milliseconds())
		options.ReadTimeout = dara.Int(ms)
		options.ConnectTimeout = dara.Int(ms)
	}
	return options
}

func deref(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

// subCodeReasons maps provider SubCodes to user-readable English source keys.
// Unknown codes fall back to a generic message carrying the raw code.
var subCodeReasons = map[string]string{
	"CERT_NOT_MATCH":     "Identity information does not match, please check your name and ID number",
	"CERT_INFO_INVALID":  "Identity information is invalid, please check your name and ID number",
	"FACE_NOT_MATCH":     "Face verification failed, the scanned face does not match the ID record",
	"FACE_INVALID":       "Face capture failed, please retry in a well-lit environment",
	"LIVENESS_FAILED":    "Liveness detection failed, please retry following the on-screen instructions",
	"ID_PHOTO_NOT_FOUND": "No ID photo found in the authority database for this identity",
	"ORDER_SUCCESS":      "",
}

// ReasonForSubCode translates a provider sub-code; empty means success.
func ReasonForSubCode(subCode string) string {
	if subCode == "" {
		return ""
	}
	if reason, ok := subCodeReasons[subCode]; ok {
		return reason
	}
	return fmt.Sprintf("Verification failed (code: %s)", subCode)
}

// ---------------------------------------------------------------------------

// marketBizChecker calls an Aliyun Marketplace (AppCode) style three-element
// enterprise verification API: GET endpoint with query parameters and an
// `Authorization: APPCODE ...` header. The endpoint must be purchased from
// the marketplace and its parameter names follow the marketplace convention
// (companyName / creditCode / legalPersonName).
type marketBizChecker struct {
	cfg Config
}

func (m *marketBizChecker) Check(ctx context.Context, req *BizCheckRequest) error {
	endpoint, err := url.Parse(m.cfg.BizCheckEndpoint)
	if err != nil {
		return fmt.Errorf("invalid KYCBizCheckEndpoint: %w", err)
	}
	query := endpoint.Query()
	query.Set("companyName", req.CompanyName)
	query.Set("creditCode", req.CreditCode)
	query.Set("legalPersonName", req.LegalPersonName)
	endpoint.RawQuery = query.Encode()

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint.String(), nil)
	if err != nil {
		return err
	}
	httpReq.Header.Set("Authorization", "APPCODE "+m.cfg.BizCheckAppCode)
	httpClient := &http.Client{Timeout: 15 * time.Second}
	resp, err := httpClient.Do(httpReq)
	if err != nil {
		return fmt.Errorf("business check request failed: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	if err != nil {
		return err
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("business check service returned HTTP %d", resp.StatusCode)
	}
	if !marketBizCheckPassed(string(body)) {
		return fmt.Errorf("legal representative does not match the registered legal representative of this company")
	}
	return nil
}

// marketBizCheckPassed interprets the marketplace response: success is either
// {"success":true,...} or {"code":"200",...}.
func marketBizCheckPassed(body string) bool {
	trimmed := strings.TrimSpace(body)
	if strings.Contains(trimmed, "\"success\":true") || strings.Contains(trimmed, "\"success\": true") {
		return true
	}
	if strings.Contains(trimmed, "\"code\":\"200\"") || strings.Contains(trimmed, "\"code\": \"200\"") ||
		strings.Contains(trimmed, "\"code\":\"0\"") || strings.Contains(trimmed, "\"code\": \"0\"") {
		return true
	}
	common.SysError(common.LogText("KYC business check response not recognized: %s", trimmed))
	return false
}
