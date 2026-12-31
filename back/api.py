import os
import csv
from contextlib import asynccontextmanager
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi import Body, FastAPI, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from back.ledger import Ledger
from back.imports import parse_csv
from back.inbox import Inbox


def create_app(path, front_dir=None, inbox_dir=None):
    inbox = Inbox(inbox_dir) if inbox_dir else None

    @asynccontextmanager
    async def lifespan(_app):
        if inbox:
            inbox.start()
        try:
            yield
        finally:
            if inbox:
                inbox.stop()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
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
            if request.method in {"POST", "PUT"} and not request.headers.get("content-type", "").lower().startswith("application/json"):
                return JSONResponse({"detail": "Envie os dados em JSON."}, status_code=415)
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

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

    @app.post("/api/import")
    def import_csv(content: str = Body(embed=True), commit: bool = False):
        return ledger.import_entries(parse_csv(content), commit)

    @app.get("/api/inbox")
    def list_inbox():
        return {"enabled": inbox is not None, "files": inbox.files if inbox else []}

    @app.get("/api/inbox/file")
    def read_inbox(name: str):
        if inbox is None:
            raise LookupError("Não há uma pasta monitorada configurada.")
        return {"content": inbox.read(name)}

    @app.get("/api/month")
    def monthly_options(month: str):
        return {"budgets": ledger.budgets(month), "subscriptions": ledger.subscriptions(month)}

    @app.put("/api/month")
    def update_month(month: str, budgets: dict = Body()):
        ledger.set_budgets(month, budgets)
        return ledger.budgets(month)

    @app.get("/api/export.csv")
    def export_csv(month: str):
        output = StringIO()
        writer = csv.writer(output, delimiter=";")
        writer.writerow(["data", "descrição", "valor", "categoria"])
        for row in ledger.month(month):
            cents = row["cents"]
            sign = "-" if cents < 0 else ""
            whole, fraction = divmod(abs(cents), 100)
            writer.writerow([row["day"], spreadsheet_text(row["description"]),
                             f"{sign}{whole},{fraction:02}", spreadsheet_text(row["category"])])
        return download(output.getvalue().encode("utf-8-sig"), f"pulso-{month}.csv", "text/csv")

    @app.get("/api/backup")
    def backup():
        with TemporaryDirectory() as directory:
            snapshot = Path(directory) / "backup.sqlite3"
            ledger.backup(snapshot)
            return download(snapshot.read_bytes(), "pulso-backup.sqlite3", "application/octet-stream")

    @app.delete("/api/data", status_code=204)
    def clear_data():
        ledger.clear()

    if front_dir and front_dir.is_dir():
        app.mount("/", StaticFiles(directory=front_dir, html=True), name="front")
    return app


def download(data, filename, media_type):
    return Response(data, media_type=media_type, headers={
        "Content-Disposition": f'attachment; filename="{filename}"',
        "Cache-Control": "no-store",
    })


def spreadsheet_text(value):
    return "'" + value if value.lstrip().startswith(("=", "+", "-", "@")) else value


def local_app():
    default = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Pulso" / "ledger.sqlite3"
    path = Path(os.environ.get("PULSO_DB", default))
    return create_app(path, Path(__file__).resolve().parents[1] / "front" / "dist",
                      os.environ.get("PULSO_INBOX"))
