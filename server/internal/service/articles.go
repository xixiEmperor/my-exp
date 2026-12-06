package service

import (
	"context"
	"errors"
	"fmt"
	"mime/multipart"
	"slices"
	"strings"
	"sync"

	cons "zhiye/server/internal/constant"
	"zhiye/server/internal/dto"
	"zhiye/server/internal/logger"
	"zhiye/server/internal/model"
	"zhiye/server/internal/repository"
	"zhiye/server/internal/utils"

	"github.com/cloudflare/cloudflare-go/v7/option"
	gonanoid "github.com/matoous/go-nanoid/v2"
)

type ArticlesService struct {
	artiRepo  *repository.ArticlesRepo
	r2Svc     *R2Service
	folderSvc *FoldersService
}

func NewArticlesService(
	artiRepo *repository.ArticlesRepo,
	r2Svc *R2Service,
	folderSvc *FoldersService,
) *ArticlesService {
	return &ArticlesService{
		artiRepo:  artiRepo,
		r2Svc:     r2Svc,
		folderSvc: folderSvc,
	}
}

// articleNotFound 把仓储层的资源不存在转换成业务错误，保留底层哨兵便于日志排查。
func articleNotFound(err error) error {
	if errors.Is(err, repository.ErrArticleNotFound) {
		return fmt.Errorf("%w: %w", ErrArticleNotFound, err)
	}
	return err
}

// GetArticlesByFolderID 只查询文章，草稿权限由业务层决定。
func (s *ArticlesService) GetArticlesByFolderID(c context.Context, id string) (dto.GetArticlesByFolderIDResp, error) {
	parentID, err := normalizeDirectoryID(id)
	if err != nil {
		return nil, err
	}
	// 找之前需要判断用户角色，直接从上下文中获取用户信息
	userInfo, ok := c.Value(cons.CtxUserInfo).(*model.Users)
	// 如果未登录或用户角色不为管理员，则不返回草稿文章，且需拦截非公开目录
	withoutDraft := !ok || userInfo == nil || userInfo.Role != "admin"
	if withoutDraft {
		isPrivate, err := s.folderSvc.FindPrivateParent(c, parentID)
		if err != nil {
			return nil, err
		}
		if isPrivate {
			return nil, ErrPrivateParent
		}
	}
	return s.artiRepo.FindArticlesByFolderID(c, parentID, withoutDraft)
}

// 根据 id 查找文章相关信息，需要处理登录和未登录两种情况返回的信息
func (s *ArticlesService) FindArticleContent(c context.Context, article_id string) (model.ArticleContent, error) {
	user_info, ok := c.Value(cons.CtxUserInfo).(*model.Users)

	// 如果 context 中没有 user_info，说明没登录，则需要返回 preview 部分
	if !ok || user_info == nil {
		preview, err := s.artiRepo.FindArticlePreviewByID(c, article_id)
		if err != nil {
			return model.ArticlesPreview{}, articleNotFound(err)
		}
		// 非管理员需要先检查自己的祖先文件夹是否有私密文件夹，同时拿到祖先链路供前端展开目录树
		folderPath, isPrivate, err := s.folderSvc.FindAncestorChain(c, preview.FolderID)
		if err != nil {
			return nil, err
		}
		if isPrivate {
			return nil, ErrPrivateParent
		}
		if preview.Status == "draft" {
			return model.ArticlesPreview{}, ErrNotPublished
		}

		// 游客只有预览内容，这里统一塞进 content 字段，前端不用区分两种返回结构
		content := ""
		if preview.Preview != nil {
			// 只有文章本身包含分隔符时才向游客追加登录提示，没有分隔符的文章直接展示完整预览正文。
			hasSeparator := strings.Contains(preview.Content, cons.SplitFlag) ||
				strings.Contains(*preview.Preview, cons.SplitFlag)
			if hasSeparator {
				// 兼容旧预览字段未正确切割的情况，避免重复标记或暴露完整正文。
				visible, _, _ := strings.Cut(*preview.Preview, cons.SplitFlag)
				content = visible + "\n" + cons.SplitFlag + "\n"
			} else {
				content = *preview.Preview
			}
		}

		// 游客通过草稿权限检查后，读取预览也计入一次阅读。
		if err := s.artiRepo.IncrementArticleViews(c, article_id); err != nil {
			return model.ArticlesDetail{}, articleNotFound(err)
		}
		preview.Views++

		return model.ArticlesDetail{
			ArticlesBasis: preview.ArticlesBasis,
			Content:       content,
			FolderPath:    folderPath,
		}, nil
	}

	// 这里查找到带有分隔符的基础内容
	detail, err := s.artiRepo.FindArticleContentByID(c, article_id)
	if err != nil {
		return model.ArticlesDetail{}, articleNotFound(err)
	}

	folderPath, isPrivate, err := s.folderSvc.FindAncestorChain(c, detail.FolderID)
	if err != nil {
		return nil, err
	}
	detail.FolderPath = folderPath

	// 如果是非管理员，这里需要把分隔符消除后再返回内容
	if user_info.Role != "admin" {
		// 非管理员需要先检查自己的祖先文件夹是否有私密文件夹，如果有则拒绝请求
		if isPrivate {
			return nil, ErrPrivateParent
		}
		// 非管理员也无权获取草稿文章
		if detail.Status == "draft" {
			return model.ArticlesPreview{}, ErrNotPublished
		}

		// 直接把分隔符变为空字符串
		detail.Content = strings.ReplaceAll(detail.Content, cons.SplitFlag, "")

		// 非管理员查看已发布文章才增加阅读量
		if err := s.artiRepo.IncrementArticleViews(c, article_id); err != nil {
			return model.ArticlesDetail{}, articleNotFound(err)
		}
		detail.Views++
	}

	return detail, nil
}

