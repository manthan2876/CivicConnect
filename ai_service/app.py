"""CivicConnect multimodal classifier for Hugging Face Spaces.

Exposes a lightweight FastAPI health check route (/health) alongside the
Gradio UI and API endpoints (/classify, /transcribe, /classify_text) at /.
"""
import asyncio
import inspect
import logging
import os

os.environ.setdefault("GRADIO_SSR_MODE", "false")

import spaces  # noqa: E402
from fastapi import FastAPI  # noqa: E402
import gradio as gr  # noqa: E402
import uvicorn  # noqa: E402

try:
    from classifier import (  # noqa: E402
        classify_text,
        get_health_status,
        image_classifier,
        transcribe,
    )
except ImportError:
    from ai_service.classifier import (  # noqa: E402
        classify_text,
        get_health_status,
        image_classifier,
        transcribe,
    )

# Gradio/ZeroGPU can close a short-lived Python 3.10 loop before its
# destructor runs, causing a harmless duplicate self-pipe close warning.
_base_event_loop_del = asyncio.BaseEventLoop.__del__


def _safe_event_loop_del(event_loop):
    try:
        _base_event_loop_del(event_loop)
    except (OSError, ValueError):
        pass


asyncio.BaseEventLoop.__del__ = _safe_event_loop_del

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("civicconnect-space")


def build_demo():
    """Build the queued Gradio Blocks app preserving existing API endpoints."""
    with gr.Blocks(title="CivicConnect Classifier") as blocks:
        gr.Markdown("# CivicConnect Classifier\nImage, voice and text classification for civic reports.")
        with gr.Tab("Image"):
            image_input = gr.Image(type="pil", label="image")
            image_output = gr.Label(num_top_classes=3)
            gr.Button("Classify").click(
                image_classifier.predict, image_input, image_output, api_name="classify"
            )
        with gr.Tab("Voice"):
            audio_input = gr.Audio(type="filepath", label="audio")
            language_input = gr.Dropdown(["auto", "en", "hi", "gu"], value="auto", label="language")
            transcript_output = gr.Textbox(label="transcript")
            gr.Button("Transcribe").click(
                transcribe, [audio_input, language_input], transcript_output, api_name="transcribe"
            )
        with gr.Tab("Text"):
            text_input = gr.Textbox(label="text", lines=4)
            text_output = gr.Label(num_top_classes=3)
            gr.Button("Classify").click(
                classify_text, text_input, text_output, api_name="classify_text"
            )
    return blocks.queue(max_size=20)


def create_app():
    """Mount Gradio at root after registering /health on FastAPI."""
    fastapi_app = FastAPI(
        title="CivicConnect Classifier",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    @fastapi_app.api_route("/health", methods=["GET", "HEAD"])
    async def health_check():
        return get_health_status()

    demo = build_demo()
    # Disable Gradio SSR's Node proxy. Hugging Face restarts the Space through
    # Python, and the proxy can emit invalid-event-loop warnings during shutdown.
    mount_kwargs = {"path": "/"}
    if "ssr_mode" in inspect.signature(gr.mount_gradio_app).parameters:
        mount_kwargs["ssr_mode"] = False
    return gr.mount_gradio_app(fastapi_app, demo, **mount_kwargs)


app = create_app()


def _notify_zerogpu():
    if not os.environ.get("SPACE_ID"):
        return
    try:
        from spaces import zero as spaces_zero
        if hasattr(spaces_zero, "startup"):
            spaces_zero.startup()
    except Exception as error:
        log.warning("ZeroGPU startup hook skipped: %s", error)


if __name__ == "__main__":
    _notify_zerogpu()
    server_name = os.environ.get("GRADIO_SERVER_NAME", "0.0.0.0")
    server_port = int(os.environ.get("GRADIO_SERVER_PORT") or os.environ.get("PORT") or 7860)
    uvicorn.run(app, host=server_name, port=server_port)
