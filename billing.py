"""
Billing domain models.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import List

from .medicine import Medicine


@dataclass
class BillItem:
    """Represents one line item in a bill."""

    medicine: Medicine
    quantity_strips: int = 0
    quantity_tablets: int = 0

    def _effective_strips(self) -> float:
        """
        Convert combined strips + tablets into strip-equivalents.
        """
        strips = float(self.quantity_strips)
        if self.medicine.tablets_per_strip > 0 and self.quantity_tablets > 0:
            strips += self.quantity_tablets / float(self.medicine.tablets_per_strip)
        return strips

    def line_subtotal(self) -> float:
        """Subtotal before GST."""
        return round(self._effective_strips() * self.medicine.price_per_strip, 2)

    def line_tax(self) -> float:
        """GST amount for this line."""
        return round(self.line_subtotal() * (self.medicine.gst_percent / 100.0), 2)

    def line_total(self) -> float:
        """Total including GST."""
        return round(self.line_subtotal() + self.line_tax(), 2)

    def to_dict(self) -> dict:
        return {
            "medicine": self.medicine.to_dict_basic(),
            "quantity_strips": self.quantity_strips,
            "quantity_tablets": self.quantity_tablets,
            "line_subtotal": self.line_subtotal(),
            "line_tax": self.line_tax(),
            "line_total": self.line_total(),
        }


@dataclass
class Bill:
    """Represents a bill with multiple line items."""

    items: List[BillItem] = field(default_factory=list)

    def add_item(self, item: BillItem) -> None:
        self.items.append(item)

    def subtotal(self) -> float:
        return round(sum(item.line_subtotal() for item in self.items), 2)

    def total_tax(self) -> float:
        return round(sum(item.line_tax() for item in self.items), 2)

    def grand_total(self) -> float:
        return round(self.subtotal() + self.total_tax(), 2)

    def to_dict(self) -> dict:
        return {
            "items": [item.to_dict() for item in self.items],
            "subtotal": self.subtotal(),
            "total_tax": self.total_tax(),
            "grand_total": self.grand_total(),
        }


