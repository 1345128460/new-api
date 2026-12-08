package middleware

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// phoneAllowedRoutes are the dashboard endpoints reachable before the user has
// bound a phone number. Everything else under UserAuth answers
// AUTH_PHONE_REQUIRED until a phone is bound. The refresh endpoint must stay
// reachable or the browser session would expire mid-binding.
var phoneAllowedRoutes = map[string]bool{
	"POST /api/user/phone/bind/start": true,
	"POST /api/user/phone/bind":       true,
	"POST /api/user/auth/logout":      true,
	"POST /api/user/auth/refresh":     true,
	"GET /api/user/self":              true,
}

func phonePathAllowed(method, path string) bool {
	return phoneAllowedRoutes[method+" "+path]
}

// abortPhoneRequired writes the stable AUTH_PHONE_REQUIRED error the web
// console maps to the phone binding flow (e.g. right after an OAuth sign-up).
func abortPhoneRequired(c *gin.Context) {
	abortWithWebMessage(c, http.StatusForbidden, "AUTH_PHONE_REQUIRED",
		common.NewMessage("Please bind a phone number before using this service"))
}

// userMissingPhone reports whether the user must bind a phone number.
// Administrators manage accounts in the console and are exempt from the gate;
// every regular account must have a phone number.
func userMissingPhone(userId int, role int, phone string) bool {
	if role >= common.RoleAdminUser {
		return false
	}
	if phone != "" {
		return false
	}
	// The cache may be stale relative to a just-committed binding; fall back to
	// the authoritative database value before blocking the user.
	var dbPhone string
	if err := model.DB.Model(&model.User{}).Select("phone").Where("id = ?", userId).Scan(&dbPhone).Error; err != nil {
		return false
	}
	return dbPhone == ""
}

// phoneGateEnforced reports whether the phone gate applies at all. It is tied
// to the SMS feature flag so deployments without an SMS provider configured
// never lock their users out.
func phoneGateEnforced() bool {
	return common.SmsVerificationEnabled
}
