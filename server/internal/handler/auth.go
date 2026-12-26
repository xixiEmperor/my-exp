package handler

import (
	"context"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	cons "zhiye/server/internal/constant"
	"zhiye/server/internal/dto"
	"zhiye/server/internal/logger"
	"zhiye/server/internal/model"
	"zhiye/server/internal/service"

	"github.com/gin-gonic/gin"
)

type AuthHandler struct {
	// 依赖不对外暴露，避免请求处理过程中被外部随意替换。
	authService   authService
	callbackToken string
	cookieSecure  bool
	// [跨服务兼容: my-exp <-> mianjing]
	// 同主域共享 Cookie 作用域（生产配置 ".swifthire.top"，本地留空表示 host-only）。
	cookieDomain string
}

// 接口由使用方定义，只列出 handler 需要的方法，测试时可以模拟服务故障。
type authService interface {
	GenerateVerificationCode(context.Context, string) (*dto.VerifyBody, error)
	Login(context.Context, string, string) (*service.LoginResult, error)
}

func NewAuthHandler(s authService, callbackToken string, cookieSecure bool, cookieDomain string) *AuthHandler {
	return &AuthHandler{
		authService:   s,
		callbackToken: callbackToken,
		cookieSecure:  cookieSecure,
		cookieDomain:  strings.TrimSpace(cookieDomain),
	}
}

func (a *AuthHandler) GetWechatCallback(c *gin.Context) {
	token := a.callbackToken
	// 临时诊断：确认请求到达这个 Go 服务
	c.Header("X-Debug-Origin", "wechat-demo")
	logger.FromContext(c.Request.Context()).Debug("收到公众号 GET 回调", "type", "business")

	if !validSignature(c, token) {
		c.Status(http.StatusForbidden)
		return
	}

	echostr := c.Query("echostr")
	if echostr == "" {
		c.Status(http.StatusBadRequest)
		return
	}

	c.Data(
		http.StatusOK,
		"text/plain; charset=utf-8",
		[]byte(echostr),
	)
}

func (a *AuthHandler) PostWechatCallback(c *gin.Context) {
	// 这里类似 nodejs 里面的 dotenv，可以读取环境变量
	// .env 已由 config.Load 在启动时读取，这里直接使用注入的配置。
	token := a.callbackToken

	// 校验微信的请求，如果不通过，直接拒绝请求
	if !validSignature(c, token) {
		c.Status(http.StatusForbidden)
		return
	}

	// 声明一个变量用于接收微信请求的请求体
	var msg dto.IncomingMessage

	err := c.ShouldBindXML(&msg)
	if err != nil {
		c.Status(http.StatusBadRequest)
		return
	}

	// 非文本消息和事件，暂时不回复
	if msg.MsgType != "text" {
		c.String(http.StatusOK, "success")
		return
	}

	// 拒绝缺失收发件人的消息，避免创建空的用户索引。
	if msg.FromUserName == "" || msg.ToUserName == "" {
		c.Status(http.StatusBadRequest)
		return
	}
	// 使用请求的标准上下文，让下游操作可以响应 HTTP 请求取消。
	credentials, err := a.authService.GenerateVerificationCode(c.Request.Context(), msg.FromUserName)
	if err != nil {
		// 如果是验证码未过期的错误，直接静默返回就好，不需要回复多余内容
		if errors.Is(err, service.ErrCodeActive) {
			c.Status(http.StatusOK)
			return
		}

		// 基础设施故障返回 500，具体原因只记录在服务端。
		logger.FromContext(c.Request.Context()).Error("生成验证码失败", "type", "business", "error", err)
		c.Status(http.StatusInternalServerError)
		return
	}

	content := fmt.Sprintf("loginId为:%s,\n验证码为:%s，5分钟内有效", credentials.LoginId, credentials.Code)

	reply := dto.TextReply{
		// 收件人和发件人需要与收到的消息互换
		ToUserName:   msg.FromUserName,
		FromUserName: msg.ToUserName,
		CreateTime:   time.Now().Unix(),
		MsgType:      "text",
		Content:      content,
	}

	c.XML(http.StatusOK, reply)
}

