#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
构建脚本：把 index.src.html + css + js 内联为「零外部依赖」的单文件 index.html。

背景：线上静态托管在未携带分享凭证/被浏览器拦截 Cookie 时，子资源（css/js）会返回 403，
      导致页面停在载入中。单文件后只需 HTML 本身能打开即可完整运行。

用法：python3 build_single.py
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "index.src.html"
OUT = ROOT / "index.html"


def safe_js(code: str) -> str:
    """防止源码字符串里的 </script> 提前闭合内联脚本标签。"""
    return re.sub(r"</(script)", r"<\\/\1", code, flags=re.IGNORECASE)


def main() -> None:
    html = SRC.read_text(encoding="utf-8")

    def repl_css(m: re.Match) -> str:
        href = m.group(1).split("?")[0]
        css = (ROOT / href).read_text(encoding="utf-8")
        return "<style>\n" + css.strip() + "\n  </style>"

    def repl_js(m: re.Match) -> str:
        src = m.group(1).split("?")[0]
        js = (ROOT / src).read_text(encoding="utf-8")
        return "<script>\n" + safe_js(js.rstrip()) + "\n  </script>"

    html = re.sub(
        r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>', repl_css, html
    )
    html = re.sub(
        r'<script\s+src="([^"]+)"\s*>\s*</script>', repl_js, html
    )

    leftovers = re.findall(r'(?:src|href)="(?!data:|#)([^"]+)"', html)
    OUT.write_text(html, encoding="utf-8")
    print(
        "built %s (%.1f KB), leftover external refs: %s"
        % (OUT.name, OUT.stat().st_size / 1024, leftovers or "none")
    )


if __name__ == "__main__":
    main()
