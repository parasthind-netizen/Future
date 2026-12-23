"""Makes pictures with a free, open-source model on this computer.

server/local-ai.js starts this once and keeps it running: one JSON job per
line on stdin, one JSON result per line on stdout. Progress and warnings go
to stderr, so the server console shows the model download the first time.
"""
import argparse
import base64
import io
import json
import os
import random
import sys
import time


def say(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="SimianLuo/LCM_Dreamshaper_v7")
    ap.add_argument("--steps", type=int, default=4)
    ap.add_argument("--width", type=int, default=512)
    ap.add_argument("--height", type=int, default=640)
    ap.add_argument("--decoder", choices=["tiny", "full"], default=None, help="tiny is ~15x faster on a processor; default: tiny on a processor, full on a graphics card")
    ap.add_argument("--warmup", help="make one test picture, save it to this path, then exit")
    args = ap.parse_args()

    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

    import torch
    from diffusers import AutoencoderTiny, DiffusionPipeline
    from diffusers.utils import logging as diffusers_logging
    from transformers.utils import logging as transformers_logging

    diffusers_logging.set_verbosity_error()
    transformers_logging.set_verbosity_error()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32
    if device == "cpu":
        torch.set_num_threads(int(os.environ.get("LOCAL_AI_THREADS") or os.cpu_count() or 4))
        torch.set_flush_denormal(True)
    say({"status": "loading", "device": device})
    started = time.time()
    def load(cls, name, **kw):
        # Use the downloaded copy without asking the internet first, so a flaky or
        # absent connection never stops the model; download only what is missing.
        try:
            return cls.from_pretrained(name, local_files_only=True, **kw)
        except Exception:  # noqa: BLE001 - not downloaded yet, or incomplete
            return cls.from_pretrained(name, **kw)

    pipe = load(DiffusionPipeline, args.model, dtype=dtype, use_safetensors=True)
    if (args.decoder or ("full" if device == "cuda" else "tiny")) == "tiny":
        # Tiny AutoEncoder (MIT): the same picture in a fraction of the time.
        pipe.vae = load(AutoencoderTiny, "madebyollin/taesd", dtype=dtype)
    pipe.to(device)
    if device == "cpu":
        pipe.unet.to(memory_format=torch.channels_last)
    pipe.set_progress_bar_config(disable=True)
    say({"ready": True, "device": device, "model": args.model, "seconds": round(time.time() - started, 1)})

    def make(prompt, guidance, seed):
        generator = torch.Generator(device).manual_seed(seed)
        out = pipe(
            prompt=prompt,
            num_inference_steps=args.steps,
            guidance_scale=guidance,
            width=args.width,
            height=args.height,
            generator=generator,
            output_type="pil",
        )
        flags = getattr(out, "nsfw_content_detected", None)
        return out.images[0], bool(flags and flags[0])

    def job(j):
        started = time.time()
        seed = int(j.get("seed") or random.randrange(2**31))
        image, flagged = None, True
        # The safety filter has false alarms; a different seed usually clears them.
        for attempt in range(3):
            image, flagged = make(j["prompt"], float(j.get("guidance", 8.0)), seed + attempt)
            if not flagged:
                break
        result = {"id": j.get("id"), "flagged": flagged, "seconds": round(time.time() - started, 1)}
        if not flagged:
            buf = io.BytesIO()
            image.save(buf, format="PNG")
            result["image"] = base64.b64encode(buf.getvalue()).decode()
        return result

    if args.warmup:
        result = job({"prompt": "a cup of tea on a sunny windowsill, soft watercolour illustration"})
        if result.get("image"):
            with open(args.warmup, "wb") as f:
                f.write(base64.b64decode(result.pop("image")))
        say({"warmup": True, **result})
        return

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        j = None
        try:
            j = json.loads(line)
            say(job(j))
        except Exception as err:  # noqa: BLE001 - report anything, keep serving
            say({"id": j.get("id") if isinstance(j, dict) else None, "error": f"{type(err).__name__}: {err}"})


if __name__ == "__main__":
    main()