func (a *AuthHandler) Verify(c *gin.Context) {
	var body dto.VerifyBody

	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "登录id或验证码有误"))
		return
	}
	// 临时登录标识只允许生成器使用的字符，避免任意 Redis 键输入。
	if strings.Trim(body.LoginId, "23456789ABCDEFGHJKMNPQRSTUVWXYZ") != "" {
		c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "登录id有误"))
		return
	}

	// service 完成验证码验证和令牌签发，handler 只处理 HTTP 输入输出。
	result, err := a.authService.Login(c.Request.Context(), body.LoginId, body.Code)
	if err != nil {
		// 业务错误按各自的语义回给前端，前端才能给出对应的提示。
		switch {
		case errors.Is(err, service.ErrInvalidCode):
			c.JSON(http.StatusBadRequest, dto.Fail(cons.InvalidCode, "验证码无效或已过期"))
		case errors.Is(err, service.ErrWrongCode):
			c.JSON(http.StatusBadRequest, dto.Fail(cons.WrongCode, "验证码有误，请重新输入"))
		case errors.Is(err, service.ErrRateLimit):
			c.JSON(http.StatusTooManyRequests, dto.Fail(cons.RateLimit, "尝试过于频繁，请稍后再试"))
		default:
			// 任何未预期的错误都必须结束请求，不能继续落入成功分支。
			logger.FromContext(c.Request.Context()).Error("登录失败", "type", "business", "error", err)
			c.JSON(http.StatusInternalServerError, dto.Fail(cons.InternalError, "服务暂时不可用"))
		}
		return
	}

	// 先完成序列化，再写两个 Cookie，避免准备资料失败时只写入 token。
	info := dto.UserInfo{
		ID:   strconv.FormatUint(result.User.ID, 10),
		Name: result.User.Name,
		Role: result.User.Role,
	}
	// URL 编码保证中文、空格和引号可以安全放进 Cookie，前端用 decodeURIComponent 还原。
	maxAge := int(service.TokenTTL / time.Second)
	secure := a.cookieSecure || c.Request.TLS != nil
	// [跨服务兼容: my-exp <-> mianjing]
	// Cookie 名固定为 "token"，与 my-exp 既有线上用户及 mianjing 后端 SSO 中间件保持一致。
	// 生产配置 COOKIE_DOMAIN=.swifthire.top 后，blog.swifthire.top、swifthire.top / interview.swifthire.top
	// 及其 API 后端和 Next.js SSR 服务端都能自动携带/读取该 HttpOnly Cookie；
	// 本地留空时退化为 host-only（localhost 跨端口仍可互通，注意前后端统一用 localhost 勿混用 127.0.0.1）。
	// SameSite=Lax 兼顾顶层导航携带与基础 CSRF 防护。
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     "token",
		Value:    result.Token,
		Path:     "/",
		Domain:   a.cookieDomain,
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})
	// 用户资料通过响应体交给前端，Cookie 只保存不可读的身份令牌。
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, dto.SuccessWithData(0, "登录成功", info))
}

// CurrentUser 将鉴权中间件取得的用户转换成公开响应，不暴露内部身份字段。
func (a *AuthHandler) CurrentUser(c *gin.Context) {
	user, ok := c.Request.Context().Value(cons.CtxUserInfo).(*model.Users)
	if !ok || user == nil {
		c.JSON(http.StatusUnauthorized, dto.Fail(cons.WithoutToken, "缺少身份信息"))
		return
	}

	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, dto.SuccessWithData(0, "查询成功", dto.UserInfo{
		ID:   strconv.FormatUint(user.ID, 10),
		Name: user.Name,
		Role: user.Role,
	}))
}

func (a *AuthHandler) Logout(c *gin.Context) {
	secure := a.cookieSecure || c.Request.TLS != nil

	// 删除主作用域 Cookie（含跨子域共享域或本地 host-only 域）
	c.SetCookieData(&http.Cookie{
		Name:     "token",
		Value:    "",
		Path:     "/",
		Domain:   a.cookieDomain,
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})
	// [跨服务兼容: my-exp <-> mianjing]
	// 启用跨子域 Domain（如 .swifthire.top）后，早期版本在 api.swifthire.top 下种过的
	// host-only（Domain=""）历史 token Cookie 仍可能残留在老用户浏览器中。
	// 这里额外补发一条 host-only 清除头，避免退出登录后出现旧 Cookie 兜底导致“退不掉”的幽灵态。
	if a.cookieDomain != "" {
		c.SetCookieData(&http.Cookie{
			Name:     "token",
			Value:    "",
			Path:     "/",
			MaxAge:   -1,
			HttpOnly: true,
			Secure:   secure,
			SameSite: http.SameSiteLaxMode,
		})
	}
	c.SetCookieData(&http.Cookie{
		Name:     "userinfo",
		Value:    "",
		Path:     "/",
		Domain:   a.cookieDomain,
		MaxAge:   -1,
		HttpOnly: false,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})

	c.JSON(http.StatusOK, dto.Success(0))
}

// 明文模式下，验证微信请求的签名
func validSignature(c *gin.Context, token string) bool {
	signature := c.Query("signature")
	timestamp := c.Query("timestamp")
	nonce := c.Query("nonce")

	// 空令牌也必须拒绝，避免配置缺失时仍接受可以被伪造的签名。
	if token == "" || signature == "" || timestamp == "" || nonce == "" {
		return false
	}

	parts := []string{token, timestamp, nonce}
	sort.Strings(parts)

	sum := sha1.Sum([]byte(strings.Join(parts, "")))
	expected := hex.EncodeToString(sum[:])

	return subtle.ConstantTimeCompare(
		[]byte(expected),
		[]byte(signature),
	) == 1
}
