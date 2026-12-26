from fastapi import FastAPI

from . import auth
from .agent import chat
from .services import cart, catalogue, orders, simulator

app = FastAPI(title="Twiggy Commerce", version="0.1.0", lifespan=simulator.lifespan)
app.include_router(auth.router)


@app.get("/health")
def health():
    return {"status": "ok"}


app.include_router(catalogue.router)
app.include_router(cart.router)
app.include_router(orders.router)
app.include_router(chat.router)
