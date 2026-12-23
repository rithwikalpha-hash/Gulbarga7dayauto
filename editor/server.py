"""Local-only editing server; GitHub Pages continues to serve docs/ statically."""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from openpyxl import load_workbook, Workbook
from openpyxl.styles import PatternFill, Font, Alignment
from pathlib import Path
from datetime import date, timedelta
from io import BytesIO
from threading import RLock
import argparse, json, os, tempfile, webbrowser

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "dashboard.json"
LOCK = RLock()
STATUSES = ("Fully Online", "Partially Online", "Offline")
FILES = {
    "/": (ROOT / "editor/index.html", "text/html; charset=utf-8"),
    "/editor/": (ROOT / "editor/index.html", "text/html; charset=utf-8"),
    "/editor/index.html": (ROOT / "editor/index.html", "text/html; charset=utf-8"),
    "/app.js": (ROOT / "editor/app.js", "application/javascript; charset=utf-8"),
    "/editor/app.js": (ROOT / "editor/app.js", "application/javascript; charset=utf-8"),
    "/docs/styles.css": (ROOT / "docs/styles.css", "text/css; charset=utf-8"),
    "/dashboard.json": (DATA, "application/json; charset=utf-8"),
}

def read_state():
    return json.loads(DATA.read_text(encoding="utf-8"))

def save_state(state):
    # Atomic replacement prevents a partially written JSON if a save is interrupted.
    fd, name = tempfile.mkstemp(prefix=".dashboard-", suffix=".tmp", dir=DATA.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False, separators=(",", ":"))
            f.write("\n")
        os.replace(name, DATA)
    finally:
        if os.path.exists(name):
            os.unlink(name)

def process_upload(payload, day):
    day = date.fromisoformat(day).isoformat()
    wb = load_workbook(BytesIO(payload), read_only=True, data_only=True)
    incoming = {}
    try:
        for row in wb.active.iter_rows(min_row=2, values_only=True):
            if len(row) < 22 or row[0] is None or row[21] not in STATUSES:
                continue
            key = str(row[0]).strip()
            if not key:
                continue
            if key in incoming:
                raise ValueError("Duplicate RO ID " + key)
            incoming[key] = (str(row[1] or ""), str(row[3] or ""), row[21])
    finally:
        wb.close()
    if not incoming:
        raise ValueError("No valid status rows found in columns A/B/D/V")
    with LOCK:
        state = read_state()
        data = state["data"]
        dates = sorted(set(data["dates"] + [day]))[-7:]
        if day not in dates:
            raise ValueError("Date is older than the current seven-day window")
        for outlet in data["outlets"].values():
            outlet["statuses"].pop(day, None)
        for key, (name, area, status) in incoming.items():
            outlet = data["outlets"].setdefault(key, {"statuses": {}})
            outlet.update(name=name, area=area)
            outlet["statuses"][day] = status
        for key in list(data["outlets"]):
            outlet = data["outlets"][key]
            outlet["statuses"] = {d:s for d,s in outlet["statuses"].items() if d in dates}
            if not outlet["statuses"]:
                del data["outlets"][key]
        data["dates"] = dates
        save_state(state)
    return f"Updated {day}: {len(incoming)} outlets. Period: {dates[0]} to {dates[-1]}."

def change_approval(req):
    ro = str(req.get("ro", "")).strip()
    start = date.fromisoformat(req.get("start") or "0001-01-01").isoformat()
    end = date.fromisoformat(req.get("end", "")).isoformat()
    if not ro or start > end:
        raise ValueError("Invalid RO ID or approval dates")
    item = {"ro":ro, "start":start, "end":end}
    with LOCK:
        state = read_state()
        approvals = state["approvals"]
        if req.get("action") == "add":
            if ro not in state["data"]["outlets"]:
                raise ValueError("RO ID not found in connectivity records")
            if item not in approvals:
                approvals.append(item)
        elif req.get("action") == "remove":
            if item not in approvals:
                raise ValueError("Approval not found")
            approvals.remove(item)
        else:
            raise ValueError("Unknown approval action")
        save_state(state)
    return "Approval list updated."

