package handler

import (
	"errors"
	"mime/multipart"
	"net/http"

	cons "zhiye/server/internal/constant"
	"zhiye/server/internal/dto"
	"zhiye/server/internal/logger"
	"zhiye/server/internal/service"

	"github.com/gin-gonic/gin"
)

type ArticlesHandler struct {
	s *service.ArticlesService
}

func NewArticlesHandler(s *service.ArticlesService) *ArticlesHandler {
	return &ArticlesHandler{
		s: s,
	}
}

// 获取文章内容以及相关信息
func (h *ArticlesHandler) GetArticleContent(c *gin.Context) {
	article_id := c.Query("id")

	nodes, err := h.s.FindArticleContent(c.Request.Context(), article_id)
	if err != nil {
		if errors.Is(err, service.ErrNotPublished) {
			c.JSON(http.StatusForbidden, dto.Fail(cons.Forbidden, "无权获取该文章"))
			return
		}
		// 文章不存在是正常的查询结果，不写错误日志。
		if errors.Is(err, service.ErrArticleNotFound) {
			c.JSON(http.StatusNotFound, dto.Fail(cons.NotFound, "文章不存在"))
			return
		}
		if errors.Is(err, service.ErrPrivateParent) {
			c.JSON(http.StatusForbidden, dto.Fail(cons.Forbidden, "无权限"))
			return
		}
		logger.FromContext(c.Request.Context()).Error("查询文章内容失败", "type", "business", "error", err)
		c.JSON(http.StatusInternalServerError, dto.Fail(cons.InternalError, "文章查找失败"))
		return
	}

	// 业务成功码统一用 0，和登录接口保持一致
	c.JSON(http.StatusOK, dto.SuccessWithData(0, "查找成功", nodes))
}

// 返回文章列表，不查询文件夹资源。
func (h *ArticlesHandler) GetArticlesByFolderID(c *gin.Context) {
	articles, err := h.s.GetArticlesByFolderID(c.Request.Context(), c.Query("folder_id"))
	if err != nil {
		if errors.Is(err, service.ErrInvalidDirectoryID) {
			c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "目录标识不能为空"))
			return
		}
		if errors.Is(err, service.ErrPrivateParent) {
			c.JSON(http.StatusForbidden, dto.Fail(cons.Forbidden, "无权限"))
			return
		}
		logger.FromContext(c.Request.Context()).Error("查询文章列表失败", "type", "business", "error", err)
		c.JSON(http.StatusInternalServerError, dto.Fail(cons.InternalError, "文章列表查找失败"))
		return
	}
	c.JSON(http.StatusOK, dto.SuccessWithData(0, "查找成功", articles))
}

// CreateArticle 只创建文章，旧的 type 字段会在绑定时被拒绝。
func (h *ArticlesHandler) CreateArticle(c *gin.Context) {
	var req dto.CreateArticleReq
	if err := bindCreateRequest(c, &req); err != nil {
		c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "文章创建参数非法"))
		return
	}

	res, err := h.s.CreateArticle(c.Request.Context(), req.FolderID)
	if err != nil {
		if errors.Is(err, service.ErrInvalidDirectoryID) {
			c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "目录标识不能为空"))
			return
		}
		logger.FromContext(c.Request.Context()).Error("创建文章失败", "type", "business", "error", err)
		c.JSON(http.StatusInternalServerError, dto.Fail(cons.InternalError, "创建文章失败"))
		return
	}
	c.JSON(http.StatusOK, dto.SuccessWithData(0, "success", res))
}

// 重命名文章标题
func (h *ArticlesHandler) RenameArticle(c *gin.Context) {
	var req dto.RenameArticleReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "重命名参数非法"))
		return
	}

	res, err := h.s.RenameArticle(c.Request.Context(), req.ID, req.Title)
	if err != nil {
		switch {
		// 标识缺失和名称非法都属于请求参数问题。
		case errors.Is(err, service.ErrInvalidResourceID), errors.Is(err, service.ErrInvalidName):
			c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "名称不能为空或过长"))
		case errors.Is(err, service.ErrArticleNotFound):
			c.JSON(http.StatusNotFound, dto.Fail(cons.NotFound, "文章不存在"))
		default:
			logger.FromContext(c.Request.Context()).Error("重命名文章失败", "type", "business", "error", err)
			c.JSON(http.StatusInternalServerError, dto.Fail(cons.InternalError, "重命名失败"))
		}
		return
	}
	c.JSON(http.StatusOK, dto.SuccessWithData(0, "success", res))
}

