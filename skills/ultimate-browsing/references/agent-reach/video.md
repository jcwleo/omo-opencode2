# 视频/播客

YouTube、B站、小宇宙播客的字幕和转录。

使用已配置的工具处理公开内容。将 `TASK_TMP` 指向为本次任务新建的专用目录，
用完只清理该目录。

## YouTube (yt-dlp)

### 获取视频元数据

```bash
yt-dlp --dump-json "URL"
```

### 下载字幕

```bash
# 下载字幕 (不下载视频)
yt-dlp --write-sub --write-auto-sub --sub-lang "zh-Hans,zh,en" --skip-download -o "$TASK_TMP/%(id)s" "URL"

# 然后读取 .vtt 文件
cat "$TASK_TMP"/VIDEO_ID.*.vtt
```

### 获取评论

```bash
# 提取评论（best-effort，不保证完整）
yt-dlp --write-comments --skip-download --write-info-json \
  --extractor-args "youtube:max_comments=20" \
  -o "$TASK_TMP/%(id)s" "URL"
# 评论在 .info.json 的 comments 字段中
```

### 搜索视频

```bash
yt-dlp --dump-json "ytsearch5:query"
```

> **字幕注意**: 手动上传的字幕提取可靠；自动生成字幕可能存在行间重复，需后处理。
> **评论注意**: `--write-comments` 基于网页抓取（非 YouTube Data API），部分评论可能丢失。

## B站 / Bilibili (yt-dlp + bili-cli)

### 视频元数据 (yt-dlp)

```bash
yt-dlp --dump-json "https://www.bilibili.com/video/BVxxx"
```

### 字幕 (yt-dlp)

```bash
yt-dlp --write-sub --write-auto-sub --sub-lang "zh-Hans,zh,en" --convert-subs vtt --skip-download -o "$TASK_TMP/%(id)s" "URL"
```

### 搜索/热门/排行 (bili-cli)

```bash
# 搜索视频
bili search "query" --type video -n 5

# 热门视频
bili hot -n 10

# 排行榜
bili rank -n 10
```

> 仅在工具已配置并支持公开访问时使用。遇到 412 或登录要求就停止。

## 小宇宙播客 / Xiaoyuzhou Podcast

### 转录单集播客

只使用当前会话已配置的转录工具。缺少工具或认证时报告限制；不安装、不索取密钥。

## 抖音视频解析

参见 [公开社交媒体读取指南](social.md)。

## 选择指南

| 场景 | 推荐工具 |
|-----|---------|
| YouTube 字幕 | yt-dlp |
| B站字幕 | yt-dlp |
| 播客转录 | 已配置的转录服务 |
| 抖音视频解析 | 已配置的公开读取器 |
