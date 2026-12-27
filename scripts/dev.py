"""Run the local commerce and MCP services together. Stop both with Ctrl+C."""

import argparse
import os
import subprocess
import sys
import time


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api-port", type=int, default=8000)
    parser.add_argument("--mcp-port", type=int, default=8001)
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
            children.append(subprocess.Popen(cmd, env=env))
        while all(child.poll() is None for child in children):
            time.sleep(0.5)
        raise SystemExit("A service exited. Check the logs above and restart both services.")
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
