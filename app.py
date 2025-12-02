"""
Flask application entry point for the Medical Billing Web App.
"""
from pathlib import Path
from flask import Flask, jsonify, render_template, request

from models.medicine import MedicineCatalog
from models.billing import Bill, BillItem


BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"


def create_app() -> Flask:
    app = Flask(__name__)

    # Load catalog once at startup. The catalog is designed so it can later
    # be backed by a database or an external API instead of a CSV file.
    csv_path = DATA_DIR / "medicines_india.csv"
    app.config["MEDICINE_CATALOG"] = MedicineCatalog(csv_path)

    @app.route("/")
    def index():
        """Render main SPA page."""
        return render_template("index.html")

    @app.route("/api/medicines", methods=["GET"])
    def api_medicines():
        """
        Search medicines by name.

        Query params:
            q: search query (string, required)
            limit: optional max results (default 20)
        """
        query = request.args.get("q", "", type=str).strip()
        limit = request.args.get("limit", 20, type=int)

        catalog: MedicineCatalog = app.config["MEDICINE_CATALOG"]
        if not query:
            return jsonify({"results": []})

        meds = catalog.search_by_name(query, limit=limit)
        return jsonify(
            {
                "results": [
                    m.to_dict_basic() for m in meds
                ]
            }
        )

    @app.route("/api/bill", methods=["POST"])
    def api_bill():
        """
        Build a bill from selected items.

        Expected JSON body:
        {
          "items": [
            {
              "medicine_id": "123",
              "quantity_strips": 1,
              "quantity_tablets": 5
            }
          ]
        }
        """
        payload = request.get_json(silent=True) or {}
        items_data = payload.get("items", [])

        catalog: MedicineCatalog = app.config["MEDICINE_CATALOG"]
        bill = Bill()

        for item in items_data:
            med_id = str(item.get("medicine_id", "")).strip()
            qty_strips = int(item.get("quantity_strips") or 0)
            qty_tablets = int(item.get("quantity_tablets") or 0)

            medicine = catalog.get_by_id(med_id)
            if not medicine:
                continue

            bill_item = BillItem(
                medicine=medicine,
                quantity_strips=max(qty_strips, 0),
                quantity_tablets=max(qty_tablets, 0),
            )
            bill.add_item(bill_item)

        return jsonify(bill.to_dict())

    return app


if __name__ == "__main__":
    app = create_app()
    app.run(debug=True, port=5000)