// 创建文章
func (s *ArticlesService) CreateArticle(c context.Context, folder_id string) (model.Articles, error) {
	// 根目录在数据库中使用 NULL，与查询同级文章时的规则保持一致。
	// 创建前先校验目录，根目录只在这里转换成空关联。
	parentID, err := normalizeDirectoryID(folder_id)
	if err != nil {
		return model.Articles{}, err
	}
	// 为新文章生成21位nanoid
	id, err := gonanoid.New()
	if err != nil {
		return model.Articles{}, err
	}

	// 检查同一目录下的所有文章，草稿也需要参与名称去重。
	articles, err := s.artiRepo.FindArticlesByFolderID(c, parentID, false)
	if err != nil {
		return model.Articles{}, err
	}
	names := make([]string, 0, len(articles))
	for _, article := range articles {
		names = append(names, article.Title)
	}
	title := utils.UniqueName("新建文件", names)
	sortOrder, err := s.artiRepo.NextArticleSortOrder(c, parentID)
	if err != nil {
		return model.Articles{}, err
	}

	// 创建文章实体
	newArticle := model.Articles{
		SortOrder: sortOrder,
		ArticlesBasis: model.ArticlesBasis{
			ID:       id,
			FolderID: parentID,
			Status:   "draft",
			Title:    title,
		},
	}

	err = s.artiRepo.CreateArticle(c, &newArticle)
	if err != nil {
		return model.Articles{}, err
	}
	return newArticle, nil
}

// 更新文章内容，并返回更新后的文章详情
func (s *ArticlesService) UpdateArticle(
	c context.Context,
	article_id, content, status string,
	imageData map[string]*multipart.FileHeader,
) (model.ArticlesDetail, error) {
	// 整批输入先通过校验，再执行图片上传和数据库更新。
	issue, validationErr := utils.ValidateArticleUpdate(article_id, imageData)
	if issue != utils.ArticleValid {
		// 业务层转换工具结果，底层异常仍保留在错误链中。
		return model.ArticlesDetail{}, errors.Join(articleValidationErrors[issue], validationErr)
	}
	// 重复分隔符只保留最后一个，和编辑器保持一致。
	if last := strings.LastIndex(content, cons.SplitFlag); last >= 0 {
		content = strings.ReplaceAll(content[:last], cons.SplitFlag, "") + content[last:]
	}
	// 先根据 preview 分割符分割出两部分
	res := strings.Split(content, cons.SplitFlag)

	// 先上传新增图片并算出写库后需要清理的旧图片；上传失败就不更新文章内容了
	deleteURL, err := s.executeImage(c, article_id, content, imageData)
	if err != nil {
		// 文章不存在不能被包装成图片上传失败，保持原错误让 handler 映射 404。
		if errors.Is(err, ErrArticleNotFound) {
			return model.ArticlesDetail{}, err
		}
		// 保留上传失败原因，响应仍使用原来的业务错误提示。
		return model.ArticlesDetail{}, fmt.Errorf("%w: %w", ErrCDNPostFailed, err)
	}

	// 构造要更新的内容的结构体
	options := repository.ArticleUpdate{
		Status:  &status,
		Preview: &res[0],
		Content: &content, // 这里直接存带有分隔符的内容，返回的时候再根据角色决定是否切割
	}

	err = s.artiRepo.UpdateArticle(c, article_id, options)
	if err != nil {
		return model.ArticlesDetail{}, articleNotFound(err)
	}

	// 先取回最新内容再清理旧图片：清理会发起网络请求，不能让它影响本次查询和响应
	article, err := s.artiRepo.FindArticleContentByID(c, article_id)
	if err != nil {
		return model.ArticlesDetail{}, articleNotFound(err)
	}

	// 正文保存成功后才能删除旧图片；删除失败只记日志，不回滚已经保存的内容
	s.cleanupImages(c, article_id, deleteURL)

	return article, nil
}

