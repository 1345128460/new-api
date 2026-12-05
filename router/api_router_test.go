package router

import (
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// SetApiRouter must build without panicking: KYC user routes and the admin
// list route share the /api/user prefix and a duplicate registration would
// crash the server at startup (gin panics on duplicate paths).
func TestSetApiRouterRegistersVerificationRoutesWithoutConflict(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()

	require.NotPanics(t, func() { SetApiRouter(router) })

	paths := map[string]bool{}
	for _, route := range router.Routes() {
		paths[route.Method+" "+route.Path] = true
	}

	assert.True(t, paths["POST /api/user/verification/start"])
	assert.True(t, paths["GET /api/user/verification/status"])
	assert.True(t, paths["GET /api/user/verification"])
	assert.True(t, paths["GET /api/user/verification/list"])
}
