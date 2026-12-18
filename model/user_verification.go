package model

import (
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service/kyc"

	"gorm.io/gorm"
)

// Verification result types: either path satisfies the platform KYC gate.
const (
	VerificationTypePersonal   = "personal"
	VerificationTypeEnterprise = "enterprise"
	VerificationTypeExempt     = "exempt"
)

// user_verifications status values.
const (
	VerificationStatusVerified = 1
	VerificationStatusFailed   = 2
	// VerificationStatusExempt marks an admin-granted gate exemption. It is
	// not a factual verification: the record carries no identity fields and
	// display logic renders it as "exempt", but the KYC gate lets the user
	// through.
	VerificationStatusExempt = 3
)

// user_verification_sessions status values.
const (
	VerificationSessionCreated         = 1
	VerificationSessionFacePending     = 2
	VerificationSessionPendingBizCheck = 3
	VerificationSessionPassed          = 4
	VerificationSessionFailed          = 5
	VerificationSessionExpired         = 6
)

const (
	// CertifyId/CertifyUrl issued by the provider are valid for 30 minutes and
	// single-use; the local session must not outlive them.
	verificationSessionTTL = 30 * 60
)

// UserVerification is the settled identity-verification result for one user.
// Sensitive columns are stored as AES-GCM ciphertext produced by service/kyc;
// the hash columns (HMAC) back uniqueness and lookup so plaintext never needs
// to be queried.
type UserVerification struct {
	Id           int    `json:"id" gorm:"primaryKey"`
	UserId       int    `json:"user_id" gorm:"not null;uniqueIndex"`   // one settled record per user
	Type         string `json:"type" gorm:"type:varchar(16);not null"` // personal / enterprise
	RealName     string `json:"-" gorm:"type:text;column:real_name"`   // AES-GCM ciphertext
	IdNumber     string `json:"-" gorm:"type:text;column:id_number"`   // AES-GCM ciphertext
	IdNumberHash string `json:"-" gorm:"type:varchar(64);column:id_number_hash;uniqueIndex"`
	CompanyName  string `json:"-" gorm:"type:varchar(255);column:company_name"`
	CreditCode   string `json:"-" gorm:"type:text;column:credit_code"`
	// Pointer so personal records store NULL instead of '': unique indexes
	// treat '' as a value (only one personal row could ever exist) while
	// NULLs repeat freely on MySQL/PostgreSQL/SQLite.
	CreditCodeHash   *string `json:"-" gorm:"type:varchar(64);column:credit_code_hash;uniqueIndex"`
	LegalPersonName  string  `json:"-" gorm:"type:text;column:legal_person_name"` // AES-GCM ciphertext
	Status           int     `json:"status" gorm:"type:int;not null;default:1"`
	FailReason       string  `json:"fail_reason" gorm:"type:varchar(255)"`
	Method           string  `json:"method" gorm:"type:varchar(64)"`
	ProviderVerifyId string  `json:"provider_verify_id" gorm:"type:varchar(128)"`
	VerifiedAt       int64   `json:"verified_at" gorm:"bigint;column:verified_at"`
	CreatedAt        int64   `json:"created_at" gorm:"autoCreateTime;column:created_at"`
	UpdatedAt        int64   `json:"updated_at" gorm:"autoUpdateTime;column:updated_at"`
}

func (UserVerification) TableName() string {
	return "user_verifications"
}

// UserVerificationSession tracks one provider verification session
// (InitFaceVerify CertifyId). Identity fields are stored as AES-GCM
// ciphertext (never plaintext) so settlement can write the result record
// after the face scan completes, without trusting the client.
type UserVerificationSession struct {
	Id          int    `json:"id" gorm:"primaryKey"`
	UserId      int    `json:"user_id" gorm:"not null;index"`
	Type        string `json:"type" gorm:"type:varchar(16);not null"`
	CertifyId   string `json:"certify_id" gorm:"type:varchar(128);uniqueIndex"`
	CertifyUrl  string `json:"certify_url" gorm:"type:text"`
	Status      int    `json:"status" gorm:"type:int;not null;default:1"`
	ResultCode  string `json:"result_code" gorm:"type:varchar(128)"`
	ExpiresAt   int64  `json:"expires_at" gorm:"bigint;column:expires_at"`
	RealName    string `json:"-" gorm:"type:text;column:real_name"`    // AES-GCM ciphertext
	IdNumber    string `json:"-" gorm:"type:text;column:id_number"`    // AES-GCM ciphertext
	CompanyName string `json:"-" gorm:"type:text;column:company_name"` // AES-GCM ciphertext, enterprise only
	CreditCode  string `json:"-" gorm:"type:text;column:credit_code"`  // AES-GCM ciphertext, enterprise only
	CreatedAt   int64  `json:"created_at" gorm:"autoCreateTime;column:created_at"`
	UpdatedAt   int64  `json:"updated_at" gorm:"autoUpdateTime;column:updated_at"`
}

