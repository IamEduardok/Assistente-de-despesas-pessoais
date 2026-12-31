from datetime import date, datetime
from decimal import Decimal
from io import StringIO
import re

import pandas as pd


def decode_csv(raw):
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252")


def parse_csv(content):
    if len(content) > 2_000_000:
        raise ValueError("Use um CSV de até 2 MB.")
    try:
        table = pd.read_csv(StringIO(content), sep=None, engine="python",
                            dtype=str, keep_default_na=False, on_bad_lines="error")
    except (pd.errors.ParserError, pd.errors.EmptyDataError, ValueError) as error:
        raise ValueError("Não consegui ler o CSV.") from error
    table.columns = [str(column).strip().casefold() for column in table.columns]
    if not {"data", "descrição", "valor"} <= set(table.columns):
        raise ValueError("O CSV precisa ter as colunas data, descrição e valor.")
    result = []
    for index, row in enumerate(table.to_dict("records"), start=2):
        try:
            raw_date = row["data"].strip()
            day = datetime.strptime(raw_date, "%d/%m/%Y").date() if "/" in raw_date else date.fromisoformat(raw_date)
            value = row["valor"].strip()
            if not re.fullmatch(r"[+-]?(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:\.\d{3})+,\d{1,2})", value):
                raise ValueError()
            if "," in value:
                value = value.replace(".", "").replace(",", ".")
            result.append(dict(day=day.isoformat(), description=row["descrição"], cents=int(Decimal(value)*100),
                               category=row.get("categoria", "") or ""))
        except (AttributeError, TypeError, ValueError) as error:
            raise ValueError(f"Data ou valor inválido na linha {index}.") from error
    return result
