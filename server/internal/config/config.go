package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"

	"zhiye/server/internal/logger"

	"github.com/joho/godotenv"
)

// Config 保存需要传给其他组件的配置；JWT_SECRET 只在启动时校验，不在各层传递。
type Config struct {
	// 日志配置随启动配置一起读取，业务代码不再单独读取环境变量。
	Log                 logger.Config
	Port                string
	MySQLDSN            string
	RedisAddr           string
	RedisPassword       string
	WechatCallbackToken string
	// 首次注册时匹配这个 OpenID 的微信用户创建为管理员，留空则不指定管理员。
	AdminOpenID string
	// 默认启用生产环境的安全 Cookie，本地 HTTP 开发可以显式关闭。
	CookieSecure bool
	// [跨服务兼容: my-exp <-> mianjing]
	// 可选：跨子域共享身份 Cookie 的 Domain 属性。
	// 生产环境设为 ".swifthire.top" 后，blog.swifthire.top、swifthire.top / interview.swifthire.top
	// 以及各自后端与 Next.js SSR 服务端均可直接读取同一个 HttpOnly `token` Cookie 实现轻量 SSO；
	// 本地开发请保持留空（同主机 localhost 跨端口自动共享 Cookie）。
	CookieDomain string
	// [跨服务兼容: my-exp <-> mianjing]
	// 可选：通过环境变量 CORS_EXTRA_ORIGINS 追加的跨域前端来源（逗号分隔），
	// 便于接入新子域或临时联调域名而无需重新编译后端。
	CORSExtraOrigins []string
	// R2 图片存储为可选项，三项都未配置时不启用图片上传。
	R2AccountID  string
	R2APIToken   string
	R2BucketName string
	// 可选：显式指定 demo 源码根目录（如 /var/www/my-exp/source/playground）；留空时自动探测。
	DemoSourceRoot string
}

// Load 在启动时读取一次配置，系统环境变量优先于本地 .env。
func Load() (Config, error) {
	// .env 只方便本地开发；部署时可以直接由运行环境提供配置。
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		return Config{}, fmt.Errorf("读取 .env: %w", err)
	}
	cfg := Config{
		CookieSecure:        true,
		CookieDomain:        strings.TrimSpace(os.Getenv("COOKIE_DOMAIN")),
		CORSExtraOrigins:    parseCSVEnv(os.Getenv("CORS_EXTRA_ORIGINS")),
		Port:                os.Getenv("PORT"),
		MySQLDSN:            os.Getenv("MYSQL_DSN"),
		RedisAddr:           os.Getenv("REDIS_ADDR"),
		RedisPassword:       os.Getenv("REDIS_PASSWORD"),
		WechatCallbackToken: os.Getenv("WECHAT_CALLBACK_TOKEN"),
		AdminOpenID:         strings.TrimSpace(os.Getenv("ADMIN_OPENID")),
		R2AccountID:         os.Getenv("R2_ACCOUNT_ID"),
		R2APIToken:          os.Getenv("R2_API_TOKEN"),
		R2BucketName:        os.Getenv("R2_BUCKET_NAME"),
		DemoSourceRoot:      strings.TrimSpace(os.Getenv("DEMO_SOURCE_ROOT")),
	}
	// [跨服务兼容: my-exp <-> mianjing]
	// 防止误将完整 URL（含协议、路径、端口或空白）写入 COOKIE_DOMAIN 导致浏览器静默丢弃共享 Cookie。
	if cfg.CookieDomain != "" && strings.ContainsAny(cfg.CookieDomain, " \t\r\n/:") {
		return Config{}, errors.New("COOKIE_DOMAIN 不能包含协议、路径、端口或空白字符（例如填写 .swifthire.top）")
	}
	// 只信任启动配置，不使用客户端可伪造的转发请求头判断 HTTPS。
	if value := os.Getenv("COOKIE_SECURE"); value != "" {
		secure, err := strconv.ParseBool(value)
		if err != nil {
			return Config{}, errors.New("COOKIE_SECURE 必须为 true 或 false")
		}
		cfg.CookieSecure = secure
	}
	// 地址和端口可以有开发默认值，数据库密码与微信令牌必须显式提供。
	if cfg.Port == "" {
		cfg.Port = "8080"
	}
	if cfg.RedisAddr == "" {
		cfg.RedisAddr = "127.0.0.1:6379"
	}
	if cfg.MySQLDSN == "" {
		return Config{}, errors.New("缺少 MYSQL_DSN 配置")
	}
	if cfg.WechatCallbackToken == "" {
		return Config{}, errors.New("缺少 WECHAT_CALLBACK_TOKEN 配置")
	}
	// 在连接数据库和启动 HTTP 服务前检查密钥，避免收到登录请求才发现配置缺失。
	if strings.TrimSpace(os.Getenv("JWT_SECRET")) == "" {
		return Config{}, errors.New("缺少 JWT_SECRET 配置")
	}
	var err error
	cfg.Log, err = loadLogConfig()
	if err != nil {
		return Config{}, err
	}
	return cfg, nil
}

// parseCSVEnv 解析逗号分隔的环境变量列表，自动去除首尾空白并忽略空项。
func parseCSVEnv(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	result := make([]string, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed != "" {
			result = append(result, trimmed)
		}
	}
	if len(result) == 0 {
		return nil
	}
	return result
}
