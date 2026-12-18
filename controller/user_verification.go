package controller

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/kyc"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type startVerificationRequest struct {
	Type        string `json:"type"`
	RealName    string `json:"real_name"`
	IdNumber    string `json:"id_number"`
	CompanyName string `json:"company_name"`
	CreditCode  string `json:"credit_code"`
}

// StartVerification creates a provider verification session and returns the
// Alipay-scannable URL. The certifyUrl opens directly in Alipay, so the PC
// shows it as a QR code and a phone opens the Alipay app straight into face
// verification. Both entry routes (start and qr) settle through the same
// session/result tables: personal (the user scans and face-verifies) or
// enterprise (the legal representative scans and face-verifies, then the
// business check ties the person to the company).
func StartVerification(c *gin.Context) {
	userId := c.GetInt("id")
	if !common.KYCEnabled {
		common.ApiErrorT(c, "Identity verification is not enabled")
		return
	}
	if model.IsUserVerified(userId) {
		common.ApiErrorT(c, "You have already completed identity verification")
		return
	}

	var req startVerificationRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	req.Type = strings.TrimSpace(req.Type)
	req.RealName = strings.TrimSpace(req.RealName)
	req.IdNumber = strings.TrimSpace(req.IdNumber)
	req.CompanyName = strings.TrimSpace(req.CompanyName)
	req.CreditCode = strings.TrimSpace(req.CreditCode)

	if req.Type != model.VerificationTypePersonal && req.Type != model.VerificationTypeEnterprise {
		common.ApiErrorT(c, "Invalid verification type")
		return
	}
	if req.Type == model.VerificationTypePersonal {
		if !common.KYCPersonalEnabled {
			common.ApiErrorT(c, "Personal verification is not available")
			return
		}
		if req.RealName == "" || req.IdNumber == "" {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
	}
	if req.Type == model.VerificationTypeEnterprise {
		if !common.KYCEnterpriseEnabled {
			common.ApiErrorT(c, "Enterprise verification is not available")
			return
		}
		if req.CompanyName == "" || req.CreditCode == "" || req.RealName == "" || req.IdNumber == "" {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
	}

	// Pre-check identity uniqueness before calling the provider: a doomed
	// verification would otherwise consume a billed face-scan session only
	// to be rejected at settlement time. The storage-level check in
	// storeVerificationRecord remains the concurrent-request backstop.
	idNumberHash, err := kyc.HashPII(req.IdNumber)
	if err != nil {
		writeKycCryptoError(c, err)
		return
	}
	if taken, terr := model.CountUserVerificationHashTaken("id_number_hash", idNumberHash, userId); terr != nil {
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	} else if taken {
		common.ApiErrorT(c, "This identity is already verified on another account")
		return
	}
	if req.Type == model.VerificationTypeEnterprise {
		creditCodeHash, herr := kyc.HashPII(req.CreditCode)
		if herr != nil {
			writeKycCryptoError(c, herr)
			return
		}
		if taken, terr := model.CountUserVerificationHashTaken("credit_code_hash", creditCodeHash, userId); terr != nil {
			common.ApiErrorT(c, "Database error, please contact the administrator")
			return
		} else if taken {
			common.ApiErrorT(c, "This company is already verified on another account")
			return
		}
	}

	cfg := kyc.Snapshot()
	count, err := model.CountVerificationSessionsToday(userId)
	if err != nil {
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	}
	if count >= int64(cfg.MaxAttemptsPerDay) {
		common.ApiErrorT(c, "Too many verification attempts today, please try again tomorrow")
		return
	}

	// Reuse the in-flight session of the same type so re-polling, a page
	// refresh or a regenerated QR does not re-initiate and re-bill the
	// provider call.
	if err := model.ExpireStaleVerificationSessions(userId); err != nil {
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	}
	if existing, err := model.GetUserVerificationSession(userId, req.Type); err == nil &&
		existing.ExpiresAt > common.GetTimestamp() &&
		(existing.Status == model.VerificationSessionCreated || existing.Status == model.VerificationSessionFacePending) {
		writeVerificationSessionData(c, existing)
		return
	}

	provider, err := kyc.GetProvider()
	if err != nil {
		var configErr *kyc.ConfigError
		if errors.As(err, &configErr) {
			common.ApiErrorT(c, configErr.Reason)
			return
		}
		common.SysError(common.LogText("KYC provider unavailable for user %d: %v", userId, err))
		common.ApiErrorT(c, "Verification service is unavailable, please try again later")
		return
	}

	realNameCipher, err := kyc.EncryptPII(req.RealName)
	if err != nil {
		writeKycCryptoError(c, err)
		return
	}
	idNumberCipher, err := kyc.EncryptPII(req.IdNumber)
	if err != nil {
		writeKycCryptoError(c, err)
		return
	}
	companyNameCipher, err := kyc.EncryptPII(req.CompanyName)
	if err != nil {
		writeKycCryptoError(c, err)
		return
	}
	creditCodeCipher, err := kyc.EncryptPII(req.CreditCode)
	if err != nil {
		writeKycCryptoError(c, err)
		return
	}

	initResult, err := provider.Initiate(c.Request.Context(), &kyc.InitRequest{
		Type:        req.Type,
		UserId:      userId,
		RealName:    req.RealName,
		IdNumber:    req.IdNumber,
		CallbackUrl: providerCallbackUrl(),
	})
	if err != nil {
		var configErr *kyc.ConfigError
		if errors.As(err, &configErr) {
			common.ApiErrorT(c, configErr.Reason)
			return
		}
		common.SysError(common.LogText("KYC initiate failed for user %d: %v", userId, err))
		common.ApiErrorT(c, "Verification service is unavailable, please try again later")
		return
	}

	session := &model.UserVerificationSession{
		UserId:      userId,
		Type:        req.Type,
		CertifyId:   initResult.CertifyId,
		CertifyUrl:  initResult.CertifyUrl,
		Status:      model.VerificationSessionFacePending,
		ExpiresAt:   initResult.ExpiresAt.Unix(),
		RealName:    realNameCipher,
		IdNumber:    idNumberCipher,
		CompanyName: companyNameCipher,
		CreditCode:  creditCodeCipher,
	}
	if err := model.CreateUserVerificationSession(session); err != nil {
		common.SysError(common.LogText("KYC session create failed for user %d: %v", userId, err))
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	}

	writeVerificationSessionData(c, session)
}

func writeVerificationSessionData(c *gin.Context, session *model.UserVerificationSession) {
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"certify_id":  session.CertifyId,
			"certify_url": session.CertifyUrl,
			"expires_at":  session.ExpiresAt,
			"status":      session.Status,
		},
	})
}

