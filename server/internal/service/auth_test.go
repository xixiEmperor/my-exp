package service

import (
	"testing"

	"zhiye/server/internal/model"
)

// [跨服务兼容: my-exp <-> mianjing]
// 验证新签发令牌携带 id / name / role 与固定 Issuer("my-exp")，
// 同时验证仅含 id 的旧调用方式（GenerateToken）保持向后兼容。
func TestGenerateTokenForUserAndLegacyCompatibility(t *testing.T) {
	t.Setenv("JWT_SECRET", "shared-sso-test-secret")
	svc := NewAuthService(nil, nil)

	token, err := svc.GenerateTokenForUser(&model.Users{
		ID:   42,
		Name: "知页同学",
		Role: "admin",
	})
	if err != nil {
		t.Fatalf("签发用户令牌失败: %v", err)
	}

	claims, err := VerifyToken(token)
	if err != nil {
		t.Fatalf("验证新令牌失败: %v", err)
	}
	if claims.UserID != 42 || claims.Name != "知页同学" || claims.Role != "admin" || claims.Issuer != "my-exp" {
		t.Fatalf("令牌载荷不符合跨服务契约: %+v", claims)
	}

	legacyToken, err := svc.GenerateToken(7)
	if err != nil {
		t.Fatalf("签发兼容令牌失败: %v", err)
	}
	legacyClaims, err := VerifyToken(legacyToken)
	if err != nil {
		t.Fatalf("验证兼容令牌失败: %v", err)
	}
	if legacyClaims.UserID != 7 || legacyClaims.Name != "" || legacyClaims.Role != "" {
		t.Fatalf("兼容令牌载荷异常: %+v", legacyClaims)
	}
}
