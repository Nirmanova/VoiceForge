' StartVoiceForge.vbs — Hidden launcher for VoiceForge
' Runs backend, Vite, and Electron without any visible command prompt windows.
' Double-click this file (or run via the .bat) for a clean launch.

Option Explicit

Dim objShell, objFSO, strDir, buildResult

Set objShell = CreateObject("WScript.Shell")
Set objFSO   = CreateObject("Scripting.FileSystemObject")

strDir = objFSO.GetParentFolderName(WScript.ScriptFullName)

' ── 1. Kill leftover processes from a previous session ──
objShell.Run "taskkill /F /IM python.exe /T", 0, True
objShell.Run "taskkill /F /IM electron.exe /T", 0, True
WScript.Sleep 1000

' ── 2. Ensure node_modules exist (hidden, wait) so npm run works on first launch ──
objShell.Run "cmd /c cd /d """ & strDir & """ && npm install", 0, True

' ── 3. Install / update Python dependencies (hidden, wait) ──
objShell.Run "cmd /c cd /d """ & strDir & """ && pip install -r backend\requirements.txt -q", 0, True

' ── 4. Start Python backend (hidden, don't wait) ──
objShell.Run "cmd /c cd /d """ & strDir & "\backend"" && python main.py", 0, False
WScript.Sleep 3000

' ── 5. Start Vite dev server (hidden, don't wait) ──
objShell.Run "cmd /c cd /d """ & strDir & """ && npm run dev:vite", 0, False

' ── 6. Poll until Vite is ready (HTTP check, max 60 s) ──
Dim viteReady, attempts
viteReady = False
attempts  = 0

Do While Not viteReady And attempts < 30
    WScript.Sleep 2000
    attempts = attempts + 1
    On Error Resume Next
    Dim http
    Set http = CreateObject("WinHttp.WinHttpRequest.5.1")
    http.SetTimeouts 2000, 2000, 2000, 2000
    http.Open "GET", "http://localhost:5000", False
    http.Send
    If Err.Number = 0 Then
        If http.Status = 200 Then viteReady = True
    End If
    On Error GoTo 0
    Set http = Nothing
Loop

If Not viteReady Then
    MsgBox "Vite dev server did not start within 60 seconds." & vbCrLf & _
           "Check that Node.js and npm are installed.", _
           vbExclamation, "VoiceForge"
    CleanupAll
    WScript.Quit 1
End If

' ── 7. Build Electron main process (hidden, wait for completion) ──
buildResult = objShell.Run("cmd /c cd /d """ & strDir & """ && npm run build:electron", 0, True)

If buildResult <> 0 Then
    MsgBox "Electron build failed (exit code " & buildResult & ")." & vbCrLf & _
           "Run StartVoiceForge-debug.bat to see the error output.", _
           vbExclamation, "VoiceForge"
    CleanupAll
    WScript.Quit 1
End If

' ── 8. Launch Electron (hidden cmd, Electron GUI appears normally) ──
'    This blocks until the user closes the Electron window.
objShell.Run "cmd /c cd /d """ & strDir & """ && npm run dev:electron", 0, True

' ── 9. Cleanup when Electron exits ──
CleanupAll
WScript.Quit 0


' ────────────────────────────────────────────────────────────
'  Targeted cleanup — kills only VoiceForge-related processes
' ────────────────────────────────────────────────────────────
Sub CleanupAll()
    On Error Resume Next
    Dim wmi, procs, proc

    Set wmi = GetObject("winmgmts:\\.\root\cimv2")

    ' Kill the Python backend (only processes running main.py)
    Set procs = wmi.ExecQuery( _
        "SELECT * FROM Win32_Process WHERE Name='python.exe' " & _
        "AND CommandLine LIKE '%main.py%'")
    For Each proc In procs
        proc.Terminate
    Next

    ' Kill Vite node processes
    Set procs = wmi.ExecQuery( _
        "SELECT * FROM Win32_Process WHERE " & _
        "(Name='node.exe' OR Name='cmd.exe') " & _
        "AND CommandLine LIKE '%dev:vite%'")
    For Each proc In procs
        proc.Terminate
    Next

    On Error GoTo 0
End Sub
