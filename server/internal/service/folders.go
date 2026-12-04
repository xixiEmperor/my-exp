package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

	cons "zhiye/server/internal/constant"
	"zhiye/server/internal/dto"
	"zhiye/server/internal/model"
	"zhiye/server/internal/repository"
	"zhiye/server/internal/utils"

	gonanoid "github.com/matoous/go-nanoid/v2"
)

// FoldersService 只依赖文件夹仓库，级联删除的事务细节在仓库层完成。
type FoldersService struct {
	folderRepo *repository.FoldersRepo
}

// NewFoldersService 装配文件夹自己的业务依赖。
func NewFoldersService(folderRepo *repository.FoldersRepo) *FoldersService {
	return &FoldersService{folderRepo: folderRepo}
}

// FindAncestorChain 自底向上查找祖先文件夹链路（返回自顶向下的 id 列表）并判断链路上是否存在非 published 或缺失目录。
func (s *FoldersService) FindAncestorChain(c context.Context, id *string) ([]string, bool, error) {
	visited := make(map[string]struct{})
	var reversed []string
	hasPrivate := false
	cur := id

	// 当 cur 为 nil 时说明已到达根节点，根节点恒为公开，直接结束。
	for cur != nil {
		// 1. 如果当前节点被遍历过，说明成环了
		if _, seen := visited[*cur]; seen {
			return nil, false, fmt.Errorf("文件夹父级关系存在循环: %s", *cur)
		}
		// 2. 记录当前节点
		visited[*cur] = struct{}{}

		// 3. 找到当前文件夹节点的相关信息
		node, err := s.folderRepo.FindFolderByID(c, *cur)
		if err != nil {
			// 目标目录或祖先目录不存在时视为不可访问，并结束向上追溯
			if errors.Is(err, repository.ErrFolderNotFound) {
				hasPrivate = true
				break
			}
			// 其他查询错误上抛，交给上游处理
			return nil, false, err
		}
		if node.Status != "published" {
			hasPrivate = true
		}
		reversed = append(reversed, node.ID)

		// 更新节点指针，用于下一轮循环查找
		cur = node.ParentID
	}

	// 反转为自顶向下的顺序，方便前端从根开始逐层展开目录树。
	for i, j := 0, len(reversed)-1; i < j; i, j = i+1, j-1 {
		reversed[i], reversed[j] = reversed[j], reversed[i]
	}

	return reversed, hasPrivate, nil
}

// FindPrivateParent 从自己开始自底向上查找是否有非 published 状态的文件夹，找到则返回 true。
func (s *FoldersService) FindPrivateParent(c context.Context, id *string) (bool, error) {
	_, hasPrivate, err := s.FindAncestorChain(c, id)
	return hasPrivate, err
}

// GetChildren 查询指定父目录的子文件夹，返回独立的文件夹响应。
func (s *FoldersService) GetChildren(c context.Context, id string) (dto.GetFolderChildrenResp, error) {
	parentID, err := normalizeDirectoryID(id)
	if err != nil {
		return nil, err
	}

	userInfo, ok := c.Value(cons.CtxUserInfo).(*model.Users)
	isAdmin := ok && userInfo != nil && userInfo.Role == "admin"

	// 非管理员需要先检查自身及祖先目录是否有非公开文件夹，有则拒绝请求。
	if !isAdmin {
		isPrivate, err := s.FindPrivateParent(c, parentID)
		if err != nil {
			return nil, err
		}
		if isPrivate {
			return nil, ErrPrivateParent
		}
	}

	folders, err := s.folderRepo.FindFoldersByParentID(c, parentID)
	if err != nil {
		return nil, err
	}

	// 初始化结果数组
	children := make(dto.GetFolderChildrenResp, 0, len(folders))
	// 构造并追加进结果数组
	for _, folder := range folders {
		// 如果是普通用户或游客，不返回非公开文件夹
		if !isAdmin && folder.Status != "published" {
			continue
		}
		children = append(children, dto.FolderResp{
			ID:       folder.ID,
			Name:     folder.Name,
			ParentID: folder.ParentID,
			Status:   folder.Status,
		})
	}
	return children, nil
}

