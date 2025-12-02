"""
Medicine domain models.

The catalog is intentionally implemented against a CSV file so it can be
swapped later for a database or external API with minimal changes.
"""
from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional


@dataclass
class Medicine:
    """Represents a single medicine."""

    id: str
    name: str
    brand: str
    form: str
    strength: str
    price_per_strip: float
    tablets_per_strip: int
    gst_percent: float
    # Simple inventory: number of strips currently in stock.
    # If the CSV does not provide this, we fall back to a default value.
    stock_strips: int = 100

    @property
    def name_lower(self) -> str:
        return self.name.lower()

    def to_dict_basic(self) -> dict:
        """Dict suitable for search results / frontend usage."""
        return {
            "id": self.id,
            "name": self.name,
            "brand": self.brand,
            "form": self.form,
            "strength": self.strength,
            "price_per_strip": self.price_per_strip,
            "tablets_per_strip": self.tablets_per_strip,
            "gst_percent": self.gst_percent,
            "stock_strips": self.stock_strips,
        }

    def to_dict(self) -> dict:
        """Full representation (currently same as basic)."""
        return self.to_dict_basic()


class MedicineCatalog:
    """
    In-memory catalog of medicines loaded from a CSV file.

    Designed so the storage backend can later be replaced with
    a real database or external API without changing the rest of the app.
    """

    def __init__(self, csv_path: Path):
        self.csv_path = Path(csv_path)
        self._medicines: List[Medicine] = []
        self._by_id: dict[str, Medicine] = {}
        self._load_from_csv()

    def _load_from_csv(self) -> None:
        """Load all medicines from the CSV file into memory."""
        self._medicines.clear()
        self._by_id.clear()

        if not self.csv_path.exists():
            return

        with self.csv_path.open("r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                try:
                    med = Medicine(
                        id=str(row.get("id", "")).strip(),
                        name=str(row.get("name", "")).strip(),
                        brand=str(row.get("brand", "")).strip(),
                        form=str(row.get("form", "")).strip(),
                        strength=str(row.get("strength", "")).strip(),
                        price_per_strip=float(row.get("price_per_strip") or 0),
                        tablets_per_strip=int(row.get("tablets_per_strip") or 0),
                        gst_percent=float(row.get("gst_percent") or 0),
                        # If the CSV provides a stock_strips column, use it;
                        # otherwise default to 100 strips in stock.
                        stock_strips=int(row.get("stock_strips") or 100),
                    )
                except ValueError:
                    # Skip invalid rows
                    continue

                if not med.id:
                    continue

                self._medicines.append(med)
                self._by_id[med.id] = med

    def reload(self) -> None:
        """Public method to reload from CSV (e.g., if file changed)."""
        self._load_from_csv()

    def get_by_id(self, med_id: str) -> Optional[Medicine]:
        return self._by_id.get(str(med_id))

    def search_by_name(self, query: str, limit: int = 20) -> List[Medicine]:
        """
        Case-insensitive search by substring in medicine name.

        Only up to `limit` matches are returned for performance.
        """
        q = query.strip().lower()
        if not q:
            return []

        results: List[Medicine] = []
        for med in self._medicines:
            if q in med.name_lower:
                results.append(med)
                if len(results) >= limit:
                    break
        return results


