"""The page a person sees at /health. Monitors and the web app still get JSON."""

import base64
from pathlib import Path

from app.config import settings

WEB_APP = "https://inventrix-nu.vercel.app"
LOGO = base64.b64encode((Path(__file__).parent / "static" / "logo.png").read_bytes()).decode()

STYLE = """
*{box-sizing:border-box;margin:0;padding:0}
body{font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#faf8f5;color:#111a2e;
  min-height:100vh;display:grid;place-items:center;padding:32px 20px}
main{width:100%;max-width:560px}
.logo{display:block;width:168px;height:auto;mix-blend-mode:multiply;margin-bottom:28px}
h1{font-size:30px;line-height:1.2;letter-spacing:-.02em}
.lead{color:#5b6478;margin:8px 0 24px}
ul{list-style:none;background:#fff;border:1px solid #e8e4de;border-radius:14px;overflow:hidden}
li{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px 20px}
li+li{border-top:1px solid #efece7}
li b{display:block;font-weight:600}
li small{display:block;color:#6b7385;font-size:13.5px}
.state{flex:none;font-size:13px;font-weight:600;padding:4px 11px;border-radius:999px}
.on{background:#e8f6ee;color:#067647}
.off{background:#fff4e0;color:#9a4a06}
footer{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;margin-top:22px;font-size:14px}
a{color:#111a2e;text-underline-offset:3px}
a.open{background:#da1b2c;color:#fff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:9px}
a.raw{align-self:center;color:#6b7385}
a:focus-visible{outline:2px solid #da1b2c;outline-offset:3px}
"""


def _row(name: str, detail: str, ready: bool) -> str:
    state = '<span class="state on">Ready</span>' if ready else '<span class="state off">Needs API key</span>'
    return f"<li><div><b>{name}</b><small>{detail}</small></div>{state}</li>"


def render() -> str:
    has_model = bool(settings.gemini_api_key or settings.groq_api_key)
    missing = "" if has_model else " Some features are waiting for an API key."
    rows = "".join(
        [
            _row("Warehouse map from photos", "Reads a blueprint or photos and lays out the floor", has_model),
            _row("Picking route", "Orders the stops a worker walks", True),
            _row("Misplaced item search", "Suggests where to look first", True),
        ]
    )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Inventrix AI service</title>
<style>{STYLE}</style>
</head>
<body>
<main>
<img class="logo" src="data:image/png;base64,{LOGO}" alt="Inventrix">
<h1>The AI service is running</h1>
<p class="lead">It does the thinking behind the warehouse app.{missing}</p>
<ul>{rows}</ul>
<footer><a class="open" href="{WEB_APP}">Open Inventrix</a><a class="raw" href="/health?format=json">View as JSON</a></footer>
</main>
</body>
</html>"""