// providerCallbackUrl builds the server-to-server completion notification
// endpoint from the configured site address. The provider requires an https
// URL that is reachable from the public internet and pre-checks it (HTTP 401
// otherwise), so anything else means the callback is omitted and settlement
// falls back to status polling.
func providerCallbackUrl() string {
	address := strings.TrimSpace(system_setting.ServerAddress)
	if parsed, err := url.Parse(address); err != nil || parsed.Host == "" ||
		parsed.Scheme != "https" {
		return ""
	}
	return strings.TrimSuffix(address, "/") + "/api/kyc/callback"
}

// KycProviderCallback receives the provider's completion notification: the
// Alipay-face scheme calls back with certifyId and passed once the face scan
// finishes (pass or fail). The certifyId is an unguessable provider-issued
// capability, which is what authorizes the unauthenticated call. The poll
// path remains the fallback and settles passes on its own.
func KycProviderCallback(c *gin.Context) {
	// The provider retries on non-200 answers; always answer 200.
	defer c.JSON(http.StatusOK, gin.H{"success": true})
	if !common.KYCEnabled {
		return
	}
	certifyId := strings.TrimSpace(c.Query("certifyId"))
	if certifyId == "" {
		return
	}
	session, err := model.GetUserVerificationSessionByCertifyId(certifyId)
	if err != nil || session.Status != model.VerificationSessionFacePending {
		return
	}
	passed := strings.TrimSpace(c.Query("passed"))
	if passed == "T" {
		settleSession(c.Request.Context(), session.UserId, session)
		return
	}
	if passed == "F" {
		// The provider notifies only on completion, so F here is a real
		// failure, unlike the poll-query F that also covers "not scanned yet".
		claimed, err := model.ClaimVerificationSessionForSettlement(session.Id)
		if err != nil || !claimed {
			return
		}
		_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFailed, "VERIFICATION_NOT_PASSED")
	}
}

