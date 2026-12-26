package config

import "testing"

// 管理员配置只在启动时读取，允许留空并清除填写时的首尾空白。
func TestAdminOpenIDConfig(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("MYSQL_DSN", "test-dsn")
	t.Setenv("WECHAT_CALLBACK_TOKEN", "test-token")
	t.Setenv("JWT_SECRET", "test-secret")
	for _, tt := range []struct{ value, want string }{{"", ""}, {"  Owner-openid  ", "Owner-openid"}} {
		t.Setenv("ADMIN_OPENID", tt.value)
		cfg, err := Load()
		if err != nil || cfg.AdminOpenID != tt.want {
			t.Fatalf("管理员配置不正确: %q, %v", cfg.AdminOpenID, err)
		}
	}
}

func TestLoadRequiresJWTSecret(t *testing.T) {
	// 使用临时目录，避免测试读取真实 .env 后把缺失配置补齐。
	t.Chdir(t.TempDir())
	t.Setenv("MYSQL_DSN", "test-dsn")
	t.Setenv("WECHAT_CALLBACK_TOKEN", "test-token")
	for _, secret := range []string{"", "   ", "test-secret"} {
		t.Setenv("JWT_SECRET", secret)
		_, err := Load()
		if secret == "test-secret" {
			if err != nil {
				t.Fatalf("配置齐全仍然失败: %v", err)
			}
		} else if err == nil || err.Error() != "缺少 JWT_SECRET 配置" {
			t.Fatalf("缺少密钥时应阻止启动，实际错误: %v", err)
		}
	}
}

// 生产默认启用 Secure，本地可关闭，非法配置必须阻止启动。
func TestCookieSecureConfig(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("MYSQL_DSN", "test-dsn")
	t.Setenv("WECHAT_CALLBACK_TOKEN", "test-token")
	t.Setenv("JWT_SECRET", "test-secret")
	for _, tt := range []struct {
		value   string
		secure  bool
		invalid bool
	}{
		{"", true, false}, {"true", true, false}, {"false", false, false}, {"invalid", false, true},
	} {
		t.Setenv("COOKIE_SECURE", tt.value)
		cfg, err := Load()
		if tt.invalid {
			if err == nil {
				t.Fatal("非法 Cookie 配置未拒绝")
			}
		} else if err != nil || cfg.CookieSecure != tt.secure {
			t.Fatalf("配置 %s 得到 %v, %v", tt.value, cfg.CookieSecure, err)
		}
	}
}

// [跨服务兼容: my-exp <-> mianjing] 验证跨子域 COOKIE_DOMAIN 与 CORS_EXTRA_ORIGINS 解析与非法值校验。
func TestCookieDomainAndCORSExtraOriginsConfig(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("MYSQL_DSN", "test-dsn")
	t.Setenv("WECHAT_CALLBACK_TOKEN", "test-token")
	t.Setenv("JWT_SECRET", "test-secret")

	t.Setenv("COOKIE_DOMAIN", " .swifthire.top ")
	t.Setenv("CORS_EXTRA_ORIGINS", " https://a.swifthire.top , , https://b.swifthire.top ")
	cfg, err := Load()
	if err != nil {
		t.Fatalf("合法共享域配置加载失败: %v", err)
	}
	if cfg.CookieDomain != ".swifthire.top" {
		t.Fatalf("CookieDomain = %q, want .swifthire.top", cfg.CookieDomain)
	}
	if len(cfg.CORSExtraOrigins) != 2 || cfg.CORSExtraOrigins[0] != "https://a.swifthire.top" || cfg.CORSExtraOrigins[1] != "https://b.swifthire.top" {
		t.Fatalf("CORSExtraOrigins = %#v", cfg.CORSExtraOrigins)
	}

	for _, bad := range []string{"https://swifthire.top", "swifthire.top:8080", ".swifthire.top/path", "a b"} {
		t.Setenv("COOKIE_DOMAIN", bad)
		if _, err := Load(); err == nil {
			t.Fatalf("非法 COOKIE_DOMAIN %q 未被拒绝", bad)
		}
	}
}
