"""Startpunkt für `python -m routendealz` (systemd-Service)."""

from __future__ import annotations

import uvicorn

from .config import get_config


def main() -> None:
    cfg = get_config()
    uvicorn.run(
        "routendealz.api:app",
        host=cfg.host,
        port=cfg.port,
        log_level="info",
        proxy_headers=True,
    )


if __name__ == "__main__":
    main()