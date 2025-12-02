# Gokul Medical Billing –  Web App

A small but complete **medical billing web app** built with:

- **Backend**: Python 3 
- **Frontend**: HTML, CSS, JavaScript
- **Theme**: Dark / black UI with neon cyan & purple accents
- **Data source**: CSV file of Indian medicines (`data/medicines_india.csv`)

Designed so the CSV can later be replaced by a **real database** or **external API**.

---

## Project Structure

```text
.
├── app.py                     # Flask entry point
├── models/
│   ├── __init__.py
│   ├── medicine.py            # Medicine & MedicineCatalog
│   └── billing.py             # BillItem & Bill
├── data/
│   └── medicines_india.csv    # Sample Indian medicines
├── templates/
│   └── index.html             # Main SPA page
├── static/
│   ├── css/
│   │   └── styles.css         # Dark neon theme
│   └── js/
│       └── app.js             # Live search & billing logic
├── requirements.txt
└── README.md
```

---

## 1. OOP Design

### `Medicine` (in `models/medicine.py`)

Represents a single medicine.

- **Attributes**:
  - `id`: string identifier (from CSV)
  - `name`: medicine name
  - `brand`: brand name (e.g., Micro Labs, Cipla)
  - `form`: Tablet, Capsule, Syrup, Injection, etc.
  - `strength`: e.g. `650 mg`, `400 mg/325 mg`
  - `price_per_strip`: base price per strip (float)
  - `tablets_per_strip`: number of tablets per strip (int)
  - `gst_percent`: GST percentage (float)
- **Methods**:
  - `to_dict_basic()` / `to_dict()` – JSON‑serializable dictionaries.

### `MedicineCatalog`

Loads medicines from a CSV and serves as an in‑memory catalog.

- Loads all rows from `data/medicines_india.csv` once at app startup.
- Stores:
  - `_medicines: List[Medicine]`
  - `_by_id: dict[str, Medicine]`
- Key methods:
  - `get_by_id(med_id: str) -> Optional[Medicine]`
  - `search_by_name(query: str, limit: int = 20) -> List[Medicine]`
    - Case‑insensitive substring search (`"dolo"` matches `Dolo 650` etc.)
    - Returns at most `limit` results for performance.
  - `reload()` – reloads from the CSV if file changes.

**Important**: the catalog is currently backed by CSV, but only `MedicineCatalog`
knows about this; you can later swap it for a DB without changing routes or JS.

### `BillItem` (in `models/billing.py`)

Represents one line item in a bill.

- Attributes:
  - `medicine: Medicine`
  - `quantity_strips: int`
  - `quantity_tablets: int`
- Computation:
  - `line_subtotal()` – computes strip‑equivalents:
    \[
      \text{strips} + \frac{\text{tablets}}{\text{tablets\_per\_strip}}
    \]
    multiplied by `price_per_strip`.
  - `line_tax()` – GST (`subtotal * gst_percent / 100`).
  - `line_total()` – subtotal + tax.
  - `to_dict()` – full JSON representation used by the API.

### `Bill`

Represents an entire bill (list of `BillItem`).

- Methods:
  - `add_item(item: BillItem)`
  - `subtotal()` – sum of line_subtotals
  - `total_tax()` – sum of line_taxes
  - `grand_total()` – subtotal + total_tax
  - `to_dict()` – JSON used by `/api/bill`

---

## 2. Backend – Flask App

### `app.py`

- Creates Flask app and a global `MedicineCatalog` instance:

```python
from pathlib import Path
from flask import Flask
from models.medicine import MedicineCatalog

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

def create_app() -> Flask:
    app = Flask(__name__)
    csv_path = DATA_DIR / "medicines_india.csv"
    app.config["MEDICINE_CATALOG"] = MedicineCatalog(csv_path)
    ...
```

### Routes

- `GET /`
  - Renders `templates/index.html` – main SPA page.

- `GET /api/medicines`
  - Query params:
    - `q`: search string (required)
    - `limit`: optional max result count (default 20)
  - Uses `MedicineCatalog.search_by_name(q, limit)`.
  - Returns:

```json
{
  "results": [
    {
      "id": "M003",
      "name": "Dolo 650",
      "brand": "Micro Labs",
      "form": "Tablet",
      "strength": "650 mg",
      "price_per_strip": 32.0,
      "tablets_per_strip": 15,
      "gst_percent": 12.0
    }
  ]
}
```

- `POST /api/bill`

Request body:

```json
{
  "items": [
    {
      "medicine_id": "M003",
      "quantity_strips": 1,
      "quantity_tablets": 5
    }
  ]
}
```

Backend builds a `Bill` from `BillItem` and responds:

```json
{
  "items": [
    {
      "medicine": { "...": "..." },
      "quantity_strips": 1,
      "quantity_tablets": 5,
      "line_subtotal": 74.67,
      "line_tax": 8.96,
      "line_total": 83.63
    }
  ],
  "subtotal": 74.67,
  "total_tax": 8.96,
  "grand_total": 83.63
}
```

