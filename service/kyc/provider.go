package kyc

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	cloudauth "github.com/alibabacloud-go/cloudauth-20221125/client"
	openapiutil "github.com/alibabacloud-go/darabonba-openapi/v2/utils"
	saf "github.com/alibabacloud-go/saf-20190521/v4/client"
	dara "github.com/alibabacloud-go/tea/dara"

	"github.com/QuantumNous/new-api/common"
)

// The verification runs on the Alipay-face scheme of Aliyun's financial-grade
// identity service (saf `fin_face_verify`, bizCode=FACE): initiation returns
// a certifyUrl that Alipay opens directly, so a PC can show it as a QR code
// and the scanning phone goes straight into face verification without an
// intermediate page. No device MetaInfo is involved.
const (
	kycSafEndpoint = "saf.cn-shanghai.aliyuncs.com"
	kycSafService  = "fin_face_verify"
	kycBizCode     = "FACE"
)

// Provider abstracts the face-verification backend. The Aliyun implementation
// below is the only one; the interface keeps a future WeChat-scan provider
// drop-in.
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
	// CallbackUrl is the server-to-server completion notification endpoint;
	// the provider appends certifyId and passed to it once the face scan
	// finishes. Empty means the parameter is omitted.
	CallbackUrl string
}

type InitResult struct {
	CertifyId  string
	CertifyUrl string
	ExpiresAt  time.Time
}

type QueryResult struct {
	Passed bool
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
	// BizId is the unique merchant-side request id and MerchantUserId the
	// numeric dashboard user id, both required by the provider for tracing.
	BizId          string
	MerchantUserId string
}

// Deterministic business-check outcomes, mapped by the settlement layer to
// user-visible failure codes.
var (
	ErrBizCheckMismatch  = errors.New("enterprise information does not match the registration record")
	ErrBizCheckNotFound  = errors.New("enterprise registration information was not found")
	ErrBizCheckForbidden = errors.New("business check service rejected the credentials")
)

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
		if !BizCheckEnabled() {
			return
		}
		bizInst = &entBizChecker{cfg: cfg}
	})
	return bizInst, nil
}

