package middleware

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// kycAllowedRoutes are the dashboard endpoints reachable before the user has
// completed identity verification. Everything else under UserAuth answers
// AUTH_KYC_REQUIRED until a verification settles. The refresh endpoint must
// stay reachable or the browser session would expire mid-verification.
var kycAllowedRoutes = map[string]bool{
	"POST /api/user/verification/start": true,
	"GET /api/user/verification/status": true,
	"GET /api/user/verification":        true,
	"POST /api/user/auth/logout":        true,
	"POST /api/user/auth/refresh":       true,
	"GET /api/user/self":                true,
}

func kycPathAllowed(method, path string) bool {
	return kycAllowedRoutes[method+" "+path]
}

// abortKycRequired writes the stable AUTH_KYC_REQUIRED error the web console
// maps to the verification flow.
func abortKycRequired(c *gin.Context) {
	abortWithWebMessage(c, http.StatusForbidden, "AUTH_KYC_REQUIRED",
		common.NewMessage("Identity verification is required before using this service. Please complete verification in the web console"))
}

// kycGateEnforced reports whether the KYC gate applies at all.
func kycGateEnforced() bool {
	return common.KYCEnabled
}

// userBlockedByKyc reports whether the user must complete verification.
// Administrators and root manage the verification system itself and are
// exempt from the gate.
func userBlockedByKyc(userId int, role int) bool {
	if role >= common.RoleAdminUser {
		return false
	}
	return !model.IsUserVerified(userId)
}
