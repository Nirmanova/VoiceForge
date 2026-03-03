"""
Build VoiceForge-Backend.exe with PyInstaller.
Run from project root: python backend/build_backend.py
Requires: pip install pyinstaller
Output: dist-backend/VoiceForge-Backend.exe
"""
import subprocess
import sys
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

# Windows uses semicolon in --add-data; Unix uses colon
SEP = ";" if sys.platform == "win32" else ":"

cmd = [
    sys.executable, "-m", "PyInstaller",
    "--onefile",
    "--name", "VoiceForge-Backend",
    "--distpath", "dist-backend",
    "--workpath", "build-pyinstaller",
    "--specpath", "build-pyinstaller",
    f"--add-data=backend/routers{SEP}routers",
    f"--add-data=backend/services{SEP}services",
    "--hidden-import", "uvicorn.logging",
    "--hidden-import", "uvicorn.loops",
    "--hidden-import", "uvicorn.loops.auto",
    "--hidden-import", "uvicorn.protocols",
    "--hidden-import", "uvicorn.protocols.http",
    "--hidden-import", "uvicorn.protocols.http.auto",
    "--hidden-import", "uvicorn.protocols.websockets",
    "--hidden-import", "uvicorn.protocols.websockets.auto",
    "--hidden-import", "uvicorn.lifespan",
    "--hidden-import", "uvicorn.lifespan.on",
    "--hidden-import", "fastapi",
    "--hidden-import", "pydub",
    "--hidden-import", "noisereduce",
    "--hidden-import", "httpx",
    "--hidden-import", "sarvamai",
    "--collect-all", "uvicorn",
    "--collect-all", "fastapi",
    "--noconfirm",
    "backend/main.py",
]
subprocess.run(cmd, check=True)
print("VoiceForge-Backend.exe built in dist-backend/")
