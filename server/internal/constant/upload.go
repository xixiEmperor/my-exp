package constant

// 上传边界集中定义，单张图片最多 10MB，单个视频最多 50MB。
const (
	MaxImageBytes int64 = 10 << 20
	MaxVideoBytes int64 = 50 << 20
	// 为所有图片、正文和表单头预留有界空间，避免无限读取请求。
	MultipartMemoryBytes int64 = 8 << 20
	// 内容不可变的随机 ID 资源（如文章视频）启用 1 年强缓存，提升回访与 CDN 命中率。
	ImmutableCacheControl = "public, max-age=31536000, immutable"
)
