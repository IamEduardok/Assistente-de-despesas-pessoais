from contextlib import contextmanager
from datetime import date
from pathlib import Path
import sqlite3


class Ledger:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS entries (
                    id INTEGER PRIMARY KEY,
                    day TEXT NOT NULL,
                    description TEXT NOT NULL,
                    cents INTEGER NOT NULL CHECK (cents != 0),
                    category TEXT NOT NULL,
                    source TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS entries_day ON entries(day);
            """)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    @staticmethod
    def fields(data):
        if not isinstance(data, dict):
            raise ValueError("Informe os dados do lançamento.")
        day = date.fromisoformat(data.get("day", "")).isoformat()
        cents = data.get("cents")
        description = data.get("description", "")
        category = data.get("category", "")
        if not isinstance(description, str) or not description.strip() or len(description) > 200:
            raise ValueError("Informe uma descrição de até 200 caracteres.")
        if not isinstance(category, str) or len(category) > 80:
            raise ValueError("Informe uma categoria de até 80 caracteres.")
        if type(cents) is not int or not 0 < abs(cents) <= 100_000_000_000:
            raise ValueError("Informe um valor válido, em centavos.")
        return day, description.strip(), cents, category.strip() or ("Renda" if cents > 0 else "Revisar")

    def save(self, data, entry_id=None):
        fields = self.fields(data)
        with self.connect() as db:
            if entry_id is None:
                cursor = db.execute(
                    "INSERT INTO entries(day,description,cents,category,source) VALUES (?,?,?,?,'manual')",
                    fields,
                )
                return cursor.lastrowid
            cursor = db.execute(
                "UPDATE entries SET day=?,description=?,cents=?,category=? WHERE id=?",
                (*fields, entry_id),
            )
            if not cursor.rowcount:
                raise LookupError("Lançamento não encontrado.")
            return entry_id

    def month(self, month):
        if date.fromisoformat(month + "-01").strftime("%Y-%m") != month:
            raise ValueError("Mês inválido.")
        with self.connect() as db:
            rows = db.execute("SELECT * FROM entries WHERE substr(day,1,7)=? ORDER BY day,id", (month,))
            return [dict(row) for row in rows]

    def remove(self, entry_id):
        with self.connect() as db:
            if not db.execute("DELETE FROM entries WHERE id=?", (entry_id,)).rowcount:
                raise LookupError("Lançamento não encontrado.")
