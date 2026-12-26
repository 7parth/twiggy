import socket
import time
from contextlib import contextmanager
from threading import Thread

import uvicorn


@contextmanager
def listen(asgi):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        config = uvicorn.Config(asgi, log_level="error", ws="none")
        service = uvicorn.Server(config)
        worker = Thread(target=service.run, kwargs={"sockets": [sock]}, daemon=True)
        worker.start()
        try:
            for _ in range(200):
                if service.started:
                    break
                time.sleep(0.01)
            assert service.started
            yield f"http://127.0.0.1:{sock.getsockname()[1]}"
        finally:
            service.should_exit = True
            worker.join(5)
