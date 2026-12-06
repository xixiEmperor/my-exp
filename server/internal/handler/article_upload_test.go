package handler

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"zhiye/server/internal/service"
)

// 没有数据库或图片依赖，非法上传必须在进入业务操作前被拒绝。
func TestRejectInvalidArticleUpload(t *testing.T) {
	for _, tt := range []struct {
		name      string
		files     int
		duplicate bool
		status    int
	}{
		{"同字段多个文件", 2, true, http.StatusBadRequest},
		{"伪造图片", 1, false, http.StatusBadRequest},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var body bytes.Buffer
			w := multipart.NewWriter(&body)
			w.WriteField("id", "article")
			w.WriteField("content", "正文")
			w.WriteField("status", "draft")
			for i := 0; i < tt.files; i++ {
				name := strings.Repeat("a", i+1)
				if tt.duplicate {
					name = "image"
				}
				part, err := w.CreateFormFile(name, "image.png")
				if err != nil {
					t.Fatal(err)
				}
				part.Write([]byte("<html>fake image</html>"))
			}
			w.Close()
			r := gin.New()
			r.POST("/update", NewArticlesHandler(service.NewArticlesService(nil, nil, nil)).UpdateArticle)
			req := httptest.NewRequest(http.MethodPost, "/update", &body)
			req.Header.Set("Content-Type", w.FormDataContentType())
			response := httptest.NewRecorder()
			r.ServeHTTP(response, req)
			if response.Code != tt.status {
				t.Fatalf("状态=%d，期望=%d: %s", response.Code, tt.status, response.Body.String())
			}
		})
	}
}

func TestRejectInvalidArticleVideoUpload(t *testing.T) {
	for _, tt := range []struct {
		name      string
		articleID string
		withFile  bool
		content   []byte
		status    int
	}{
		{"缺少文章标识", "", true, []byte{0, 0, 0, 0x18, 'f', 't', 'y', 'p', 'm', 'p', '4', '2'}, http.StatusBadRequest},
		{"非法文章标识", "../bad", true, []byte{0, 0, 0, 0x18, 'f', 't', 'y', 'p', 'm', 'p', '4', '2'}, http.StatusBadRequest},
		{"缺少视频文件", "article", false, nil, http.StatusBadRequest},
		{"伪造视频内容", "article", true, []byte("<html>fake video</html>"), http.StatusBadRequest},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var body bytes.Buffer
			w := multipart.NewWriter(&body)
			if tt.articleID != "" {
				_ = w.WriteField("article_id", tt.articleID)
			}
			if tt.withFile {
				part, err := w.CreateFormFile("file", "demo.mp4")
				if err != nil {
					t.Fatal(err)
				}
				_, _ = part.Write(tt.content)
			}
			_ = w.Close()

			r := gin.New()
			r.POST("/video", NewArticlesHandler(service.NewArticlesService(nil, nil, nil)).UploadArticleVideo)
			req := httptest.NewRequest(http.MethodPost, "/video", &body)
			req.Header.Set("Content-Type", w.FormDataContentType())
			response := httptest.NewRecorder()
			r.ServeHTTP(response, req)
			if response.Code != tt.status {
				t.Fatalf("状态=%d，期望=%d: %s", response.Code, tt.status, response.Body.String())
			}
		})
	}
}
