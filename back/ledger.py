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
                CREATE TABLE IF NOT EXISTS category_rules (
                    description TEXT PRIMARY KEY, category TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS budgets (
                    month TEXT NOT NULL, category TEXT NOT NULL, cents INTEGER NOT NULL,
                    PRIMARY KEY (month, category)
                );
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
        raw_day = data.get("day")
        if not isinstance(raw_day, str):
            raise ValueError("Informe uma data válida.")
        day = date.fromisoformat(raw_day).isoformat()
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
            db.execute("BEGIN IMMEDIATE")
            if entry_id is None:
                cursor = db.execute(
                    "INSERT INTO entries(day,description,cents,category,source) VALUES (?,?,?,?,'manual')",
                    fields,
                )
                return cursor.lastrowid
            previous = db.execute("SELECT category FROM entries WHERE id=?", (entry_id,)).fetchone()
            if previous is None:
                raise LookupError("Lançamento não encontrado.")
            db.execute(
                "UPDATE entries SET day=?,description=?,cents=?,category=? WHERE id=?",
                (*fields, entry_id),
            )
            _, description, cents, category = fields
            if cents < 0 and category != previous["category"] and category != "Revisar":
                db.execute(
                    "INSERT INTO category_rules VALUES (?,?) ON CONFLICT(description) DO UPDATE SET category=excluded.category",
                    (normalize(description), category),
                )
            return entry_id

    def month(self, month):
        validate_month(month)
        with self.connect() as db:
            rows = db.execute("SELECT * FROM entries WHERE substr(day,1,7)=? ORDER BY day,id", (month,))
            return [dict(row) for row in rows]

    def remove(self, entry_id):
        with self.connect() as db:
            if not db.execute("DELETE FROM entries WHERE id=?", (entry_id,)).rowcount:
                raise LookupError("Lançamento não encontrado.")

    def import_entries(self, data, commit=False):
        rows = [self.fields(item) for item in data]
        result = []
        with self.connect() as db:
            if commit:
                db.execute("BEGIN IMMEDIATE")
            seen = {(row["day"], normalize(row["description"]), row["cents"])
                    for row in db.execute("SELECT day,description,cents FROM entries")}
            rules = dict(db.execute("SELECT description,category FROM category_rules").fetchall())
            for day, description, cents, category in rows:
                key = day, normalize(description), cents
                duplicate = key in seen
                if category == "Revisar":
                    category = rules.get(key[1], category)
                result.append(dict(day=day, description=description, cents=cents,
                                   category=category, duplicate=duplicate))
                if commit and not duplicate:
                    db.execute("INSERT INTO entries(day,description,cents,category,source) VALUES (?,?,?,?,'csv')",
                               (day, description, cents, category))
                seen.add(key)
        return result

    def budgets(self, month):
        validate_month(month)
        with self.connect() as db:
            return dict(db.execute("SELECT category,cents FROM budgets WHERE month=?", (month,)).fetchall())

    def set_budgets(self, month, budgets):
        validate_month(month)
        for category, cents in budgets.items():
            if not category.strip() or len(category) > 80 or type(cents) is not int or not 0 < cents <= 100_000_000_000:
                raise ValueError("Informe uma categoria e um valor em centavos válidos.")
        with self.connect() as db:
            db.executemany(
                "INSERT INTO budgets VALUES (?,?,?) ON CONFLICT(month,category) DO UPDATE SET cents=excluded.cents",
                ((month, category, cents) for category, cents in budgets.items()),
            )

    def subscriptions(self, month):
        validate_month(month)
        with self.connect() as db:
            groups = {}
            for row in db.execute("SELECT * FROM entries WHERE cents<0 AND substr(day,1,7)<=? ORDER BY day,id", (month,)):
                key = normalize(row["description"]), row["cents"]
                groups.setdefault(key, {})[row["day"][:7]] = dict(row)
        year, number = map(int, month.split("-"))
        previous = f"{year - (number == 1):04d}-{number - 1 or 12:02d}"
        return [days[month] for days in groups.values() if month in days and previous in days]

    def backup(self, destination):
        with self.connect() as db:
            target = sqlite3.connect(destination)
            try:
                db.backup(target)
            finally:
                target.close()

    def clear(self):
        with self.connect() as db:
            db.execute("DELETE FROM entries")
            db.execute("DELETE FROM category_rules")
            db.execute("DELETE FROM budgets")


def normalize(description):
    return " ".join(description.casefold().split())


def validate_month(month):
    if date.fromisoformat(month + "-01").strftime("%Y-%m") != month:
        raise ValueError("Mês inválido.")
