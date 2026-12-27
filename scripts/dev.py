"""Run commerce and MCP together, optionally with Next.js. Stop all with Ctrl+C."""

import argparse
import os
import subprocess
import sys
import time


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api-port", type=int, default=8000)
    parser.add_argument("--mcp-port", type=int, default=8001)
    parser.add_argument("--web", action="store_true", help="Also start Next.js on port 3000")
    parser.add_argument("--reload", action="store_true", help="Reload Python services on edits")
    args = parser.parse_args()
    services = {
        "app.main:app": args.api_port,
        "twiggy_mcp.server:app": args.mcp_port,
    }
    env = {
        **os.environ,
        "PYTHONPATH": os.pathsep.join(("backend", "mcp-server/src")),
        "COMMERCE_URL": f"http://127.0.0.1:{args.api_port}",
        "MCP_URL": f"http://127.0.0.1:{args.mcp_port}/mcp",
    }
    children = []
    try:
        for app, port in services.items():
            cmd = [sys.executable, "-m", "uvicorn", app, "--host", "127.0.0.1", "--port", str(port)]
            if args.reload:
                cmd.extend(["--reload", "--reload-dir", "backend/app"])
                if app == "twiggy_mcp.server:app":
                    cmd.extend(["--reload-dir", "mcp-server/src"])
            children.append(subprocess.Popen(cmd, env=env))
        if args.web:
            children.append(subprocess.Popen(
                ["node", "node_modules/next/dist/bin/next", "dev", "--port", "3000"],
                cwd="frontend",
            ))
        while all(child.poll() is None for child in children):
            time.sleep(0.5)
        raise SystemExit("A service exited. Check the logs above and restart the launcher.")
    except KeyboardInterrupt:
        pass
    finally:
        for child in children:
            if child.poll() is None:
                child.terminate()
        for child in children:
            child.wait()


if __name__ == "__main__":
    main()
