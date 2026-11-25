# 聊天附件上传（2026-09-18）

新增第 11 个工具 `upload_media`，通过官方 `libtv upload` 创建素材节点，不提交付费生成。

调用顺序：选目标画布 → 对每个附件调用 upload_media → 确认 status=uploaded、node、type、sha256 → 将节点 ID 放入生成工具的 references → 用 read_node 核对最终媒体绑定。不能只在提示词中描述附件而省略实际上传和绑定。

采用 OpenAI 官方 `_meta["openai/fileParams"]=["file"]`。file 声明 download_url、file_id、mime_type、file_name 四个字段，前两个必填。ChatGPT 负责提供真实临时下载地址；不要猜测地址、伪造 file_id 或传 `/mnt/data/...`、Mac/Windows 本地路径。

格式：PNG、JPEG、WebP、GIF；MP4、MOV、WebM。单文件上限 100 MB。不是所有 LibTV 生成模型都支持全部格式，生成前仍需读取模型 schema。

下载仅允许 HTTPS OpenAI oaiusercontent.com 子域和 libtv-res.liblib.art；每次重定向重新验证，60 秒下载超时，校验文件头。临时文件仅本机受限目录，上传结束删除；记录保存 SHA、LibTV 节点和结果，不保存签名下载链接。相同画布和 file_id 重复调用返回原结果；unknown 不自动重传，先核对对应名称的节点。

升级后须重启桥接，并在 ChatGPT 应用管理中刷新工具，确认 upload_media 被扫描，随后在实际聊天中选择 LibTV 并测试附件。旧聊天未获得工具、附件下载地址过期或登录失效均可能阻止调用；本机测试通过不等于网页端已验收。

参考：https://developers.openai.com/plugins/reference#file-apis
