"""Run both entrypoints of the release image on a private Linux Docker network."""
import base64
import hashlib
import http.client
import http.server
import json
from pathlib import Path
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import uuid


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def docker(*args):
    return run("docker", *args)


def cert(directory, name, subject, san):
    subprocess.run(["openssl", "req", "-x509", "-nodes", "-newkey", "rsa:2048",
                    "-days", "1", "-keyout", directory / (name + ".key"),
                    "-out", directory / (name + ".crt"), "-subj", "/CN=" + subject,
                    "-addext", "subjectAltName=" + san], check=True, stderr=subprocess.DEVNULL)


def local(path, data=None, headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=180)
    conn.request("GET" if data is None else "POST", path, data, headers or {})
    resp = conn.getresponse()
    result = resp.status, dict(resp.getheaders()), resp.read()
    conn.close()
    return result


def ok(path, data=None, headers=None):
    status, fields, body = local(path, data, headers)
    assert status == 200, (path, status, body[:1024])
    return fields, body


def admin(path, data=None):
    # Only the test harness has a bind mount of the privileged management socket.
    conn = http.client.HTTPConnection("localhost", timeout=30)
    conn.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    conn.sock.connect(str(directory / "admin" / "admin.sock"))
    conn.request("POST" if data is not None else "GET", path, data)
    resp = conn.getresponse()
    body = resp.read()
    conn.close()
    assert resp.status < 300, (resp.status, body)
    return json.loads(body)