// UploadArticleVideo 校验并上传单条文章视频到 R2，返回可供正文引用的公开 CDN 地址。
func (s *ArticlesService) UploadArticleVideo(
	c context.Context,
	articleID string,
	header *multipart.FileHeader,
) (dto.UploadArticleVideoResp, error) {
	id := strings.TrimSpace(articleID)
	if id == "" || strings.ContainsAny(id, "/\\?#%\x00\r\n") || id == "." || id == ".." {
		return dto.UploadArticleVideoResp{}, ErrArticleInvalidID
	}
	if header == nil || header.Size <= 0 {
		return dto.UploadArticleVideoResp{}, ErrArticleEmptyVideo
	}
	if header.Size > cons.MaxVideoBytes {
		return dto.UploadArticleVideoResp{}, ErrArticleVideoTooLarge
	}

	file, err := header.Open()
	if err != nil {
		return dto.UploadArticleVideoResp{}, fmt.Errorf("%w: %w", ErrArticleVideoOpenFailed, err)
	}
	defer file.Close()

	contentType, ext, issue, validationErr := utils.VideoContentType(file)
	if issue != utils.ArticleValid {
		return dto.UploadArticleVideoResp{}, errors.Join(articleValidationErrors[issue], validationErr)
	}

	if _, err := s.artiRepo.FindArticleBriefByID(c, id); err != nil {
		return dto.UploadArticleVideoResp{}, articleNotFound(err)
	}
	if s.r2Svc == nil {
		return dto.UploadArticleVideoResp{}, ErrR2NotConfigured
	}

	videoID, err := gonanoid.New()
	if err != nil {
		return dto.UploadArticleVideoResp{}, err
	}
	key := fmt.Sprintf("my-exp/%s/%s.%s", id, videoID, ext)
	if _, err := s.r2Svc.UploadFile(
		c,
		key,
		file,
		contentType,
		option.WithHeader("Cache-Control", cons.ImmutableCacheControl),
	); err != nil {
		return dto.UploadArticleVideoResp{}, fmt.Errorf("%w: 上传 %s: %w", ErrCDNPostFailed, key, err)
	}

	return dto.UploadArticleVideoResp{
		URL: cons.CDN_BASE_URL + "/" + key,
	}, nil
}

