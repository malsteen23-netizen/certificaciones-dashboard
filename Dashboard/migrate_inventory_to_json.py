import sqlite3
import json
from pathlib import Path

def dict_factory(cursor, row):
    d = {}
    for idx, col in enumerate(cursor.description):
        d[col[0]] = row[idx]
    return d

db_path = Path(r"D:\Proyectos\Inventario_activos_TI\data\inventario.db")
if not db_path.exists():
    print("No existe base de datos")
    exit(0)

conn = sqlite3.connect(db_path)
conn.row_factory = dict_factory
cursor = conn.cursor()

data = {}

# Leer usuarios
try:
    cursor.execute("SELECT * FROM users")
    data["users"] = cursor.fetchall()
except Exception:
    data["users"] = []

# Leer proyectos
try:
    cursor.execute("SELECT * FROM projects")
    data["projects"] = cursor.fetchall()
except Exception:
    data["projects"] = []

# Leer activos
try:
    cursor.execute("SELECT * FROM assets")
    data["assets"] = cursor.fetchall()
except Exception:
    data["assets"] = []

# Leer asignaciones
try:
    cursor.execute("SELECT * FROM assignments")
    data["assignments"] = cursor.fetchall()
except Exception:
    data["assignments"] = []

# Leer historial
try:
    cursor.execute("SELECT * FROM asset_history")
    data["asset_history"] = cursor.fetchall()
except Exception:
    data["asset_history"] = []

conn.close()

with open(r"d:\GitHub\certificaciones-dashboard\Dashboard\inventory_data.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("Datos exportados a inventory_data.json exitosamente.")
