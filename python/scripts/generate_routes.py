#!/usr/bin/env python3
"""Generate src/defiance_sdk/routes.py from the shared public OpenAPI specifications.

Usage:
  python3 -I scripts/generate_routes.py
"""
from __future__ import annotations

import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCS = ROOT.parent.parent / "defiance-api-doc" / "api-reference"
OUT = ROOT / "src" / "defiance_sdk" / "routes.py"
METHODS = ("get", "post", "put", "patch", "delete", "head", "options")


def extract_surface(spec_path: pathlib.Path) -> dict[str, dict[str, object]]:
    doc = json.loads(spec_path.read_text(encoding="utf-8"))
    out: dict[str, dict[str, object]] = {}
    for path, item in sorted(doc.get("paths", {}).items()):
        path_params = item.get("parameters", []) if isinstance(item, dict) else []
        for method in METHODS:
            op = item.get(method)
            if not isinstance(op, dict):
                continue
            params = list(path_params) + list(op.get("parameters", []))
            needs_origin = any(
                isinstance(p, dict)
                and p.get("in") == "header"
                and str(p.get("name", "")).lower() == "origin"
                for p in params
            )
            security = op.get("security")
            if security is None:
                security = doc.get("security") or []
            schemes: set[str] = set()
            for req in security:
                if isinstance(req, dict):
                    schemes.update(req.keys())
            if "privyAccessToken" in schemes:
                credential = "privyAccessToken"
            elif "privyIdentity" in schemes:
                credential = "privyIdentity"
            elif "walletSession" in schemes or "browserHandle" in schemes:
                credential = "walletSession"
            else:
                credential = None
            key = f"{method.upper()} {path}"
            out[key] = {"credential": credential, "origin": needs_origin}
    return out


def main() -> None:
    core = extract_surface(DOCS / "openapi.json")
    studio = extract_surface(DOCS / "studio.json")
    payload = {"core": core, "studio": studio}
    content = (
        '"""Generated route security metadata from the public Defiance OpenAPI specs.\n\n'
        'Regenerate with: python3 -I scripts/generate_routes.py\n"""\n'
        "from __future__ import annotations\n\n"
        f"ROUTES: dict[str, dict[str, dict[str, object]]] = {json.dumps(payload, indent=2, sort_keys=True)}\n"
    ).replace(": null", ": None").replace(": true", ": True").replace(": false", ": False")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(content, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: core={len(core)} ops, studio={len(studio)} ops")


if __name__ == "__main__":
    main()
