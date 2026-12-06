package utils

import (
	"errors"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"mime/multipart"
	"net/http"

	cons "zhiye/server/internal/constant"

	_ "golang.org/x/image/webp"
)

// ArticleValidationIssue 只描述校验结果，业务错误和对外提示由 service 决定。
type ArticleValidationIssue int

const (
	ArticleValid ArticleValidationIssue = iota
	ArticleInvalidID
	ArticleEmptyImage
	ArticleImageTooLarge
	ArticleUnsupportedImage
	ArticleCorruptImage
	ArticleImageOpenFailed
	ArticleImageReadFailed
	ArticleEmptyVideo
	ArticleVideoTooLarge
	ArticleUnsupportedVideo
	ArticleVideoOpenFailed
	ArticleVideoReadFailed
)

// validateArticleUpdate 在任何上传和写库前检查整批输入，避免部分文件先上传。
// 不访问业务依赖，只返回校验结果和底层读取异常。
func ValidateArticleUpdate(
	id string,
	images map[string]*multipart.FileHeader,
) (ArticleValidationIssue, error) {
	if id == "" {
		return ArticleInvalidID, nil
	}
	for _, header := range images {
		if header == nil || header.Size <= 0 {
			return ArticleEmptyImage, nil
		}
		if header.Size > cons.MaxImageBytes {
			return ArticleImageTooLarge, nil
		}
		file, err := header.Open()
		if err != nil {
			return ArticleImageOpenFailed, err
		}
		_, issue, err := ImageContentType(file)
		file.Close()
		if issue != ArticleValid {
			return issue, err
		}
	}
	return ArticleValid, nil
}

// imageContentType 根据文件签名与可解码的图片头判断类型，不信任文件名或请求 MIME。
// ImageContentType 接收标准读取接口，可供不同上传流程复用。
func ImageContentType(file io.ReadSeeker) (string, ArticleValidationIssue, error) {
	var prefix [512]byte
	n, err := io.ReadFull(file, prefix[:])
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return "", ArticleImageReadFailed, err
	}
	mime := http.DetectContentType(prefix[:n])
	switch mime {
	case "image/jpeg", "image/png", "image/gif", "image/webp":
	default:
		return "", ArticleUnsupportedImage, nil
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return "", ArticleImageReadFailed, err
	}
	if _, _, err := image.DecodeConfig(file); err != nil {
		return "", ArticleCorruptImage, err
	}
	// 检查后恢复流位置，后续上传必须包含完整文件内容。
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return "", ArticleImageReadFailed, err
	}
	return mime, ArticleValid, nil
}

// isMP4Signature 识别 ISO BMFF 容器中的常见 MP4 品牌，避免部分合规 MP4 被通用嗅探判成二进制流。
func isMP4Signature(prefix []byte) bool {
	if len(prefix) < 12 || string(prefix[4:8]) != "ftyp" {
		return false
	}
	switch string(prefix[8:12]) {
	case "isom", "iso2", "iso3", "iso4", "iso5", "iso6",
		"mp41", "mp42", "avc1", "M4V ", "MSNV", "dash", "hev1", "hvc1":
		return true
	default:
		return false
	}
}

// VideoContentType 根据文件头签名判断视频类型并返回标准 MIME 与扩展名，不信任文件名或请求头。
func VideoContentType(file io.ReadSeeker) (string, string, ArticleValidationIssue, error) {
	var prefix [512]byte
	n, err := io.ReadFull(file, prefix[:])
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return "", "", ArticleVideoReadFailed, err
	}
	sample := prefix[:n]
	mime := http.DetectContentType(sample)

	var contentType, ext string
	switch {
	case mime == "video/mp4" || isMP4Signature(sample):
		contentType, ext = "video/mp4", "mp4"
	case mime == "video/webm":
		contentType, ext = "video/webm", "webm"
	default:
		return "", "", ArticleUnsupportedVideo, nil
	}

	// 检查后恢复流位置，后续上传必须包含完整文件内容。
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return "", "", ArticleVideoReadFailed, err
	}
	return contentType, ext, ArticleValid, nil
}