// BizCheckEnabled reports whether the business check will actually run.
func BizCheckEnabled() bool {
	cfg := Snapshot()
	return cfg.BizCheckEnabled && cfg.BizCheckSceneCode != ""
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

func (p *aliyunProvider) client() (*saf.Client, error) {
	accessKeyId, accessKeySecret, err := aliyunCredentials()
	if err != nil {
		return nil, err
	}
	config := &openapiutil.Config{
		AccessKeyId:     dara.String(accessKeyId),
		AccessKeySecret: dara.String(accessKeySecret),
		Endpoint:        dara.String(kycSafEndpoint),
	}
	return saf.NewClient(config)
}

// execute runs one fin_face_verify operation (init or query). The saf API
// packs every operation into ServiceParameters JSON; responses come back as
// an untyped Data map whose keys the provider docs spell certifyId,
// certifyUrl and passed.
func (p *aliyunProvider) execute(ctx context.Context, params map[string]any) (map[string]any, error) {
	client, err := p.client()
	if err != nil {
		return nil, err
	}
	payload, err := common.Marshal(params)
	if err != nil {
		return nil, err
	}
	response, err := client.ExecuteRequestWithOptions(&saf.ExecuteRequestRequest{
		Service:           dara.String(kycSafService),
		ServiceParameters: dara.String(string(payload)),
	}, runtimeOptions(ctx))
	if err != nil {
		return nil, err
	}
	if response == nil || response.Body == nil {
		return nil, fmt.Errorf("fin_face_verify failed: empty response body")
	}
	body := response.Body
	if body.Code == nil || *body.Code != 200 {
		message := "unknown provider error"
		if body.Message != nil {
			message = *body.Message
		}
		return nil, fmt.Errorf("fin_face_verify failed (Code=%d, RequestId=%s): %s",
			derefInt(body.Code), deref(body.RequestId), message)
	}
	if body.Data == nil {
		return nil, fmt.Errorf("fin_face_verify returned no data (RequestId=%s)", deref(body.RequestId))
	}
	return body.Data, nil
}

// dataString reads a response field case-insensitively; the saf Data map
// keys follow the lowercase doc spelling but have been observed capitalized.
func dataString(data map[string]any, key string) string {
	for _, candidate := range []string{key, strings.ToUpper(key[:1]) + key[1:]} {
		if value, ok := data[candidate].(string); ok && value != "" {
			return value
		}
	}
	return ""
}

func (p *aliyunProvider) Initiate(ctx context.Context, req *InitRequest) (*InitResult, error) {
	cfg := Snapshot()
	outerOrderNo := fmt.Sprintf("NAPI%s%d%d", req.Type, time.Now().UnixMilli(), req.UserId)
	params := map[string]any{
		"method":       "init",
		"sceneId":      cfg.SceneId,
		"outerOrderNo": outerOrderNo,
		"bizCode":      kycBizCode,
		"identityType": "CERT_INFO",
		"certType":     "IDENTITY_CARD",
		"certName":     req.RealName,
		"certNo":       req.IdNumber,
		// returnUrl is required by the product but an empty value is the
		// documented way to skip the business-page redirect; the result page
		// stays inside Alipay and settlement happens server-side.
		"returnUrl": "",
	}
	if req.CallbackUrl != "" {
		params["callbackUrl"] = req.CallbackUrl
	}
	data, err := p.execute(ctx, params)
	if err != nil {
		return nil, err
	}
	certifyId := dataString(data, "certifyId")
	certifyUrl := dataString(data, "certifyUrl")
	if certifyId == "" || certifyUrl == "" {
		return nil, fmt.Errorf("fin_face_verify init returned no certifyUrl (has certifyId=%t)", certifyId != "")
	}
	return &InitResult{
		CertifyId:  certifyId,
		CertifyUrl: certifyUrl,
		// The provider issues certifyId/certifyUrl valid for 30 minutes and
		// one submission.
		ExpiresAt: time.Now().Add(30 * time.Minute),
	}, nil
}

func (p *aliyunProvider) Query(ctx context.Context, certifyId string) (*QueryResult, error) {
	cfg := Snapshot()
	data, err := p.execute(ctx, map[string]any{
		"method":    "query",
		"certifyId": certifyId,
		"sceneId":   cfg.SceneId,
	})
	if err != nil {
		return nil, err
	}
	// passed is T once the face scan succeeded. F covers both "failed" and
	// "not submitted yet": the provider keeps answering F until the user
	// finishes in Alipay, so callers must not treat F as terminal; the
	// completion callback is what settles failures promptly.
	return &QueryResult{
		Passed: dataString(data, "passed") == "T",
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

func derefInt(value *int32) int32 {
	if value == nil {
		return 0
	}
	return *value
}

// subCodeReasons maps provider result codes to user-readable English source
// keys. Unknown codes fall back to a generic message carrying the raw code.
var subCodeReasons = map[string]string{
	"VERIFICATION_NOT_PASSED":   "Face verification did not pass, please try again",
	"IDENTITY_ALREADY_VERIFIED": "This identity is already verified on another account",
	"COMPANY_ALREADY_VERIFIED":  "This company is already verified on another account",
	"BIZ_CHECK_MISMATCH":        "The enterprise information does not match the registration record",
	"BIZ_CHECK_NOT_FOUND":       "The enterprise registration information was not found, please check the company name and credit code",
	"BIZ_CHECK_FORBIDDEN":       "Enterprise verification failed due to a service configuration issue, please contact the administrator",
	"BIZ_CHECK_FAILED":          "Enterprise information verification failed, please try again later",
	"CERT_NOT_MATCH":            "Identity information does not match, please check your name and ID number",
	"CERT_INFO_INVALID":         "Identity information is invalid, please check your name and ID number",
	"FACE_NOT_MATCH":            "Face verification failed, the scanned face does not match the ID record",
	"FACE_INVALID":              "Face capture failed, please retry in a well-lit environment",
	"LIVENESS_FAILED":           "Liveness detection failed, please retry following the on-screen instructions",
	"ID_PHOTO_NOT_FOUND":        "No ID photo found in the authority database for this identity",
	"ORDER_SUCCESS":             "",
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

// entBizChecker runs Aliyun's enterprise identity verification
// (EntElementVerifyV2, cloudauth.aliyuncs.com): it checks that the company
// name, unified social credit code and — depending on the configured
// InfoVerifyType — the legal person's name and ID number match the
// registration record. It shares the KYC AccessKey credentials with the
// face-verification provider.
type entBizChecker struct {
	cfg Config
}

func (e *entBizChecker) client() (*cloudauth.Client, error) {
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

func (e *entBizChecker) Check(ctx context.Context, req *BizCheckRequest) error {
	verifyType := e.cfg.BizCheckVerifyType
	if verifyType == "" {
		verifyType = defaultConfig().BizCheckVerifyType
	}
	request := &cloudauth.EntElementVerifyV2Request{
		SceneCode:         dara.String(e.cfg.BizCheckSceneCode),
		MerchantBizId:     dara.String(req.BizId),
		MerchantUserId:    dara.String(req.MerchantUserId),
		UserAuthorization: dara.String("1"),
		InfoVerifyType:    dara.String(verifyType),
		EntName:           dara.String(req.CompanyName),
		LicenseNo:         dara.String(req.CreditCode),
	}
	if verifyType != "ENT_2META" {
		request.LegalPersonName = dara.String(req.LegalPersonName)
	}
	if verifyType == "ENT_4META" {
		request.LegalPersonCertNo = dara.String(req.LegalPersonIdNumber)
	}
	client, err := e.client()
	if err != nil {
		return err
	}
	response, err := client.EntElementVerifyV2WithOptions(request, runtimeOptions(ctx))
	if err != nil {
		return err
	}
	body := response.GetBody()
	if body == nil || body.Code == nil || *body.Code != "Success" {
		message := "unknown provider error"
		if body != nil && body.Message != nil {
			message = *body.Message
		}
		if strings.Contains(message, "AccessDenied") || strings.Contains(message, "Forbidden") {
			return ErrBizCheckForbidden
		}
		return fmt.Errorf("EntElementVerifyV2 failed: %s", message)
	}
	result := body.Result
	if result == nil || result.BizCode == nil {
		return fmt.Errorf("EntElementVerifyV2 returned no result")
	}
	switch *result.BizCode {
	case "1":
		return nil
	case "2":
		common.SysError(common.LogText("KYC business check mismatch: %s", deref(result.ReasonDetail)))
		return ErrBizCheckMismatch
	default:
		return ErrBizCheckNotFound
	}
}