// GetVerificationStatus returns the user's verification state and, when a
// session is in flight, polls the provider once to settle the result.
func GetVerificationStatus(c *gin.Context) {
	userId := c.GetInt("id")
	if err := model.ExpireStaleVerificationSessions(userId); err != nil {
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	}

	verified := model.IsUserVerified(userId)
	data := gin.H{
		"verified":           verified,
		"kyc_enabled":        common.KYCEnabled,
		"personal_enabled":   common.KYCPersonalEnabled,
		"enterprise_enabled": common.KYCEnterpriseEnabled,
	}

	if !verified {
		if session, err := model.GetUserVerificationSession(userId, model.VerificationTypePersonal); err == nil {
			settleSession(c.Request.Context(), userId, session)
			data["session"] = buildSessionView(session)
		} else if session, err := model.GetUserVerificationSession(userId, model.VerificationTypeEnterprise); err == nil {
			settleSession(c.Request.Context(), userId, session)
			data["session"] = buildSessionView(session)
		}
		verified = model.IsUserVerified(userId)
		data["verified"] = verified
	}

	if verified {
		if record, err := model.GetUserVerification(userId); err == nil {
			data["verification"] = buildVerificationViewFromRecord(record)
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    data,
	})
}

// GetVerificationInfo returns the settled verification of the current user,
// masked. Full PII never leaves the server.
func GetVerificationInfo(c *gin.Context) {
	userId := c.GetInt("id")
	record, err := model.GetUserVerification(userId)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("No verification record found"))
			return
		}
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    buildVerificationViewFromRecord(record),
	})
}

// GetKycConfigStatus exposes read-only environment readiness for the settings
// page: which credentials are provisioned. It never returns the secrets.
func GetKycConfigStatus(c *gin.Context) {
	cfg := kyc.Snapshot()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"provider":           cfg.Provider,
			"aliyun_credentials": kyc.AliyunCredentialsConfigured(),
			"pii_key":            kyc.PiiKeyConfigured(),
			"scene_id":           cfg.SceneId > 0,
			"biz_check":          kyc.BizCheckEnabled(),
		},
	})
}

// AdminListUserVerifications lists settled verifications for the console,
// masked.
func AdminListUserVerifications(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	db := model.DB.Model(&model.UserVerification{})
	if userId := c.Query("user_id"); userId != "" {
		db = db.Where("user_id = ?", userId)
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	}
	var records []*model.UserVerification
	if err := db.Order("id DESC").
		Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).
		Find(&records).Error; err != nil {
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	}
	views := make([]gin.H, 0, len(records))
	for _, record := range records {
		views = append(views, buildVerificationViewFromRecord(record))
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(views)
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    pageInfo,
	})
}

// ---------------------------------------------------------------------------
// internals
// ---------------------------------------------------------------------------

func buildSessionView(session *model.UserVerificationSession) gin.H {
	return gin.H{
		"type":        session.Type,
		"status":      session.Status,
		"certify_url": session.CertifyUrl,
		"expires_at":  session.ExpiresAt,
		"fail_reason": kyc.ReasonForSubCode(session.ResultCode),
	}
}

func buildVerificationViewFromRecord(record *model.UserVerification) gin.H {
	view := gin.H{
		"id":          record.Id,
		"user_id":     record.UserId,
		"type":        record.Type,
		"status":      record.Status,
		"method":      record.Method,
		"verified_at": record.VerifiedAt,
	}
	realName := decryptForMask(record.RealName)
	idNumber := decryptForMask(record.IdNumber)
	view["real_name"] = kyc.MaskName(realName)
	view["id_number"] = kyc.MaskNumber(idNumber)
	if record.Type == model.VerificationTypeEnterprise {
		view["company_name"] = decryptForMask(record.CompanyName)
		view["credit_code"] = kyc.MaskCreditCode(decryptForMask(record.CreditCode))
	}
	return view
}

func decryptForMask(cipherText string) string {
	plain, err := kyc.DecryptPII(cipherText)
	if err != nil {
		return "****"
	}
	return plain
}

func writeKycCryptoError(c *gin.Context, err error) {
	if errors.Is(err, kyc.ErrPIINotProvisioned) {
		common.ApiErrorT(c, err.Error())
		return
	}
	common.SysError(common.LogText("KYC PII encryption error: %v", err))
	common.ApiErrorT(c, "Database error, please contact the administrator")
}

