ALTER TABLE folders
	ADD COLUMN status ENUM('published', 'private', 'vip') NOT NULL DEFAULT 'published' COMMENT '文件夹状态' AFTER sort_order;