class Control(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/v1/auth/me":
            self.reply(200, {"user": {"id": name, "name": "Gateway test"}})
        elif self.path == "/api/v1/hosts":
            self.reply(200, {"hosts": []})
        else:
            self.reply(404, {})

    def do_POST(self):
        global drop_join_reply
        payload = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if self.path == "/_moss/worker-join":
            status, _, body = local(self.path, payload, {"Authorization": self.headers["Authorization"]})
            if status == 200 and drop_join_reply:
                drop_join_reply = False
                self.close_connection = True
                return
            self.reply(status, json.loads(body))
        elif self.path == "/oidc/token":
            form = urllib.parse.parse_qs(payload.decode())
            digest = hashlib.sha256(form["code_verifier"][0].encode()).digest()
            valid = (base64.urlsafe_b64encode(digest).decode().rstrip("=") == challenge
                     and form["code"] == ["test-code"] and form["redirect_uri"] == [origin + "/api/oidc/callback"])
            self.reply(200 if valid else 401, {"access_token": "test-token", "expires_in": 3600} if valid else {})
        elif self.path == "/api/v1/auth/login":
            self.reply(200, {"access_token": "test-token", "expires_in": 3600})
        else:
            self.reply(404, {})


def wait_gateway():
    global port
    for _ in range(100):
        try:
            port = int(docker("port", gw, "43128/tcp").rsplit(":", 1)[1])
            ok("/healthz")
            return
        except (OSError, AssertionError, ValueError):
            time.sleep(0.1)
    raise RuntimeError("gateway did not become healthy")


def exercise(image, web_image):
    global port, origin, challenge, drop_join_reply
    private = directory / "worker"
    private.mkdir()
    for folder in ("admin", "state"):
        (directory / folder).mkdir()
    docker("network", "create", name)
    cert(directory, "control", "control", "DNS:host.docker.internal")
    bridge = docker("network", "inspect", "-f", "{{(index .IPAM.Config 0).Gateway}}", "bridge")
    server = http.server.ThreadingHTTPServer((bridge, 0), Control)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(directory / "control.crt", directory / "control.key")
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = "https://host.docker.internal:" + str(server.server_port)
    common = ["--network", name, "--read-only", "--cap-drop=ALL", "--add-host",
              "host.docker.internal:host-gateway", "-e", "MOSS_WEB_IMAGE=" + web_image]
    image_id = docker("image", "inspect", "-f", "{{.Id}}", web_image)
    root = Path(__file__).resolve().parents[1]
    run("bash", "-ec", 'source "$1"; prepare_gateway_renderer "$2" "$3"',
        "extract", root / "deploy/server/scripts/common.sh", image_id, directory / "assets")
    renderer = directory / "assets" / image_id.split(":")[1]
    docker("run", "-d", "--name", gw, *common, "--entrypoint", "/usr/local/bin/moss-web-gateway",
           "-p", "127.0.0.1::43128", "-e", "MOSS_WEB_ORIGIN=" + origin, "-e", "MOSS_WEB_AUTH_SERVER=" + origin,
           "-e", "MOSS_LOCAL_WORKER_ENABLED=0", "-e", "MOSS_WEB_IMAGE_ID=" + image_id,
           "-e", "SSL_CERT_FILE=/run/moss-control.crt", "-e", "MOSS_WORKER_ADMIN_SOCKET=/run/admin/admin.sock",
           "-v", str(directory / "control.crt") + ":/run/moss-control.crt:ro",
           "-v", str(directory / "admin") + ":/run/admin", "-v", str(directory / "state") + ":/state",
           "-v", str(renderer) + ":/renderer:ro", image)
    wait_gateway()
    assert ok("/")[1] == (renderer / "index.html").read_bytes()
    assert ok("/m")[1] == (renderer / "m/index.html").read_bytes()
    docker("exec", gw, "moss-web-gateway", "healthcheck")
    assert local("/v1/environments")[0] == 404
    assert local("/internal/login")[0] == 403
    assert local("/api/desktop/login", "{}")[0] == 403
    docker("run", "-d", "--name", worker, *common, "--entrypoint", "sh",
           "--sysctl", "net.ipv4.ip_forward=0", "-v", str(private) + ":/worker",
           "-v", name + "-ws:/state", "-v", name + "-snap:/snapshots",
           "-v", "/var/run/docker.sock:/var/run/docker.sock", image, "-ec",
           "until test -f /worker/start; do sleep 0.1; done; exec /usr/local/bin/moss-cloud-worker")
    # Sign for the address actually allocated to the node on this Docker Engine.
    address = docker("inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", worker)
    cert(private, "server", "test-worker", "IP:" + address)
    (private / "start").touch()
    issued = admin("/workers/tickets", "{}")
    drop_join_reply = True
    for _ in range(10):
        result = subprocess.run(["docker", "exec", worker, "moss-cloud-worker", "join",
                                 "--ticket", issued["ticket"]], capture_output=True)
        if result.returncode == 0:
            break
        time.sleep(0.25)
    assert not drop_join_reply and result.returncode == 0, "Worker could not recover its join"
    for _ in range(30):
        if json.loads(docker("exec", gw, "moss-web-gateway", "workers"))[0]["online"]:
            break
        time.sleep(1)
    assert admin("/workers")[0]["online"]
    print("Shared Alpine image, gateway assets, ticket join and mTLS passed.", flush=True)
    for container, exe in [(gw, "moss-web-gateway"), (worker, "moss-cloud-worker")]:
        assert docker("exec", container, "readlink", "/proc/1/exe") == "/usr/local/bin/" + exe
        docker("exec", container, "sh", "-ec", "test -s /etc/alpine-release && ! command -v node")
    fields, _ = ok("/api/desktop/login", "{}", {"Origin": origin, "Authorization": "Bearer test-token"})
    cookie = fields["Set-Cookie"].split(";")[0]
    headers = {"Cookie": cookie, "Origin": origin}
    row, = admin("/workers/environments")
    assert row["userId"] == name and row["state"] == "ready", row
    assert json.loads(ok("/api/auth", headers=headers)[1])["authenticated"]
    assert ok("/?window=cloud-environment", headers=headers)[1] == (renderer / "index.html").read_bytes()
    generation = str(row["generation"])
    ws = socket.create_connection(("127.0.0.1", port), timeout=10)
    ws.sendall((f"GET /api/ws?generation={generation} HTTP/1.1\r\nHost: 127.0.0.1\r\n"
                f"Origin: {origin}\r\nCookie: {cookie}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n").encode())
    assert ws.recv(4096).startswith(b"HTTP/1.1 101")
    ok("/api/logout", "{}", headers)
    while ws.recv(65536):
        pass
    ws.close()
    assert not json.loads(ok("/api/auth", headers=headers)[1])["authenticated"]
    status, fields, _ = local("/api/login/oidc?returnTo=/m")
    params = urllib.parse.parse_qs(urllib.parse.urlsplit(fields["Location"]).query)
    assert status == 303 and params["code_challenge_method"] == ["S256"]
    challenge = params["code_challenge"][0]
    callback = "/api/oidc/callback?code=test-code&state=" + params["state"][0]
    status, fields, body = local(callback)
    assert status == 303 and fields["Location"] == "/m" and "Max-Age=" in fields["Set-Cookie"], (status, body)
    assert local(callback)[0] == 400
    ok("/api/login", json.dumps({"username": "test", "password": "test"}), {"Origin": origin})
    docker("exec", gw, "moss-web-gateway", "stop", row["id"])
    assert docker("inspect", "-f", "{{.State.Running}}", row["containerId"]) == "false"
    docker("restart", gw)
    wait_gateway()
    ok("/api/desktop/login", "{}", {"Origin": origin, "Authorization": "Bearer test-token"})
    restored, = json.loads(docker("exec", gw, "moss-web-gateway", "list"))
    assert restored["id"] == row["id"] and restored["containerId"] == row["containerId"]
    print("Desktop, password, mobile OIDC/PKCE, Host WebSocket, logout, stop and restart passed.", flush=True)
    server.shutdown()
    server.server_close()


if __name__ == "__main__":
    image, web_image = sys.argv[1:]
    name = "moss-gateway-test-" + uuid.uuid4().hex
    gw, worker = name + "-gw", name + "-worker"
    with tempfile.TemporaryDirectory() as folder:
        directory = Path(folder)
        try:
            exercise(image, web_image)
        finally:
            for container in (gw, worker):
                subprocess.run(["docker", "rm", "-f", container], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            for kind, args in [("container", ["ps", "-aq"]), ("network", ["network", "ls", "-q"]),
                               ("volume", ["volume", "ls", "-q"])]:
                owned = docker(*args, "--filter", "label=io.moss.user=" + name).split()
                if owned:
                    docker(kind, "rm", *(["-f"] if kind == "container" else []), *owned)
            for kind, objects in [("network", [name]), ("volume", [name + "-ws", name + "-snap"])]:
                subprocess.run(["docker", kind, "rm", *objects], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