// 重命名文章标题，返回实际保存的标题
func (s *ArticlesService) RenameArticle(c context.Context, article_id, title string) (dto.RenameArticleResp, error) {
	// 标识和名称都属于业务参数，放在业务层统一校验。
	articleID := strings.TrimSpace(article_id)
	if articleID == "" {
		return dto.RenameArticleResp{}, ErrInvalidResourceID
	}
	name, err := normalizeResourceName(title)
	if err != nil {
		return dto.RenameArticleResp{}, err
	}

	// 先查到文章所属目录，才能按同级文件做重名检查。
	brief, err := s.artiRepo.FindArticleBriefByID(c, articleID)
	if err != nil {
		if errors.Is(err, repository.ErrArticleNotFound) {
			return dto.RenameArticleResp{}, fmt.Errorf("%w: %s", ErrArticleNotFound, articleID)
		}
		return dto.RenameArticleResp{}, err
	}

	articles, err := s.artiRepo.FindArticlesByFolderID(c, brief.FolderID, false)
	if err != nil {
		return dto.RenameArticleResp{}, err
	}
	// 重名检查要排除文章自己，否则改回原名也会被追加编号。
	names := make([]string, 0, len(articles))
	for _, article := range articles {
		if article.ID != articleID {
			names = append(names, article.Title)
		}
	}
	name = utils.UniqueName(name, names)

	if err := s.artiRepo.RenameArticle(c, articleID, name); err != nil {
		// 查询到更新之间文章可能被删除，这里同样按资源不存在处理。
		if errors.Is(err, repository.ErrArticleNotFound) {
			return dto.RenameArticleResp{}, fmt.Errorf("%w: %s", ErrArticleNotFound, articleID)
		}
		return dto.RenameArticleResp{}, err
	}

	return dto.RenameArticleResp{ID: articleID, Title: name}, nil
}

// DeleteArticle 根据 id 删除文章
func (s *ArticlesService) DeleteArticle(c context.Context, id string) error {
	// 与重命名保持一致，先对传入 id 做基础校验
	id = strings.TrimSpace(id)
	if id == "" {
		return ErrInvalidResourceID
	}

	err := s.artiRepo.DeleteArticle(c, id)
	if errors.Is(err, repository.ErrArticleNotFound) {
		return ErrArticleNotFound
	}
	return err
}

// 图片操作
// executeImage 上传新增图片，并返回写库成功后需要清理的旧图片 URL。
// 上传集合依赖前端是否带了文件，删除集合只比较新旧正文，两者不能混用。
func (s *ArticlesService) executeImage(
	c context.Context,
	articleId, newContent string,
	imageData map[string]*multipart.FileHeader,
) ([]string, error) {
	// 1. 获取旧文章
	old, err := s.artiRepo.FindArticleContentByID(c, articleId)
	if err != nil {
		return nil, articleNotFound(err)
	}

	// 2. 解析新旧文章中包含的CDN URL，并去重，避免同一张图重复上传或重复删除
	oldURL := utils.UniqueURL(utils.ExtractURL(old.Content))
	newURL := utils.UniqueURL(utils.ExtractURL(newContent))
	up := make([]string, 0, len(imageData))

	// 2.1 过滤出正文中不含的url，因为前端不方便根据内容修改去实时删除 indexedDB 中的数据，可能会带上旧的冗余数据
	for key := range imageData {
		if !slices.Contains(newURL, key) || slices.Contains(up, key) {
			continue
		}
		up = append(up, key)
	}

	// 3. 上传集合看前端是否带了文件；删除集合只看正文，不能拿 up 做删除判断
	addURL, _ := utils.Diff(oldURL, up)
	_, delURL := utils.Diff(oldURL, newURL)

	// 4. 启动go协程并发上传新增图片，单个失败不影响其他图片，最后统一返回错误
	if len(addURL) > 0 && s.r2Svc == nil {
		return nil, fmt.Errorf("%w: 图片服务未配置", ErrCDNPostFailed)
	}
	// 每个协程只写自己下标对应的位置，写入区域互不重叠，wg.Wait 之后再统一读取
	errs := make([]error, len(addURL))
	var wg sync.WaitGroup

	// 遍历所有待添加的url
	for i, url := range addURL {
		// 增加一个要等待的协程的数量，并紧接着启动一个协程
		wg.Add(1)
		go func() {
			// 延迟完成，等待下面的 if 中的逻辑执行完了之后才认为这个协程执行完毕
			defer wg.Done()
			if err := s.uploadImage(c, url, imageData[url]); err != nil {
				// 下标唯一，不需要加锁
				errs[i] = err
			}
		}()
	}
	// 阻塞进程，等待所有协程执行完毕，Wait 返回后所有写入对当前协程可见
	wg.Wait()

	// errors.Join 会自动忽略 nil，成功上传的位置不会影响最终结果
	if err := errors.Join(errs...); err != nil {
		return nil, err
	}

	// 5. 旧图片交给写库成功后的 cleanupImages 处理，这里只返回差集
	return delURL, nil
}

