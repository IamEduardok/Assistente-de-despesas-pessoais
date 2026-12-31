import os
from pathlib import Path

from fastapi import Body, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from back.ledger import Ledger


def create_app(path, front_dir=None):
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
    ledger = Ledger(path)

    @app.middleware("http")
    async def protect_local_writes(request: Request, call_next):
        if request.method in {"POST", "PUT", "DELETE"}:
            expected = f"http://{request.headers.get('host')}"
            if request.headers.get("origin") not in {None, expected}:
                return JSONResponse({"detail": "Origem inválida."}, status_code=403)
            if request.headers.get("sec-fetch-site") == "cross-site":
                return JSONResponse({"detail": "Origem inválida."}, status_code=403)
        return await call_next(request)

    @app.exception_handler(ValueError)
    async def bad_input(_request, error):
        return JSONResponse({"detail": str(error)}, status_code=400)

    @app.exception_handler(LookupError)
    async def missing_entry(_request, error):
        return JSONResponse({"detail": str(error)}, status_code=404)

    @app.get("/api/entries")
    def entries(month: str):
        return ledger.month(month)

    @app.post("/api/entries", status_code=201)
    def create_entry(data: dict = Body()):
        return {"id": ledger.save(data)}

    @app.put("/api/entries/{entry_id}")
    def update_entry(entry_id: int, data: dict = Body()):
        return {"id": ledger.save(data, entry_id)}

    @app.delete("/api/entries/{entry_id}", status_code=204)
    def delete_entry(entry_id: int):
        ledger.remove(entry_id)

    if front_dir and front_dir.is_dir():
        app.mount("/", StaticFiles(directory=front_dir, html=True), name="front")
    return app


def local_app():
    default = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Pulso" / "ledger.sqlite3"
    path = Path(os.environ.get("PULSO_DB", default))
    return create_app(path, Path(__file__).resolve().parents[1] / "front" / "dist")