// settleSession polls the provider once for an in-flight session and, on a
// terminal result, writes the verification record. Settlement is claimed
// atomically so concurrent polls cannot double-settle.
func settleSession(ctx context.Context, userId int, session *model.UserVerificationSession) {
	if session.Status != model.VerificationSessionFacePending {
		return
	}
	claimed, err := model.ClaimVerificationSessionForSettlement(session.Id)
	if err != nil || !claimed {
		return
	}
	provider, err := kyc.GetProvider()
	if err != nil {
		_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFacePending, "PROVIDER_UNAVAILABLE")
		return
	}
	result, err := provider.Query(ctx, session.CertifyId)
	if err != nil {
		// Provider/network hiccup: give the session back to the user so the
		// next poll retries.
		_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFacePending, "")
		return
	}
	if !result.Passed {
		// The Alipay-face query also answers F while the user has not
		// finished yet, so F is not terminal: the completion callback or the
		// expiry sweep settles the session. Give it back to the pollers.
		_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFacePending, "")
		return
	}

	if session.Type == model.VerificationTypeEnterprise && kyc.BizCheckEnabled() {
		checker, err := kyc.GetBizChecker()
		if err != nil || checker == nil {
			_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFailed, "BIZ_CHECK_UNCONFIGURED")
			return
		}
		bizReq, err := buildBizCheckRequest(session)
		if err != nil {
			_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFailed, "BIZ_CHECK_PAYLOAD_INVALID")
			return
		}
		if err := checker.Check(ctx, bizReq); err != nil {
			common.SysError(common.LogText("KYC enterprise business check failed for user %d: %v", userId, err))
			switch {
			case errors.Is(err, kyc.ErrBizCheckMismatch):
				_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFailed, "BIZ_CHECK_MISMATCH")
			case errors.Is(err, kyc.ErrBizCheckNotFound):
				_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFailed, "BIZ_CHECK_NOT_FOUND")
			case errors.Is(err, kyc.ErrBizCheckForbidden):
				_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFailed, "BIZ_CHECK_FORBIDDEN")
			default:
				_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFailed, "BIZ_CHECK_FAILED")
			}
			return
		}
	}

	if err := storeVerificationRecord(userId, session); err != nil {
		common.SysError(common.LogText("KYC record store failed for user %d: %v", userId, err))
		switch {
		case errors.Is(err, errIdentityTaken):
			_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFailed, "IDENTITY_ALREADY_VERIFIED")
		case errors.Is(err, errCompanyTaken):
			_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFailed, "COMPANY_ALREADY_VERIFIED")
		default:
			// Database hiccup: give the session back so the next poll retries.
			_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionFacePending, "STORE_FAILED")
		}
		return
	}
	_ = model.UpdateUserVerificationSessionStatus(session.Id, model.VerificationSessionPassed, "ORDER_SUCCESS")
	model.SetUserVerifiedCache(userId)
}

func buildBizCheckRequest(session *model.UserVerificationSession) (*kyc.BizCheckRequest, error) {
	companyName, err := kyc.DecryptPII(session.CompanyName)
	if err != nil {
		return nil, err
	}
	creditCode, err := kyc.DecryptPII(session.CreditCode)
	if err != nil {
		return nil, err
	}
	legalPersonName, err := kyc.DecryptPII(session.RealName)
	if err != nil {
		return nil, err
	}
	legalPersonId, err := kyc.DecryptPII(session.IdNumber)
	if err != nil {
		return nil, err
	}
	return &kyc.BizCheckRequest{
		CompanyName:         companyName,
		CreditCode:          creditCode,
		LegalPersonName:     legalPersonName,
		LegalPersonIdNumber: legalPersonId,
		BizId:               fmt.Sprintf("NAPI%d%d", session.Id, time.Now().UnixMilli()),
		MerchantUserId:      strconv.Itoa(session.UserId),
	}, nil
}

// Deterministic storage conflicts: the face scan passed but the identity is
// bound to another account. They settle the session as a user-visible
// failure instead of a retryable store error.
var (
	errIdentityTaken = errors.New("this identity is already verified on another account")
	errCompanyTaken  = errors.New("this company is already verified on another account")
)

