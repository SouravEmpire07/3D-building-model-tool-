"""Turn a saved execute_sql result (MCP JSON) into the rows it carries.
Usage: python -I extract.py <saved-result.txt> <out.json>"""
import json, re, sys
raw = open(sys.argv[1], encoding='utf-8').read()
try:
    outer = json.loads(raw)
    text = outer['result'] if isinstance(outer, dict) else raw
except json.JSONDecodeError:
    text = raw
m = re.search(r'<untrusted-data-[^>]+>\s*(\[.*\])\s*</untrusted-data-', text, re.S)
rows = json.loads(m.group(1))
json.dump(rows, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(rows), 'rows')