---

## 3. Frontend – Dark Neon UI

### Layout (`templates/index.html`)

- **Top center**: large search bar (`#searchInput`) with live suggestions.
- **Left column**: search input and dropdown (`#searchResults`).
- **Right column**: billing panel with:
  - List of items (`#billItems`)
  - Subtotal, GST, grand total labels
  - Buttons: “Generate Bill” and “Print / Download”

### Styling (`static/css/styles.css`)

- Full‑screen dark background with subtle animated radial gradients.
- Neon cyan & purple accents for:
  - Search bar focus halo.
  - Card borders and buttons.
- Soft shadows and rounded panels.
- Simple CSS animations:
  - `fadeInUp` when a bill row is added.
  - Button hover micro‑animations (scale & glow).

### Frontend Logic (`static/js/app.js`)

Key behaviors:

1. **Live search with debounce**
   - On `input` in search box:
     - Wait 300 ms (debounce) then call `GET /api/medicines?q=<query>&limit=20`.
     - Displays results as clickable rows.

2. **Add to bill**
   - Clicking a result:
     - Adds that medicine to a local `state.billItems` array.
     - Renders a row with:
       - Name, brand, strength.
       - Editable `Strips` and `Tablets` fields.
       - Line total (filled from backend).

3. **Dynamic quantities & totals**
   - When quantity inputs change:
     - Frontend updates local state.
     - Calls `POST /api/bill` with current items.
     - Backend returns:
       - Per‑line totals
       - Subtotal, total tax, grand total
     - UI updates summary section & line totals.

4. **Removing items**
   - “Remove” button per row:
     - Removes the line from `state.billItems`.
     - Re‑requests `/api/bill`.

5. **Generate / Print bill**
   - “Generate Bill”:
     - Forces a call to `/api/bill` and shows a toast on success.
   - “Print / Download”:
     - Calls `window.print()`, letting the browser handle print / PDF.

---

## 4. How to Run Locally

### 1. Create and activate a virtualenv (recommended)

```bash
python -m venv .venv

# Windows (PowerShell)
.venv\\Scripts\\Activate.ps1

# macOS / Linux
source .venv/bin/activate
```

### 2. Install dependencies

```bash
pip install -r requirements.txt
```

### 3. Run the Flask app

```bash
python app.py
```

You should see something like:

```text
 * Running on http://127.0.0.1:5000
```

### 4. Open in browser

Go to:

```text
http://127.0.0.1:5000
```

You’ll see:

- Dark neon background.
- Search bar at the top‑left column.
- Billing card in the right column.

Try:

- Type “dolo”, “para”, “azithro” etc. in the search bar.
- Click a result to add to the bill.
- Change strips/tablets – totals will auto‑update.
- Click “Print / Download” to open browser print dialog.

---

## 5. Using a Larger CSV (e.g. 100,000 Medicines)

### Replacing the CSV

1. Prepare a large CSV with **the same headers**:

```csv
id,name,brand,form,strength,price_per_strip,tablets_per_strip,gst_percent
```

2. Save it as:

```text
data/medicines_india.csv
```

3. Restart the Flask app:

```bash
python app.py
```

The `MedicineCatalog` will load all rows into memory at startup.

### Performance Considerations for 100k+ Rows

- **In‑memory search**:
  - 100k rows with simple substring search in Python is generally fine for
    interactive use, especially with the `limit` parameter (default 20).
  - The frontend **never downloads all medicines** – it only requests
    a small search result set.

- **Tips for scaling further**:
  1. **Index fields**:
     - Precompute and store `name_lower` (already done via a property).
     - Optionally build an additional index, e.g. a `dict[prefix] -> List[id]`
       for fast prefix lookup.
  2. **Move to a database**:
     - Replace `MedicineCatalog._load_from_csv()` with queries to:
       - SQLite / PostgreSQL / MySQL with text indexes on `name`.
     - Keep the `MedicineCatalog.search_by_name()` and `get_by_id()` API the same
       so the rest of the app doesn’t change.
  3. **Long‑running process**:
     - Keep the Flask app running so the large CSV is parsed only once at startup.
  4. **Async or background loading**:
     - For very large datasets, you can load the CSV in the background and
       serve a “loading” status until ready.

---

## 6. Swapping CSV for Database Later

Because OOP boundaries are clean:

- Only `MedicineCatalog` currently knows that data comes from CSV.
- To migrate to a DB:
  - Change `MedicineCatalog.__init__` to accept a DB connection instead of a path.
  - Implement `get_by_id` and `search_by_name` with SQL queries.
  - Keep their signatures the same.
- No changes are needed in:
  - Flask routes
  - `Bill` / `BillItem` models
  - Frontend JavaScript

This makes the project a good starting point for a production‑grade medical billing system.


