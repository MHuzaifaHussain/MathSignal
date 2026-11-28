# Writes erf-table.json: CPython's math.erf at x = k/100 for k from -600 to 600, the reference the erf port in
# src/components/react/functionCurve/erf.ts is checked against (decision 0026). Run once with CPython 3.13, stdlib only:
#   python scripts/fixtures/make-erf-table.py
import json
import math
from pathlib import Path

TABLE_PATH = Path(__file__).with_name('erf-table.json')

TABLE_PATH.write_text(json.dumps([math.erf(k / 100) for k in range(-600, 601)]), encoding='utf-8')