func (UserVerificationSession) TableName() string {
	return "user_verification_sessions"
}

// ---------------------------------------------------------------------------
// Verified-state cache. The flag is monotonic (a verification is never revoked
// in this version), so a short TTL negative cache is safe.
// ---------------------------------------------------------------------------

const kycVerifiedCacheTTL = 60

type kycVerifiedEntry struct {
	verified bool
	expires  int64
}

var (
	kycVerifiedCacheMu sync.RWMutex
	kycVerifiedCache   = map[int]kycVerifiedEntry{}
)

func kycVerifiedCacheKey(userId int) string {
	return fmt.Sprintf("kyc_verified:%d", userId)
}

func kycVerifiedCacheGet(userId int) (bool, bool) {
	kycVerifiedCacheMu.RLock()
	entry, ok := kycVerifiedCache[userId]
	kycVerifiedCacheMu.RUnlock()
	if !ok || entry.expires < common.GetTimestamp() {
		return false, false
	}
	return entry.verified, true
}

func kycVerifiedCacheStore(userId int, verified bool) {
	kycVerifiedCacheMu.Lock()
	kycVerifiedCache[userId] = kycVerifiedEntry{
		verified: verified,
		expires:  common.GetTimestamp() + kycVerifiedCacheTTL,
	}
	kycVerifiedCacheMu.Unlock()
}

func kycVerifiedCacheInvalidate(userId int) {
	kycVerifiedCacheMu.Lock()
	delete(kycVerifiedCache, userId)
	kycVerifiedCacheMu.Unlock()
	if common.RedisEnabled {
		_ = common.RedisDel(kycVerifiedCacheKey(userId))
	}
}

// ResetKycVerifiedCacheForTest clears the in-memory verified cache; tests use
// it to observe database state transitions.
func ResetKycVerifiedCacheForTest() {
	kycVerifiedCacheMu.Lock()
	kycVerifiedCache = map[int]kycVerifiedEntry{}
	kycVerifiedCacheMu.Unlock()
}

// SetUserVerifiedCache publishes a successful verification so every node stops
// rejecting the user without waiting for the negative cache to expire.
func SetUserVerifiedCache(userId int) {
	kycVerifiedCacheStore(userId, true)
	if common.RedisEnabled {
		_ = common.RedisSet(kycVerifiedCacheKey(userId), "1", time.Duration(kycVerifiedCacheTTL)*time.Second)
	}
}

// KycStatusOf returns the explicit KYC status of a dashboard user: admins are
// exempt (never reported as factually verified), everyone else follows their
// verification record.
func KycStatusOf(role int, userId int) string {
	if role >= common.RoleAdminUser {
		return common.KycStatusExempt
	}
	switch kycRecordStatus(userId) {
	case VerificationStatusVerified:
		return common.KycStatusVerified
	case VerificationStatusExempt:
		return common.KycStatusExempt
	}
	return common.KycStatusUnverified
}

// kycRecordStatus returns the status of a user's settled verification record,
// or 0 when the user has none. Unlike IsUserVerified it distinguishes a real
// verification from an admin exemption.
func kycRecordStatus(userId int) int {
	if userId <= 0 {
		return 0
	}
	var record UserVerification
	if err := DB.Select("status").Where("user_id = ?", userId).First(&record).Error; err != nil {
		return 0
	}
	return record.Status
}

// HasSettledVerification reports whether the user already has a factually
// verified record; exempt and failed records do not count.
func HasSettledVerification(userId int) bool {
	return kycRecordStatus(userId) == VerificationStatusVerified
}