// 更新文章内容
func (h *ArticlesHandler) UpdateArticle(c *gin.Context) {
	var req dto.UpdateArticleReq
	// 在表单解析前限制总请求大小，大图片暂存磁盘，退出时清理临时文件。
	parseErr := c.Request.ParseMultipartForm(cons.MultipartMemoryBytes)
	if c.Request.MultipartForm != nil {
		defer c.Request.MultipartForm.RemoveAll()
	}
	if parseErr != nil {
		c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "无法处理上传表单"))
		return
	}

	// 这里先绑基础数据
	err := c.ShouldBind(&req)
	if err != nil {
		c.JSON(400, dto.Fail(-1, "绑定失败"))
		return
	}

	// 手动绑图片数据
	form, err := c.MultipartForm()
	if err != nil {
		c.JSON(400, dto.Fail(-1, "无法处理图片数据"))
		return
	}
	req.Images = make(map[string]*multipart.FileHeader, len(form.File))
	// 统计原始文件数量，重复字段也不能绕过数量限制或被静默丢弃。
	for url, headers := range form.File {
		if len(headers) > 1 {
			c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "同一字段不能重复上传"))
			return
		}
		if len(headers) == 0 {
			continue
		}
		req.Images[url] = headers[0]
	}

	res, err := h.s.UpdateArticle(c.Request.Context(), req.ID, req.Content, req.Status, req.Images)
	if err != nil {
		if errors.Is(err, service.ErrArticleValidation) {
			// 只返回业务提示，图片解析等底层异常不直接暴露给客户端。
			message := service.ErrArticleValidation.Error()
			for _, validationError := range []error{
				service.ErrArticleInvalidID, service.ErrArticleEmptyImage,
				service.ErrArticleImageTooLarge, service.ErrArticleUnsupportedImage,
				service.ErrArticleCorruptImage,
			} {
				if errors.Is(err, validationError) {
					message = validationError.Error()
					break
				}
			}
			c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, message))
		} else if errors.Is(err, service.ErrArticleNotFound) {
			c.JSON(http.StatusNotFound, dto.Fail(cons.NotFound, "文章不存在"))
		} else {
			logger.FromContext(c.Request.Context()).Error("保存文章失败", "type", "business", "error", err)
			c.JSON(http.StatusInternalServerError, dto.Fail(cons.InternalError, "更新失败"))
		}
		return
	}
	c.JSON(http.StatusOK, dto.SuccessWithData(0, "success", res))
}

// UploadArticleVideo 接收单条视频文件并直接上传到 R2，返回公开 CDN 地址。
func (h *ArticlesHandler) UploadArticleVideo(c *gin.Context) {
	// 为 multipart 边界和表单字段预留 2MB 冗余，超过上限时尽早截断读取。
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, cons.MaxVideoBytes+(2<<20))

	parseErr := c.Request.ParseMultipartForm(cons.MultipartMemoryBytes)
	if c.Request.MultipartForm != nil {
		defer c.Request.MultipartForm.RemoveAll()
	}
	if parseErr != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(parseErr, &maxBytesErr) {
			c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, service.ErrArticleVideoTooLarge.Error()))
			return
		}
		c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "无法处理视频上传表单"))
		return
	}

	articleID := c.PostForm("article_id")
	header, err := c.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "请选择要上传的视频文件"))
		return
	}

	res, err := h.s.UploadArticleVideo(c.Request.Context(), articleID, header)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrArticleValidation):
			message := service.ErrArticleValidation.Error()
			for _, validationError := range []error{
				service.ErrArticleInvalidID,
				service.ErrArticleEmptyVideo,
				service.ErrArticleVideoTooLarge,
				service.ErrArticleUnsupportedVideo,
			} {
				if errors.Is(err, validationError) {
					message = validationError.Error()
					break
				}
			}
			c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, message))
		case errors.Is(err, service.ErrArticleNotFound):
			c.JSON(http.StatusNotFound, dto.Fail(cons.NotFound, "文章不存在"))
		case errors.Is(err, service.ErrR2NotConfigured):
			c.JSON(http.StatusInternalServerError, dto.Fail(cons.InternalError, "视频存储服务未配置"))
		default:
			logger.FromContext(c.Request.Context()).Error("上传文章视频失败", "type", "business", "error", err)
			c.JSON(http.StatusInternalServerError, dto.Fail(cons.InternalError, "视频上传失败"))
		}
		return
	}

	c.JSON(http.StatusOK, dto.SuccessWithData(0, "success", res))
}

// Delete 文章删除
func (h *ArticlesHandler) Delete(c *gin.Context) {
	id := c.Param("id")
	if err := h.s.DeleteArticle(c.Request.Context(), id); err != nil {
		switch {
		// 标识缺失属于请求参数问题。
		case errors.Is(err, service.ErrInvalidResourceID):
			c.JSON(http.StatusBadRequest, dto.Fail(cons.BindError, "文章标识不能为空"))
		case errors.Is(err, service.ErrArticleNotFound):
			c.JSON(http.StatusNotFound, dto.Fail(cons.NotFound, "文章不存在"))
		default:
			logger.FromContext(c.Request.Context()).Error("删除文章失败", "type", "business", "error", err)
			c.JSON(http.StatusInternalServerError, dto.Fail(cons.InternalError, "删除失败"))
		}
		return
	}
	// 删除成功按统一响应格式返回
	c.JSON(http.StatusOK, dto.SuccessWithData(0, "success", nil))
}
