import http.server
import os
import signal
import socket
import subprocess
import sys


PORT = 8000


def port_is_open(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        return sock.connect_ex(("127.0.0.1", port)) == 0


def listening_pids(port):
    result = subprocess.run(
        ["lsof", "-ti", f"TCP:{port}", "-sTCP:LISTEN"],
        capture_output=True,
        text=True,
        check=False,
    )
    return [int(line) for line in result.stdout.splitlines() if line.strip().isdigit()]


def stop_existing_server(port):
    for pid in listening_pids(port):
        if pid == os.getpid():
            continue
        os.kill(pid, signal.SIGTERM)


def main():
    if port_is_open(PORT):
        stop_existing_server(PORT)

    server = http.server.ThreadingHTTPServer(("", PORT), http.server.SimpleHTTPRequestHandler)
    print(f"Serving at http://127.0.0.1:{PORT}/")
    print("Press Ctrl+C to stop.")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    try:
        main()
    except PermissionError:
        print("Failed to stop the existing server. Run: lsof -nP -iTCP:8000 -sTCP:LISTEN")
        sys.exit(1)