// IsUserVerified reports whether the user has any settled verification
// (personal or enterprise). Reads from the local/Redis cache first, then the
// database.
func IsUserVerified(userId int) bool {
	if userId <= 0 {
		return false
	}
	if verified, ok := kycVerifiedCacheGet(userId); ok {
		return verified
	}
	if common.RedisEnabled {
		if value, err := common.RedisGet(kycVerifiedCacheKey(userId)); err == nil && value == "1" {
			kycVerifiedCacheStore(userId, true)
			return true
		}
	}
	var count int64
	err := DB.Model(&UserVerification{}).
		Where("user_id = ? AND status IN (?, ?)", userId, VerificationStatusVerified, VerificationStatusExempt).
		Count(&count).Error
	if err != nil {
		common.SysError(common.LogText("IsUserVerified query error for user %d: %v", userId, err))
		return false
	}
	verified := count > 0
	kycVerifiedCacheStore(userId, verified)
	return verified
}

// AttachKycStatusToUsers fills the KYC summary fields (KycStatus / KycType /
// KycVerifiedAt) for one page of admin-listed users with a single batch
// query. Admins are exempt like KycStatusOf; users without a settled verified
// record are unverified. On query error the fields stay empty so the UI
// renders an unknown state instead of wrongly claiming "unverified".
func AttachKycStatusToUsers(users []*User) {
	if len(users) == 0 {
		return
	}
	ids := make([]int, 0, len(users))
	for _, user := range users {
		if user.Role >= common.RoleAdminUser {
			user.KycStatus = common.KycStatusExempt
			continue
		}
		ids = append(ids, user.Id)
	}
	if len(ids) == 0 {
		return
	}
	var records []UserVerification
	if err := DB.Select("user_id", "type", "status", "method", "verified_at").
		Where("user_id IN ?", ids).
		Find(&records).Error; err != nil {
		common.SysError(common.LogText("AttachKycStatusToUsers query error: %v", err))
		return
	}
	byUserId := make(map[int]UserVerification, len(records))
	for _, record := range records {
		byUserId[record.UserId] = record
	}
	for _, user := range users {
		if user.KycStatus == common.KycStatusExempt {
			continue
		}
		record, ok := byUserId[user.Id]
		if !ok {
			user.KycStatus = common.KycStatusUnverified
			continue
		}
		switch record.Status {
		case VerificationStatusVerified:
			user.KycStatus = common.KycStatusVerified
			user.KycType = record.Type
			user.KycMethod = record.Method
			user.KycVerifiedAt = record.VerifiedAt
		case VerificationStatusExempt:
			user.KycStatus = common.KycStatusExempt
			user.KycMethod = record.Method
		default:
			user.KycStatus = common.KycStatusUnverified
		}
	}
}

// ---------------------------------------------------------------------------
// Result CRUD
// ---------------------------------------------------------------------------

func GetUserVerification(userId int) (*UserVerification, error) {
	var record UserVerification
	err := DB.Where("user_id = ?", userId).First(&record).Error
	if err != nil {
		return nil, err
	}
	return &record, nil
}

func CreateUserVerification(record *UserVerification) error {
	if record.UserId <= 0 {
		return errors.New("user id is required")
	}
	if record.Type != VerificationTypePersonal && record.Type != VerificationTypeEnterprise {
		return errors.New("invalid verification type")
	}
	return DB.Create(record).Error
}

// UpsertUserVerification stores the settled verification for one user. The
// table keeps one record per user, so a pending exempt (or failed) record is
// upgraded in place when a real verification settles later; an already
// verified record is rejected instead of silently overwritten.
func UpsertUserVerification(record *UserVerification) error {
	if record.UserId <= 0 {
		return errors.New("user id is required")
	}
	if record.Type != VerificationTypePersonal && record.Type != VerificationTypeEnterprise {
		return errors.New("invalid verification type")
	}
	var existing UserVerification
	err := DB.Where("user_id = ?", record.UserId).First(&existing).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return DB.Create(record).Error
	}
	if err != nil {
		return err
	}
	if existing.Status == VerificationStatusVerified {
		return errors.New("user already has a settled verification")
	}
	record.Id = existing.Id
	record.CreatedAt = existing.CreatedAt
	return DB.Save(record).Error
}