func storeVerificationRecord(userId int, session *model.UserVerificationSession) error {
	realName, err := kyc.DecryptPII(session.RealName)
	if err != nil {
		return err
	}
	idNumber, err := kyc.DecryptPII(session.IdNumber)
	if err != nil {
		return err
	}
	companyName, err := kyc.DecryptPII(session.CompanyName)
	if err != nil {
		return err
	}
	creditCode, err := kyc.DecryptPII(session.CreditCode)
	if err != nil {
		return err
	}

	idNumberHash, err := kyc.HashPII(idNumber)
	if err != nil {
		return err
	}
	creditCodeHash, err := kyc.HashPII(creditCode)
	if err != nil {
		return err
	}

	// One identity (or company) may only verify on one account. The hash
	// indexes enforce the same guarantee at storage level.
	if taken, err := model.CountUserVerificationHashTaken("id_number_hash", idNumberHash, userId); err != nil {
		return err
	} else if taken {
		return errIdentityTaken
	}
	if session.Type == model.VerificationTypeEnterprise {
		if taken, err := model.CountUserVerificationHashTaken("credit_code_hash", creditCodeHash, userId); err != nil {
			return err
		} else if taken {
			return errCompanyTaken
		}
	}

	record := &model.UserVerification{
		UserId:     userId,
		Type:       session.Type,
		Status:     model.VerificationStatusVerified,
		Method:     "aliyun-" + session.Type,
		VerifiedAt: common.GetTimestamp(),
	}
	if record.RealName, err = kyc.EncryptPII(realName); err != nil {
		return err
	}
	if record.IdNumber, err = kyc.EncryptPII(idNumber); err != nil {
		return err
	}
	record.IdNumberHash = idNumberHash
	if session.Type == model.VerificationTypeEnterprise {
		record.CompanyName = companyName
		if record.CreditCode, err = kyc.EncryptPII(creditCode); err != nil {
			return err
		}
		record.CreditCodeHash = &creditCodeHash
		if record.LegalPersonName, err = kyc.EncryptPII(realName); err != nil {
			return err
		}
	}
	record.ProviderVerifyId = session.CertifyId
	return model.UpsertUserVerification(record)
}

// ---------------------------------------------------------------------------
// Admin manual verification & exemption
// ---------------------------------------------------------------------------

type adminManualVerificationRequest struct {
	UserId      int    `json:"user_id"`
	Type        string `json:"type"`
	RealName    string `json:"real_name"`
	IdNumber    string `json:"id_number"`
	CompanyName string `json:"company_name"`
	CreditCode  string `json:"credit_code"`
}

