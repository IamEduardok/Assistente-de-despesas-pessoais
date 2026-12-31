from pathlib import Path
from threading import Lock

from watchdog.events import FileSystemEventHandler
from watchdog.observers import Observer

from back.imports import decode_csv


class Inbox(FileSystemEventHandler):
    def __init__(self, directory):
        self.directory = Path(directory).resolve(strict=True)
        if not self.directory.is_dir():
            raise ValueError("PULSO_INBOX deve apontar para uma pasta.")
        self.lock = Lock()
        self.files = []
        self.observer = Observer()

    def refresh(self):
        with self.lock:
            self.files = sorted(path.name for path in self.directory.iterdir()
                                if path.suffix.lower() == ".csv" and path.is_file() and not path.is_symlink())

    def on_any_event(self, event):
        if event.event_type in {"created", "deleted", "modified", "moved"}:
            self.refresh()

    def start(self):
        self.observer.schedule(self, str(self.directory), recursive=False)
        self.observer.start()
        self.refresh()

    def stop(self):
        self.observer.stop()
        self.observer.join()

    def read(self, filename):
        with self.lock:
            if filename not in self.files:
                raise LookupError("Arquivo não encontrado na pasta autorizada.")
        path = self.directory / filename
        if path.resolve().parent != self.directory or path.is_symlink():
            raise LookupError("Arquivo fora da pasta autorizada.")
        try:
            with path.open("rb") as source:
                content = source.read(2_000_001)
        except OSError as error:
            raise LookupError("O arquivo está indisponível.") from error
        if len(content) > 2_000_000:
            raise ValueError("Use um CSV de até 2 MB.")
        return decode_csv(content)