// SetUserKycExempt grants or revokes an admin exemption for one user. The
// exempt record carries no identity fields; its synthetic id-number hash
// satisfies the unique index without storing PII. Granting publishes the gate
// cache at once; revocation invalidates it and converges within the cache
// TTL. A user with a settled verification cannot be exempted.
func SetUserKycExempt(userId int, exempt bool) error {
	if userId <= 0 {
		return errors.New("user id is required")
	}
	if !exempt {
		result := DB.Where("user_id = ? AND status = ?", userId, VerificationStatusExempt).
			Delete(&UserVerification{})
		if result.Error != nil {
			return result.Error
		}
		kycVerifiedCacheInvalidate(userId)
		return nil
	}
	var existing UserVerification
	err := DB.Where("user_id = ?", userId).First(&existing).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	if err == nil && existing.Status == VerificationStatusVerified {
		return errors.New("user already has a settled verification")
	}
	if err == nil {
		if err := DB.Delete(&existing).Error; err != nil {
			return err
		}
	}
	syntheticHash, hashErr := kyc.HashPII(fmt.Sprintf("exempt:%d", userId))
	if hashErr != nil {
		return hashErr
	}
	if err := DB.Create(&UserVerification{
		UserId:       userId,
		Type:         VerificationTypeExempt,
		Status:       VerificationStatusExempt,
		Method:       "exempt",
		IdNumberHash: syntheticHash,
		VerifiedAt:   common.GetTimestamp(),
	}).Error; err != nil {
		return err
	}
	SetUserVerifiedCache(userId)
	return nil
}

func CountUserVerificationHashTaken(column string, hash string, userId int) (bool, error) {
	if column != "id_number_hash" && column != "credit_code_hash" {
		return false, errors.New("invalid hash column")
	}
	var count int64
	err := DB.Model(&UserVerification{}).
		Where(column+" = ? AND user_id <> ?", hash, userId).
		Count(&count).Error
	return count > 0, err
}

// ---------------------------------------------------------------------------
// Session CRUD
// ---------------------------------------------------------------------------

func GetUserVerificationSession(userId int, sessionType string) (*UserVerificationSession, error) {
	var session UserVerificationSession
	err := DB.Where("user_id = ? AND type = ?", userId, sessionType).
		Order("id DESC").First(&session).Error
	if err != nil {
		return nil, err
	}
	return &session, nil
}

func GetUserVerificationSessionByCertifyId(certifyId string) (*UserVerificationSession, error) {
	var session UserVerificationSession
	err := DB.Where("certify_id = ?", certifyId).First(&session).Error
	if err != nil {
		return nil, err
	}
	return &session, nil
}

func CreateUserVerificationSession(session *UserVerificationSession) error {
	if session.UserId <= 0 {
		return errors.New("user id is required")
	}
	if session.CertifyId == "" {
		return errors.New("certify id is required")
	}
	if session.ExpiresAt == 0 {
		session.ExpiresAt = common.GetTimestamp() + verificationSessionTTL
	}
	return DB.Create(session).Error
}

func UpdateUserVerificationSessionStatus(sessionId int, status int, resultCode string) error {
	return DB.Model(&UserVerificationSession{}).
		Where("id = ?", sessionId).
		Updates(map[string]any{
			"status":      status,
			"result_code": resultCode,
		}).Error
}

// ClaimVerificationSessionForSettlement atomically moves a face-pending
// session into the settling state. Only one concurrent poller wins, which
// keeps provider result settlement idempotent.
func ClaimVerificationSessionForSettlement(sessionId int) (bool, error) {
	result := DB.Model(&UserVerificationSession{}).
		Where("id = ? AND status = ?", sessionId, VerificationSessionFacePending).
		Update("status", VerificationSessionPendingBizCheck)
	return result.RowsAffected == 1, result.Error
}

// CountVerificationSessionsToday counts sessions the user started since UTC
// midnight, for the daily attempt limit.
func CountVerificationSessionsToday(userId int) (int64, error) {
	now := time.Unix(common.GetTimestamp(), 0).UTC()
	midnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC).Unix()
	var count int64
	err := DB.Model(&UserVerificationSession{}).
		Where("user_id = ? AND created_at >= ?", userId, midnight).
		Count(&count).Error
	return count, err
}

// ExpireStaleVerificationSessions flips unfinished sessions past their expiry
// so status polling reads a consistent terminal state.
func ExpireStaleVerificationSessions(userId int) error {
	return DB.Model(&UserVerificationSession{}).
		Where("user_id = ? AND expires_at < ? AND status IN (?, ?)",
			userId, common.GetTimestamp(),
			VerificationSessionCreated, VerificationSessionFacePending).
		Update("status", VerificationSessionExpired).Error
}

func deleteUserVerificationDataByUserId(tx *gorm.DB, userId int) error {
	if err := tx.Where("user_id = ?", userId).Delete(&UserVerification{}).Error; err != nil {
		return err
	}
	if err := tx.Where("user_id = ?", userId).Delete(&UserVerificationSession{}).Error; err != nil {
		return err
	}
	kycVerifiedCacheInvalidate(userId)
	return nil
}