// AdminCreateManualVerification records a settled verification on behalf of a
// user. Two forms are accepted: full identity entry (Method "manual", PII
// encrypted and hash-checked like the provider flow) or an assertion without
// any identity details (Method "manual-assert"). A pending exempt record is
// upgraded in place. The operation requires the admin.user.kyc.manage proof
// and is audited without any identity data.
func AdminCreateManualVerification(c *gin.Context) {
	var req adminManualVerificationRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || req.UserId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if req.Type != model.VerificationTypePersonal && req.Type != model.VerificationTypeEnterprise {
		common.ApiErrorT(c, "Invalid verification type")
		return
	}
	target, err := model.GetUserById(req.UserId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !canManageTargetRole(c.GetInt("role"), target.Role) {
		common.ApiErrorT(c, "No permission to access users of same or higher level")
		return
	}

	realName := strings.TrimSpace(req.RealName)
	idNumber := strings.TrimSpace(req.IdNumber)
	companyName := strings.TrimSpace(req.CompanyName)
	creditCode := strings.TrimSpace(req.CreditCode)
	asserted := realName == "" && idNumber == "" && companyName == "" && creditCode == ""
	if !asserted {
		// Full identity entry: everything required for the chosen type must
		// be present and structurally valid; half-filled identities are
		// rejected so records never look verified while incomplete.
		if realName == "" || !kyc.ValidateChinaIDNumber(idNumber) {
			common.ApiErrorT(c, "Please provide a valid name and ID number")
			return
		}
		if req.Type == model.VerificationTypeEnterprise &&
			(companyName == "" || !kyc.ValidateUnifiedSocialCreditCode(creditCode)) {
			common.ApiErrorT(c, "Please provide a valid company name and credit code")
			return
		}
	}

	authorization := requireAdminUserProof(c, service.VerificationScopeAdminUserKycManage, service.AdminUserContext{UserID: req.UserId})
	if authorization == nil {
		return
	}

	record := &model.UserVerification{
		UserId:     req.UserId,
		Type:       req.Type,
		Status:     model.VerificationStatusVerified,
		VerifiedAt: common.GetTimestamp(),
	}
	var encErr error
	if asserted {
		record.Method = "manual-assert"
		// Synthetic hash satisfies the unique id_number_hash index without
		// storing any identity data for this user.
		syntheticHash, hashErr := kyc.HashPII(fmt.Sprintf("manual-assert:%d", req.UserId))
		if hashErr != nil {
			common.ApiError(c, hashErr)
			return
		}
		record.IdNumberHash = syntheticHash
	} else {
		record.Method = "manual"
		idNumberHash, hashErr := kyc.HashPII(idNumber)
		if hashErr != nil {
			common.ApiError(c, hashErr)
			return
		}
		if taken, takenErr := model.CountUserVerificationHashTaken("id_number_hash", idNumberHash, req.UserId); takenErr != nil {
			common.ApiError(c, takenErr)
			return
		} else if taken {
			common.ApiErrorT(c, "This identity is already verified on another account")
			return
		}
		if record.RealName, encErr = kyc.EncryptPII(realName); encErr != nil {
			common.ApiError(c, encErr)
			return
		}
		if record.IdNumber, encErr = kyc.EncryptPII(idNumber); encErr != nil {
			common.ApiError(c, encErr)
			return
		}
		record.IdNumberHash = idNumberHash
		record.LegalPersonName = record.RealName
		if req.Type == model.VerificationTypeEnterprise {
			record.CompanyName = companyName
			creditCodeHash, hashErr := kyc.HashPII(creditCode)
			if hashErr != nil {
				common.ApiError(c, hashErr)
				return
			}
			if taken, takenErr := model.CountUserVerificationHashTaken("credit_code_hash", creditCodeHash, req.UserId); takenErr != nil {
				common.ApiError(c, takenErr)
				return
			} else if taken {
				common.ApiErrorT(c, "This company is already verified on another account")
				return
			}
			if record.CreditCode, encErr = kyc.EncryptPII(creditCode); encErr != nil {
				common.ApiError(c, encErr)
				return
			}
			record.CreditCodeHash = &creditCodeHash
		}
	}
	if err := model.UpsertUserVerification(record); err != nil {
		common.ApiError(c, err)
		return
	}
	model.SetUserVerifiedCache(req.UserId)
	recordManageAuditFor(c, req.UserId, "user.kyc.manual_verify", map[string]any{
		"username":            target.Username,
		"type":                req.Type,
		"asserted":            asserted,
		"verification_method": authorization.Method,
	})
	common.ApiSuccessT(c, "Identity verification recorded", nil)
}

type adminKycExemptRequest struct {
	UserId int  `json:"user_id"`
	Exempt bool `json:"exempt"`
}

// AdminSetUserKycExempt grants or revokes an admin KYC exemption for one
// user. Exemption never touches a settled verification; users with one cannot
// be exempted.
func AdminSetUserKycExempt(c *gin.Context) {
	var req adminKycExemptRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || req.UserId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	target, err := model.GetUserById(req.UserId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !canManageTargetRole(c.GetInt("role"), target.Role) {
		common.ApiErrorT(c, "No permission to access users of same or higher level")
		return
	}
	if req.Exempt && model.HasSettledVerification(req.UserId) {
		common.ApiErrorT(c, "User already has a settled verification")
		return
	}

	authorization := requireAdminUserProof(c, service.VerificationScopeAdminUserKycManage, service.AdminUserContext{UserID: req.UserId})
	if authorization == nil {
		return
	}
	if err := model.SetUserKycExempt(req.UserId, req.Exempt); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAuditFor(c, req.UserId, "user.kyc.exempt", map[string]any{
		"username":            target.Username,
		"exempt":              req.Exempt,
		"verification_method": authorization.Method,
	})
	common.ApiSuccessT(c, "Identity verification exemption updated", nil)
}