// 创建文件夹
func (s *FoldersService) CreateFolder(c context.Context, parent_id string) (dto.FolderResp, error) {
	// 根目录使用 NULL，其他目录直接保存父文件夹的 NanoID。
	parentID, err := normalizeDirectoryID(parent_id)
	if err != nil {
		return dto.FolderResp{}, err
	}
	// 为文件夹生成与文章一致的 NanoID 主键。
	id, err := gonanoid.New()
	if err != nil {
		return dto.FolderResp{}, err
	}

	// 只检查同一父目录下的文件夹名称，复用统一的编号规则。
	folders, err := s.folderRepo.FindFoldersByParentID(c, parentID)
	if err != nil {
		return dto.FolderResp{}, err
	}

	names := make([]string, 0, len(folders))
	for _, folder := range folders {
		names = append(names, folder.Name)
	}

	name := utils.UniqueName("新建文件夹", names)
	sortOrder, err := s.folderRepo.NextFolderSortOrder(c, parentID)
	if err != nil {
		return dto.FolderResp{}, err
	}

	newFolder := model.Folders{
		ID:        id,
		Name:      name,
		ParentID:  parentID,
		SortOrder: sortOrder,
		Status:    "private",
	}

	if err := s.folderRepo.CreateFolder(c, &newFolder); err != nil {
		return dto.FolderResp{}, err
	}
	// 响应使用实际保存的父目录，保持数据库和接口结果一致。
	return dto.FolderResp{
		ID:       newFolder.ID,
		Name:     newFolder.Name,
		ParentID: newFolder.ParentID,
		Status:   newFolder.Status,
	}, nil
}

// 重命名文件夹，返回实际保存后的文件夹信息
func (s *FoldersService) RenameFolder(c context.Context, folder_id, name string) (dto.FolderResp, error) {
	// 依旧先对文件夹 ID 和新标题做校验
	folderID := strings.TrimSpace(folder_id)
	if folderID == "" {
		return dto.FolderResp{}, ErrInvalidResourceID
	}
	newName, err := normalizeResourceName(name)
	if err != nil {
		return dto.FolderResp{}, err
	}

	// 先查出文件夹本身，重点是要拿到它所在的父目录。
	folder, err := s.folderRepo.FindFolderByID(c, folderID)
	if err != nil {
		if errors.Is(err, repository.ErrFolderNotFound) {
			return dto.FolderResp{}, fmt.Errorf("%w: %s", ErrFolderNotFound, folderID)
		}
		return dto.FolderResp{}, err
	}

	// 同级文件夹的名称参与重名检查，同样排除文件夹自己。
	siblings, err := s.folderRepo.FindFoldersByParentID(c, folder.ParentID)
	if err != nil {
		return dto.FolderResp{}, err
	}
	names := make([]string, 0, len(siblings))
	for _, sibling := range siblings {
		if sibling.ID != folderID {
			names = append(names, sibling.Name)
		}
	}
	newName = utils.UniqueName(newName, names)

	if err := s.folderRepo.RenameFolder(c, folderID, newName); err != nil {
		// 查询和更新之间文件夹被删除时，按资源不存在处理。
		if errors.Is(err, repository.ErrFolderNotFound) {
			return dto.FolderResp{}, fmt.Errorf("%w: %s", ErrFolderNotFound, folderID)
		}
		return dto.FolderResp{}, err
	}

	return dto.FolderResp{
		ID:       folderID,
		Name:     newName,
		ParentID: folder.ParentID,
		Status:   folder.Status,
	}, nil
}

// DeleteFolder 删除文件夹及其全部子项，级联和事务由仓库层的 DeleteCascade 完成。
func (s *FoldersService) DeleteFolder(c context.Context, folderID string) error {
	// 与重命名保持一致，先对传入 id 做基础校验
	folderID = strings.TrimSpace(folderID)
	if folderID == "" {
		return ErrInvalidResourceID
	}

	if err := s.folderRepo.DeleteCascade(c, folderID); err != nil {
		if errors.Is(err, repository.ErrFolderNotFound) {
			return fmt.Errorf("%w: %s", ErrFolderNotFound, folderID)
		}
		return err
	}
	return nil
}

// SetFolderStatus 设置文件夹状态，不需要管子文件夹状态，每个文件夹只关心自己。
func (s *FoldersService) SetFolderStatus(c context.Context, folderID, status string) error {
	// 1. 先标准化 id
	folderID = strings.TrimSpace(folderID)
	if folderID == "" {
		return ErrInvalidResourceID
	}

	// 2. 再标准化状态，并将状态限制为数据库枚举的三个字段，其他字段均拦截
	status = strings.TrimSpace(status)
	switch status {
	case "published", "private", "vip":
	default:
		return ErrInvalidFolderStatus
	}

	// 3. 更新数据库
	err := s.folderRepo.UpdateStatus(c, folderID, status)
	if err != nil {
		if errors.Is(err, repository.ErrFolderNotFound) {
			return fmt.Errorf("%w: %s", ErrFolderNotFound, folderID)
		}
		return err
	}
	return nil
}
