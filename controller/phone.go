package controller

import (
	"errors"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

// 发码场景：注册、快速登录、找回密码
const (
	smsPurposeRegister = "register"
	smsPurposeLogin    = "login"
	smsPurposeReset    = "reset"
)

func smsCodePurpose(sendPurpose string) string {
	switch sendPurpose {
	case smsPurposeLogin:
		return common.SmsLoginPurpose
	case smsPurposeReset:
		return common.PasswordResetPurpose
	default:
		return common.PhoneVerificationPurpose
	}
}

// SendSmsVerification 发送短信验证码（公开接口，注册/登录/找回密码共用）。
// GET /api/verification/sms?phone=&purpose=&turnstile=
func SendSmsVerification(c *gin.Context) {
	if !common.SmsVerificationEnabled {
		common.ApiErrorT(c, "SMS verification has been disabled by administrator")
		return
	}
	phone, err := model.ValidatePhone(c.Query("phone"))
	if err != nil {
		common.ApiErrorT(c, "Please enter a valid mainland China phone number")
		return
	}
	purpose := c.Query("purpose")
	if purpose != smsPurposeRegister && purpose != smsPurposeLogin && purpose != smsPurposeReset {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if purpose == smsPurposeRegister {
		available, err := model.IsPhoneAvailable(phone, 0)
		if err != nil {
			common.ApiErrorT(c, "Database error, please contact the administrator")
			return
		}
		if !available {
			common.ApiErrorT(c, "Phone number is already in use")
			return
		}
	}
	if purpose == smsPurposeReset {
		// 防枚举：无论手机号是否已注册，响应保持一致
		if _, err := model.GetUniqueUserByPhone(phone); err != nil {
			common.ApiSuccess(c, nil)
			return
		}
	}
	code := common.GenerateNumericVerificationCode(6)
	common.RegisterVerificationCodeWithKey(phone, code, smsCodePurpose(purpose))
	if err := service.SendSmsVerificationCode(phone, code); err != nil {
		common.DeleteKey(phone, smsCodePurpose(purpose))
		if errors.Is(err, service.ErrSmsNotConfigured) {
			common.ApiErrorT(c, "SMS service is not configured, please contact the administrator")
			return
		}
		common.ApiErrorT(c, "Failed to send SMS, please try again later")
		return
	}
	common.ApiSuccess(c, nil)
}

type SmsLoginRequest struct {
	Phone string `json:"phone"`
	Code  string `json:"code"`
	Aff   string `json:"aff"`
}

// LoginSms 手机号+验证码快速登录：已注册直接登录，未注册自动注册。
// POST /api/user/login/sms
func LoginSms(c *gin.Context) {
	if !common.SmsVerificationEnabled {
		common.ApiErrorT(c, "SMS login has been disabled by administrator")
		return
	}
	var req SmsLoginRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	phone, err := model.ValidatePhone(req.Phone)
	if err != nil || req.Code == "" {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if !common.VerifyCodeWithKey(phone, req.Code, common.SmsLoginPurpose) {
		common.ApiErrorT(c, "Verification code is incorrect or has expired")
		return
	}
	common.DeleteKey(phone, common.SmsLoginPurpose)

	user, err := model.GetUniqueUserByPhone(phone)
	if errors.Is(err, model.ErrPhoneNotFound) {
		// 未注册：自动注册（受注册总开关控制）
		if !common.RegisterEnabled {
			common.ApiErrorT(c, "New user registration has been disabled by administrator")
			return
		}
		inviterId, _ := model.GetUserIdByAffCode(req.Aff)
		user, err = autoRegisterSmsUser(phone, inviterId)
		if err != nil {
			if errors.Is(err, model.ErrPhoneAlreadyTaken) {
				common.ApiErrorT(c, "Phone number is already in use")
				return
			}
			common.ApiError(c, err)
			return
		}
	} else if err != nil {
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	}
	if user.Status != common.UserStatusEnabled {
		common.ApiErrorT(c, "User has been banned")
		return
	}
	// 复用统一登录收口：签发会话、登录审计；已开启 2FA 的用户仍会收到 2FA 挑战
	setupLogin(user, nil, c)
}

// autoRegisterSmsUser 用手机号创建无密码账号：随机用户名 + 随机占位密码。
func autoRegisterSmsUser(phone string, inviterId int) (*model.User, error) {
	user := &model.User{
		Username:    "u" + common.GetRandomString(10),
		Password:    common.GenerateVerificationCode(0), // 随机占位密码，防止空密码登录
		Phone:       phone,
		DisplayName: common.MaskPhone(phone),
		InviterId:   inviterId,
		Role:        common.RoleCommonUser,
	}
	if err := user.Insert(inviterId); err != nil {
		return nil, err
	}
	return user, nil
}

type SmsPasswordResetRequest struct {
	Phone    string `json:"phone"`
	Code     string `json:"code"`
	Password string `json:"password"`
}

// ResetPasswordSms 通过手机号验证码重置密码。
// POST /api/user/reset_password_sms
func ResetPasswordSms(c *gin.Context) {
	var req SmsPasswordResetRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	phone, err := model.ValidatePhone(req.Phone)
	if err != nil || req.Code == "" || req.Password == "" {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if !common.VerifyCodeWithKey(phone, req.Code, common.PasswordResetPurpose) {
		common.ApiErrorT(c, "Password reset code is invalid or has expired")
		return
	}
	if err := common.ValidateNewAccountPassword(req.Password); err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.ResetUserPasswordByPhone(phone, req.Password); err != nil {
		if errors.Is(err, model.ErrPhoneNotFound) {
			common.ApiErrorT(c, "Password reset code is invalid or has expired")
			return
		}
		common.ApiError(c, err)
		return
	}
	common.DeleteKey(phone, common.PasswordResetPurpose)
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
	})
}

type PhoneBindRequest struct {
	Phone string `json:"phone"`
	Code  string `json:"code"`
}

// PhoneBindStart 向新手机号发送绑定验证码（需登录）。
// POST /api/user/phone/bind/start
func PhoneBindStart(c *gin.Context) {
	if !common.SmsVerificationEnabled {
		common.ApiErrorT(c, "SMS verification has been disabled by administrator")
		return
	}
	var req PhoneBindRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if req.Phone == "" {
		// 手机号维度限流中间件从 query 参数取手机号
		req.Phone = c.Query("phone")
	}
	phone, err := model.ValidatePhone(req.Phone)
	if err != nil {
		common.ApiErrorT(c, "Please enter a valid mainland China phone number")
		return
	}
	available, err := model.IsPhoneAvailable(phone, 0)
	if err != nil {
		common.ApiErrorT(c, "Database error, please contact the administrator")
		return
	}
	if !available {
		common.ApiErrorT(c, "Phone number is already in use")
		return
	}
	code := common.GenerateNumericVerificationCode(6)
	common.RegisterVerificationCodeWithKey(phone, code, common.PhoneVerificationPurpose)
	if err := service.SendSmsVerificationCode(phone, code); err != nil {
		common.DeleteKey(phone, common.PhoneVerificationPurpose)
		if errors.Is(err, service.ErrSmsNotConfigured) {
			common.ApiErrorT(c, "SMS service is not configured, please contact the administrator")
			return
		}
		common.ApiErrorT(c, "Failed to send SMS, please try again later")
		return
	}
	common.ApiSuccess(c, nil)
}

// PhoneBind 校验验证码并绑定/换绑手机号（需登录）。
// POST /api/user/phone/bind
func PhoneBind(c *gin.Context) {
	if !common.SmsVerificationEnabled {
		common.ApiErrorT(c, "SMS verification has been disabled by administrator")
		return
	}
	userId := c.GetInt("id")
	var req PhoneBindRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	phone, err := model.ValidatePhone(req.Phone)
	if err != nil || req.Code == "" {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if !common.VerifyCodeWithKey(phone, req.Code, common.PhoneVerificationPurpose) {
		common.ApiErrorT(c, "Verification code is incorrect or has expired")
		return
	}
	common.DeleteKey(phone, common.PhoneVerificationPurpose)
	if err := model.BindUserPhone(userId, phone); err != nil {
		if errors.Is(err, model.ErrPhoneAlreadyTaken) {
			common.ApiErrorT(c, "Phone number is already in use")
			return
		}
		if errors.Is(err, model.ErrPhoneInvalid) {
			common.ApiErrorT(c, "Please enter a valid mainland China phone number")
			return
		}
		common.ApiError(c, err)
		return
	}
	model.RecordLog(userId, model.LogTypeSystem, common.NewMessage("Phone number bound successfully"))
	common.ApiSuccess(c, nil)
}