// cleanupImages 在正文保存成功后清理不再引用的旧图片。
// 删除属于附带操作，失败只记录日志，不影响已经保存成功的正文。
func (s *ArticlesService) cleanupImages(c context.Context, articleID string, cdnURLs []string) {
	if s.r2Svc == nil || len(cdnURLs) == 0 {
		return
	}

	var wg sync.WaitGroup
	for _, cdnURL := range utils.UniqueURL(cdnURLs) {
		// 这里只需要拿到要删除的图片id，articleId不能删，因为该article下可能还有其他图片
		key := deletableImageKey(articleID, cdnURL)
		if key == "" {
			continue
		}

		// 前端按文件 hash 跨文章复用图片，如果有其他文件使用了这个图片，则不应被删除
		referenced, err := s.artiRepo.ExistsOtherArticleReference(c, articleID, cdnURL)
		if err != nil {
			logger.FromContext(c).Warn("检查图片引用失败，跳过删除", "type", "business", "image_key", key, "error", err)
			continue
		}
		if referenced {
			continue
		}

		wg.Add(1)
		go func() {
			defer wg.Done()
			// 对象已经不存在时按删除成功处理，保证重试幂等
			if err := s.r2Svc.DeleteFile(c, key); err != nil && !errors.Is(err, ErrR2NotFound) {
				logger.FromContext(c).Warn("删除旧图片失败", "type", "business", "image_key", key, "error", err)
			}
		}()
	}
	wg.Wait()
}

// uploadImage 把前端随表单带回来的图片按 CDN URL 反解出对象路径后上传到 R2。
func (s *ArticlesService) uploadImage(c context.Context, cdnURL string, header *multipart.FileHeader) error {
	// 1. 表单里可能出现只有 URL 没有文件的情况，先拦住，避免后面 Open 触发空指针。
	if header == nil {
		return fmt.Errorf("%w: %s 缺少文件数据", ErrCDNPostFailed, cdnURL)
	}
	// 2. URL 本身已经带了完整对象路径，截掉 CDN 基地址即可，不再手动拼 articleId。
	key, err := imageObjectKey(cdnURL)
	if err != nil {
		return err
	}

	// 3. 打开 multipart 暂存的文件句柄；大文件会落到临时目录，defer 保证上传后及时关闭。
	file, err := header.Open()
	if err != nil {
		return fmt.Errorf("%w: 打开 %s: %w", ErrCDNPostFailed, cdnURL, err)
	}
	defer file.Close()

	// 4. 尽量沿用浏览器带来的 MIME，拿不到时给通用二进制类型，避免 R2 元信息为空。
	contentType := header.Header.Get("Content-Type")
	if contentType == "" {
		contentType = "application/octet-stream"
	}

	// 用文件实际类型覆盖客户端声明，防止对象被当成 HTML 等内容提供。
	contentType, issue, validationErr := utils.ImageContentType(file)
	if issue != utils.ArticleValid {
		return errors.Join(articleValidationErrors[issue], validationErr)
	}

	// 5. 按对象路径上传，重复路径会覆盖；错误统一包装成 ErrCDNPostFailed 供上层判断。
	if _, err := s.r2Svc.UploadFile(c, key, file, contentType); err != nil {
		return fmt.Errorf("%w: 上传 %s: %w", ErrCDNPostFailed, cdnURL, err)
	}
	return nil
}

// deletableImageKey 校验 URL 属于当前文章的图片目录，返回可以删除的 R2 key。
// 返回空字符串表示不是本服务管理的图片（外链、其他文章的图片），调用方跳过即可。
func deletableImageKey(articleID, cdnURL string) string {
	key, err := imageObjectKey(cdnURL)
	if err != nil {
		return ""
	}
	if !strings.HasPrefix(key, "my-exp/"+articleID+"/") {
		return ""
	}
	return key
}

// imageObjectKey 从 CDN URL 中截掉基地址，得到 R2 存储桶内的完整对象路径。
func imageObjectKey(cdnURL string) (string, error) {
	key := strings.TrimPrefix(cdnURL, cons.CDN_BASE_URL+"/")
	if key == cdnURL || key == "" {
		return "", fmt.Errorf("%w: URL 不属于 CDN: %s", ErrCDNPostFailed, cdnURL)
	}
	return key, nil
}
