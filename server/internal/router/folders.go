package router

import (
	"zhiye/server/internal/handler"
	"zhiye/server/internal/middlewares"

	"github.com/gin-gonic/gin"
)

// registerFolderRouter 只注册文件夹资源的查询和创建接口。
func registerFolderRouter(
	parent *gin.RouterGroup,
	handler *handler.FoldersHandler,
	userService middlewares.UserInfoReader,
) {
	publicFolders := parent.Group("/folder", middlewares.OptionalAuth(userService))
	publicFolders.GET("/children", handler.GetFolderChildren)

	// 文件夹写操作要求登录和管理员身份。
	admin := parent.Group("/folder", middlewares.MustLogin(userService), middlewares.RequireAdmin())
	admin.POST("/create", handler.CreateFolder)
	admin.POST("/rename", handler.RenameFolder)
	admin.POST("/move", handler.MoveFolder)
	admin.POST("/sort", handler.SortChildren)
	admin.POST("/status", handler.SetStatus)
	admin.DELETE("/:id", handler.Delete)
}
