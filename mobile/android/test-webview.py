"""Exercise the installed release APK on an AVD or USB test installation through the Android UI."""
import argparse
import hashlib
import json
import os
import re
import random
import ssl
import struct
import subprocess
import tempfile
import threading
import time
import uuid
import zlib
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, urlparse

PACKAGE = 'ai.moss.cloudmobile'
ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serial', required=True, help='adb device serial')
    parser.add_argument('--output', type=Path, default=ROOT / 'output/mobile-webview')
    parser.add_argument('--test-app', action='store_true', help='use the separately installed Moss 测试 package (required on USB)')
    parser.add_argument('--app-only', action='store_true', help='stay in Moss and omit the external system picker')
    parser.add_argument('--gallery-roundtrip', action='store_true',
                        help='seed a unique test album and wait for its photo to be selected in the picker')
    args = parser.parse_args()
    if args.gallery_roundtrip and args.app_only:
        parser.error('The gallery round trip requires opening the photo picker.')
    package = PACKAGE + ('.test' if args.test_app else '')
    if not args.test_app and not re.fullmatch(r'emulator-\d+', args.serial):
        parser.error('On USB use the test build with --test-app.')
    args.output.mkdir(parents=True, exist_ok=True)

    def adb(*command, check=True):
        return subprocess.run([os.environ.get('ADB', 'adb'), '-s', args.serial, *command],
                              capture_output=True, check=check, timeout=25).stdout

    def require_app():
        if not (args.app_only or args.gallery_roundtrip):
            return
        focus = adb('shell', 'dumpsys', 'window').decode(errors='replace')
        if not any('mCurrentFocus=' in line and package + '/' in line for line in focus.splitlines()):
            raise RuntimeError('Moss is not the focused app. Device input stopped.')

    def ui_nodes():
        raw = adb('exec-out', 'uiautomator', 'dump', '/dev/tty', check=False)
        start, end = raw.find(b'<?xml'), raw.rfind(b'</hierarchy>')
        if start < 0 or end < start:
            return []
        return list(ET.fromstring(raw[start:end + 12]).iter('node'))

    def tap_node(node):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds')))
        adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))

    def tap(value):
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            nodes = ui_nodes()
            for node in nodes:
                if (args.app_only or args.gallery_roundtrip) and node.get('package') != package:
                    continue
                if (value in [node.get(k) for k in ('resource-id', 'text', 'content-desc')]
                        or node.get('content-desc', '').endswith('，' + value)):
                    require_app()
                    tap_node(node)
                    return
            if value.startswith(('https://localhost:', '编辑localhost:')):
                scroll = next((node for node in nodes if node.get('package') == package
                               and node.get('class') == 'android.widget.ScrollView' and node.get('scrollable') == 'true'), None)
                if scroll is not None:
                    require_app()
                    x, y, right, bottom = map(int, re.findall(r'\d+', scroll.get('bounds')))
                    mid = str((x + right) // 2)
                    adb('shell', 'input', 'swipe', mid, str(bottom - 40), mid, str(y + 40), '350')
            time.sleep(.25)
        raise RuntimeError('Android UI did not expose ' + value)

    def select_avd_image():
        # Only disposable AVDs use this path. The fixture is the only photo there.
        deadline = time.monotonic() + 18
        while time.monotonic() < deadline:
            thumbnails = [node for node in ui_nodes()
                          if 'providers.media' in node.get('package', '')
                          and node.get('resource-id', '').endswith('/icon_thumbnail')]
            if len(thumbnails) == 1:
                tap_node(thumbnails[0])
                return
            if len(thumbnails) > 1:
                raise RuntimeError('Use an AVD with an empty photo library for the picker test.')
            time.sleep(.4)
        raise RuntimeError('The system photo picker did not expose the generated thumbnail.')

    run = uuid.uuid4().hex[:10]
    filename = 'moss-下载 ' + run + '.bin'
    contents = bytes(range(256)) * 1024 + run.encode()
    speech = threading.Event()
    results = {}
    album = 'Moss-' + run
    image_name = album + '.png'
    photo_dir = '/sdcard/DCIM/' + album
    photo_path = photo_dir + '/' + image_name
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    # Some OEM galleries suppress small images. Use phone screenshot dimensions.
    noise = random.Random(42)
    rows = [b'\x00' + noise.randbytes(720 * 3) for _ in range(100)]
    rows += [b'\x00' + b'\x34\x98\x70' * 360 + b'\xff\xff\xff' * 360] * 1180
    pixels = b''.join(rows)
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 720, 1280, 8, 2, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b''))
    image_received = threading.Event()
    speech_done = threading.Event()
    page = r'''<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>body{font:18px sans-serif}button,a{display:block;margin:18px;padding:12px}</style>
      <button onclick="readText()">Read aloud</button>
      <a href="/api/files?download=1" download="FILENAME">Download file</a>
      <button onclick="picker.click()">Choose image</button><input hidden id="picker" type="file" accept="image/*">
      <script>
      const report = values => fetch('/probe', {method:'POST',body:JSON.stringify(values)});
      report({userAgent:navigator.userAgent, displayMedia:typeof navigator.mediaDevices?.getDisplayMedia});
      picker.onchange = async () => {
        const file = picker.files[0];
        // The Android photo picker may expose an opaque display name.
        if (!file || file.size !== IMAGE_BYTES || file.type !== 'image/png') {
          report({imageBytesMatch:false, imageSize:file?.size, imageType:file?.type});
          return;
        }
        const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
        report({imageNamePreserved:file.name === 'IMAGE_NAME', imageSha256:Array.from(sha, n => n.toString(16).padStart(2, '0')).join('')});
      };
      function readText() {
        const lang = navigator.language || 'en-US';
        if (window.mossAndroidSpeech) {
          mossAndroidSpeech.speak({text: lang.startsWith('zh') ? '手机朗读' : 'Mobile speech test',
            lang, onstart: () => report({speech:'started', engine:'android'}),
            onend: () => report({speechEnded:true}), onerror: () => report({speech:'error'})});
          return;
        }
        if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { report({speech:'unavailable'}); return; }
        const u = new SpeechSynthesisUtterance('Mobile speech test'); window.currentUtterance = u;
        u.onstart = () => report({speech:'started'});
        u.onend = () => report({speechEnded:true});
        u.onerror = e => report({speech:e.error});
        speechSynthesis.speak(u);
      }
      </script>'''.replace('FILENAME', filename).replace('IMAGE_NAME', image_name).replace('IMAGE_BYTES', str(len(png))).encode()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            route = urlparse(self.path).path
            if route == '/m':
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.send_header('Set-Cookie', 'fixture=' + run + '; HttpOnly; Secure; SameSite=Strict')
                body = page
            elif route == '/api/files' and self.headers.get('Cookie') == 'fixture=' + run:
                results['authenticatedDownloadRequest'] = True
                self.send_response(200)
                self.send_header('Content-Disposition', "attachment; filename*=UTF-8''" + quote(filename))
                self.send_header('Content-Type', 'application/octet-stream')
                body = contents
            else:
                self.send_error(404)
                return
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            if self.path != '/probe':
                self.send_error(404)
                return
            values = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            results.update(values)
            if 'imageSha256' in values or 'imageBytesMatch' in values:
                results['imageBytesMatch'] = values.get('imageSha256') == hashlib.sha256(png).hexdigest()
                image_received.set()
            if values.get('speechEnded'):
                speech_done.set()
            if 'speech' in values:
                speech.set()
            self.send_response(204)
            self.end_headers()

    if not adb('shell', 'pm', 'path', package).startswith(b'package:'):
        parser.error('Install the Moss APK on the emulator first.')
    results['model'] = adb('shell', 'getprop', 'ro.product.model').decode().strip()
    results['apk'] = adb('shell', 'dumpsys', 'package', package).decode().split('versionName=')[1].splitlines()[0].strip()
    results['sdk'] = adb('shell', 'getprop', 'ro.build.version.sdk').decode().strip()
    with tempfile.TemporaryDirectory(prefix='moss-webview-') as temp, ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
        key, cert = Path(temp) / 'key', Path(temp) / 'cert'
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
                        '-subj', '/CN=localhost', '-keyout', key, '-out', cert], check=True, capture_output=True)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(cert, key)
        server.socket = tls.wrap_socket(server.socket, server_side=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        port = str(server.server_port)
        adb('reverse', 'tcp:' + port, 'tcp:' + port)
        try:
            if args.gallery_roundtrip:
                image_file = Path(temp) / image_name
                image_file.write_bytes(png)
                adb('shell', 'mkdir', '-p', photo_dir)
                adb('push', str(image_file), photo_path)
                adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
                    '-d', 'file://' + photo_path)
                print('Test album and photo: ' + album + '/' + image_name, flush=True)
            adb('shell', 'am', 'start', '-S', '-f', '0x10008000', '-n', package + '/' + PACKAGE + '.MainActivity')
            tap(PACKAGE + ':id/server_add')
            tap(PACKAGE + ':id/server_address')
            require_app()
            adb('shell', 'input', 'text', 'https://localhost:' + port)
            require_app()
            adb('shell', 'input', 'keyevent', '4')
            tap(PACKAGE + ':id/server_save')
            tap('https://localhost:' + port)
            tap('Read aloud')
            speech.wait(12)
            if results.get('speech') == 'started':
                speech_done.wait(12)
            results.setdefault('speech', 'no start or error callback')
            tap('Download file')
            saved = '/sdcard/Download/' + filename
            deadline = time.monotonic() + 8
            while time.monotonic() < deadline:
                if adb('exec-out', 'cat', saved, check=False) == contents:
                    break
                time.sleep(.5)
            downloaded = adb('exec-out', 'cat', saved, check=False)
            results['downloadBytesMatch'] = downloaded == contents
            results['downloadFile'] = filename
            results['downloadBytes'] = len(downloaded)
            results['downloadSha256'] = hashlib.sha256(downloaded).hexdigest()
            if args.app_only:
                results['fileChooser'] = 'skipped (app only)'
            else:
                tap('Choose image')
                deadline = time.monotonic() + 6
                results['fileChooser'] = False
                while time.monotonic() < deadline:
                    activity = adb('shell', 'dumpsys', 'activity', 'activities').decode()
                    if any('esumedActivity' in line and any(pkg in line for pkg in
                           ('documentsui', 'providers.media', 'photopicker', 'ResolverActivity', 'internal.app.ChooserActivity', 'com.huawei.photos', 'com.android.gallery3d')) for line in activity.splitlines()):
                        results['fileChooser'] = True
                        break
                    time.sleep(.25)
                if args.gallery_roundtrip and results['fileChooser']:
                    print('Choose ' + image_name + ' in ' + album, flush=True)
                    if re.fullmatch(r'emulator-\d+', args.serial):
                        select_avd_image()
                    image_received.wait(120)
                    results.setdefault('imageBytesMatch', False)
                elif results['fileChooser']:
                    adb('shell', 'input', 'keyevent', '4')
            # Remove just the local server entry created for this run.
            if (args.app_only or results.get('fileChooser')) and (not args.gallery_roundtrip or results.get('imageBytesMatch')):
                require_app()
                adb('shell', 'input', 'keyevent', '4')
                tap('编辑localhost:' + port)
                tap(PACKAGE + ':id/server_remove')
                tap('确认从列表移除')
        finally:
            if args.gallery_roundtrip:
                adb('shell', 'rm', '-f', photo_path, check=False)
                adb('shell', 'rmdir', photo_dir, check=False)
                adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
                    '-d', 'file://' + photo_path, check=False)
            if re.fullmatch(r'emulator-\d+', args.serial):
                (args.output / 'webview.png').write_bytes(adb('exec-out', 'screencap', '-p'))
            (args.output / 'results.json').write_text(json.dumps(results, indent=2) + '\n')
            adb('reverse', '--remove', 'tcp:' + port)
            server.shutdown()
    print(json.dumps(results, indent=2))
    picker_ok = args.app_only or results.get('fileChooser') is True
    image_ok = not args.gallery_roundtrip or results.get('imageBytesMatch') is True
    passed = (picker_ok and image_ok and results.get('downloadBytesMatch') and results.get('authenticatedDownloadRequest')
              and results.get('speech') == 'started' and results.get('speechEnded'))
    return 0 if passed else 1


if __name__ == '__main__':
    raise SystemExit(main())
