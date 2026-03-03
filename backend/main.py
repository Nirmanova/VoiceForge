import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from routers import health, stt, llm, context

app = FastAPI(title="VoiceForge Backend", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router, prefix="/api")
app.include_router(stt.router, prefix="/api/stt")
app.include_router(llm.router, prefix="/api/llm")
app.include_router(context.router, prefix="/api/context")


@app.post("/api/test-key")
async def test_api_key(data: dict):
    provider = (data.get("provider") or "").strip().lower()
    api_key = (data.get("api_key") or "").strip()
    key_type = data.get("type", "stt")

    if provider in ("local_whisper", "indic_whisper"):
        return {"success": True, "message": "No API key required for this provider"}

    if not api_key:
        return {"success": False, "message": "No API key provided"}

    try:
        import httpx
        async with httpx.AsyncClient(timeout=10) as client:
            if provider == "openai":
                resp = await client.get(
                    "https://api.openai.com/v1/models",
                    headers={"Authorization": f"Bearer {api_key}"},
                )
                if resp.status_code == 200:
                    return {"success": True, "message": "OpenAI API key is valid"}
                return {"success": False, "message": f"Invalid key: {resp.status_code}"}

            elif provider == "groq":
                resp = await client.get(
                    "https://api.groq.com/openai/v1/models",
                    headers={"Authorization": f"Bearer {api_key}"},
                )
                if resp.status_code == 200:
                    return {"success": True, "message": "Groq API key is valid"}
                return {"success": False, "message": f"Invalid key: {resp.status_code}"}

            elif provider == "anthropic":
                resp = await client.get(
                    "https://api.anthropic.com/v1/models",
                    headers={
                        "x-api-key": api_key,
                        "anthropic-version": "2023-06-01",
                    },
                )
                if resp.status_code == 200:
                    return {"success": True, "message": "Anthropic API key is valid"}
                return {"success": False, "message": f"Invalid key: {resp.status_code}"}

            elif provider == "gemini":
                resp = await client.get(
                    f"https://generativelanguage.googleapis.com/v1beta/models?key={api_key}"
                )
                if resp.status_code == 200:
                    return {"success": True, "message": "Gemini API key is valid"}
                return {"success": False, "message": f"Invalid key: {resp.status_code}"}

            elif provider == "sarvam":
                return {"success": True, "message": "Sarvam key saved (validation requires audio)"}

            elif provider == "elevenlabs":
                resp = await client.get(
                    "https://api.elevenlabs.io/v1/user",
                    headers={"xi-api-key": api_key},
                )
                if resp.status_code == 200:
                    return {"success": True, "message": "ElevenLabs API key is valid"}
                return {"success": False, "message": f"Invalid key: {resp.status_code}"}

            return {"success": True, "message": f"Key saved for {provider}"}

    except Exception as e:
        return {"success": False, "message": f"Connection error: {str(e)}"}


# Serve built frontend static files (production)
dist_dir = os.path.join(os.path.dirname(__file__), "..", "dist")
if os.path.isdir(dist_dir):
    app.mount("/assets", StaticFiles(directory=os.path.join(dist_dir, "assets")), name="assets")

    @app.get("/{path:path}")
    async def serve_spa(path: str):
        if path.startswith("api/"):
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="Not found")
        index_path = os.path.join(dist_dir, "index.html")
        return FileResponse(index_path)


if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)