def restriction_workbook(ids):
    with LOCK:
        state = read_state()
    data, approvals = state["data"], state["approvals"]
    latest = data["dates"][-1]
    day = (date.fromisoformat(latest) + timedelta(days=1)).isoformat()
    eligible = {ro for ro,o in data["outlets"].items()
                if o["statuses"].get(latest) in STATUSES[1:]
                and not any(a["ro"] == ro and day <= a["end"] for a in approvals)}
    if not isinstance(ids,list) or len(ids)>10000 or any(not isinstance(x,str) or x not in eligible for x in ids) or len(set(ids)) != len(ids):
        raise ValueError("Invalid or approved RO in export list")
    wb = Workbook()
    ws = wb.active
    ws.title = "Load Restriction"
    ws.append(["S.NO","CC CODE","RO NAME","STOP"])
    for n,ro in enumerate(ids,1):
        ws.append([n,ro,str(data["outlets"][ro]["name"]),"STOP"])
        # Treat identifiers/names as literal text, including formula-like strings.
        ws.cell(n+1,2).data_type = "s"
        ws.cell(n+1,3).data_type = "s"
    for c in ws[1]:
        c.fill = PatternFill("solid",fgColor="15334A")
        c.font = Font(color="FFFFFF",bold=True)
        c.alignment = Alignment(horizontal="center")
    for row in ws.iter_rows(min_row=2,max_row=ws.max_row):
        if row[0].row == 1:
            continue
        row[3].fill = PatternFill("solid",fgColor="C00000")
        row[3].font = Font(color="FFFFFF",bold=True)
        for c in row:
            c.alignment=Alignment(vertical="center",horizontal="left" if c.column==3 else "center")
    for col,width in {"A":12,"B":19,"C":48,"D":15}.items():
        ws.column_dimensions[col].width=width
    ws.freeze_panes="A2"
    ws.auto_filter.ref=ws.dimensions
    buf=BytesIO()
    wb.save(buf)
    return buf.getvalue()

class Handler(BaseHTTPRequestHandler):
    def local_request(self):
        port=self.server.server_port
        allowed={f"127.0.0.1:{port}",f"localhost:{port}"}
        host=self.headers.get("Host","")
        origin=self.headers.get("Origin")
        if host not in allowed or (origin is not None and origin != "http://"+host):
            raise ValueError("Local editor requests only")
    def send(self, status, body, mime, filename=None):
        self.send_response(status)
        self.send_header("Content-Type",mime)
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        if filename:
            self.send_header("Content-Disposition",f'attachment; filename="{filename}"')
        self.end_headers()
        self.wfile.write(body)
    def reply(self,status,obj):
        self.send(status,json.dumps(obj).encode("utf-8"),"application/json; charset=utf-8")
    def do_GET(self):
        try:
            self.local_request()
            path=urlparse(self.path).path
            if path not in FILES:
                return self.reply(404,{"error":"Not found"})
            file,mime=FILES[path]
            with LOCK:
                body=file.read_bytes()
            self.send(200,body,mime)
        except Exception as e:
            self.reply(400,{"error":str(e)})
    def do_POST(self):
        try:
            self.local_request()
            url=urlparse(self.path)
            length=int(self.headers.get("Content-Length","0"))
            maximum=15_000_000 if url.path=="/upload" else 100_000
            if length < 2 or length > maximum:
                raise ValueError("Invalid request size")
            payload=self.rfile.read(length)
            if len(payload)!=length:
                raise ValueError("Incomplete request")
            if url.path=="/upload":
                if not self.headers.get("Content-Type","").startswith("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"):
                    raise ValueError("Choose an XLSX file")
                message=process_upload(payload,parse_qs(url.query).get("date",[""])[0])
            elif url.path in ("/approval","/export-restriction"):
                if not self.headers.get("Content-Type","").startswith("application/json"):
                    raise ValueError("Invalid JSON request")
                req=json.loads(payload)
                if url.path=="/export-restriction":
                    return self.send(200,restriction_workbook(req.get("ids",[])),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Load_Restriction.xlsx")
                message=change_approval(req)
            else:
                return self.reply(404,{"error":"Unknown endpoint"})
            self.reply(200,{"message":message})
        except Exception as e:
            self.reply(400,{"error":str(e)})

if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=8000)
    parser.add_argument("--no-browser",action="store_true")
    args=parser.parse_args()
    server=ThreadingHTTPServer(("127.0.0.1",args.port),Handler)
    url=f"http://127.0.0.1:{args.port}/"
    print("Local editor:",url,flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
