# Public sources and extraction references

Prefer a live public page or a documented public API. Use configured readers only for
public, non-sensitive URLs, and do not install dependencies, attempt private endpoints or
work around denies or challenges. See [the skill's routing rules](../../SKILL.md).

- [Public APIs](public-api.md) and [JSON sources](json-api.md)
- [Naver](naver.md) and [X/Twitter](twitter.md)
- [Media](media.md) and [RSS](rss.md)
- [Metadata in an accessible response](metadata.md)
- [Jina Reader](jina.md) and [dated archives](cache-archive.md)
- [Failure reporting](fallback.md)

The bundled engine is maintained separately; see
[MAINTAINERS.md](../../engine/MAINTAINERS.md) for its pinned upstream baseline and the
no-site-name rule. A challenge or empty shell is not validated content, even at HTTP 200.
