#!/usr/bin/env python3
"""THREADLOCK demo voiceover + synchronised captions.

Produces, inside demo-video/:
  voiceover.mp3   studio neural narration, mixed onto a 54.0 s timeline
  captions.srt    phrase cues derived from exact word-level TTS boundaries
  timeline.json   scene + cue timings consumed by master_video.mjs

Primary engine: edge-tts (en-US-AndrewNeural, free Microsoft Edge neural voice).
Fallback engine: Windows PowerShell System.Speech.Synthesis.SpeechSynthesizer.

Each scene is generated separately and delayed onto its scene start, so the
narration can never drift out of sync with the picture edit.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

TOTAL_SECONDS = 54.0
VOICE = "en-US-AndrewNeural"
FALLBACK_VOICE = "en-US-GuyNeural"
RATE_TIERS = [-10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]

SCENES = [
    {
        "id": "hook",
        "chapter": "01 · DAILY 5×5 VAULT",
        "start": 0.0,
        "end": 9.0,
        "text": (
            "Meet THREADLOCK—a 60-second daily logic puzzle built natively on Devvit Web "
            "that turns every Reddit post into a collective subreddit ritual."
        ),
    },
    {
        "id": "gameplay",
        "chapter": "02 · ZERO-GUESS TRIANGULATION",
        "start": 9.0,
        "speechStart": 8.7,
        "end": 25.0,
        "text": (
            "Every day at zero-zero UTC, all Redditors face the exact same five-by-five "
            "tactical vault. You get six probes to crack four hidden lock nodes. Hit a target "
            "to lock it in and reveal the next bearing; hit resonance to get exact directional "
            "arrows and Manhattan distance—zero guesswork required."
        ),
    },
    {
        "id": "reddit",
        "chapter": "03 · REDDIT FLAIR & SIGNAL CARD",
        "start": 25.0,
        "speechStart": 25.4,
        "end": 41.0,
        "text": (
            "Cracking the vault automatically upgrades your subreddit flair next to your "
            "Snoovatar, extends your daily streak, and unlocks a live community heatmap showing "
            "where the subreddit got baited. One tap posts a spoiler-free Signal Card straight "
            "into the comments."
        ),
    },
    {
        "id": "vision",
        "chapter": "04 · COLLECTIVE HEATMAP",
        "start": 41.0,
        # The chapter cut lands on 41 s; narration waits for the archive return so
        # the closing line finishes inside the 53–54 s window instead of trailing off.
        "speechStart": 43.4,
        "end": 54.0,
        "text": (
            "Bite-sized, mobile-first, and engineered for daily retention and Reddit Developer "
            "Funds. Crack today’s vault on THREADLOCK."
        ),
    },
]

WORD_RE = re.compile(r"[^\s]+")


def log(message: str) -> None:
    print(f"[audio] {message}", flush=True)


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


def probe_duration(path: Path, ffprobe: str) -> float:
    result = run(
        [
            ffprobe,
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=nw=1:nk=1",
            str(path),
        ]
    )
    if result.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {result.stderr.strip()}")
    return float(result.stdout.strip())


# --------------------------------------------------------------------------- #
# edge-tts engine
# --------------------------------------------------------------------------- #


@dataclass
class Word:
    text: str
    start: float  # seconds, scene-relative
    duration: float


@dataclass
class SceneAudio:
    scene: dict
    path: Path
    duration: float
    words: list[Word] = field(default_factory=list)
    rate: int = 0
    speech_start: float = 0.0


async def synth_edge(text: str, out: Path, rate: int, voice: str) -> list[Word]:
    import edge_tts  # imported lazily so the PowerShell fallback can run alone

    try:
        communicate = edge_tts.Communicate(text, voice, rate=f"{rate:+d}%", boundary="WordBoundary")
    except TypeError:  # edge-tts < 7 has no boundary kwarg; boundaries are default there
        communicate = edge_tts.Communicate(text, voice, rate=f"{rate:+d}%")
    words: list[Word] = []
    with open(out, "wb") as handle:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                handle.write(chunk["data"])
            elif chunk["type"] in ("WordBoundary", "SentenceBoundary"):
                words.append(
                    Word(
                        text=str(chunk.get("text", "")),
                        start=float(chunk["offset"]) / 10_000_000.0,
                        duration=float(chunk["duration"]) / 10_000_000.0,
                    )
                )
    return words


def generate_scenes_edge(scenes: list[dict], workdir: Path, ffprobe: str, voice: str) -> list[SceneAudio]:
    generated: list[SceneAudio] = []
    for scene in scenes:
        speech_start = float(scene.get("speechStart", scene["start"]))
        window = scene["end"] - speech_start
        budget = window - 0.45
        best: SceneAudio | None = None
        for rate in RATE_TIERS:
            candidate = workdir / f"{scene['id']}-{rate}.mp3"
            words: list[Word] = []
            for attempt in range(3):
                try:
                    words = asyncio.run(synth_edge(scene["text"], candidate, rate, voice))
                    break
                except Exception as error:  # noqa: BLE001 - network hiccup, retry
                    if attempt == 2:
                        raise
                    log(f"{scene['id']}: synth retry after {error}")
                    asyncio.run(asyncio.sleep(1.2))
            duration = probe_duration(candidate, ffprobe)
            if best is None or duration < best.duration:
                best = SceneAudio(scene=scene, path=candidate, duration=duration, words=words, rate=rate)
            if duration <= budget:
                best = SceneAudio(scene=scene, path=candidate, duration=duration, words=words, rate=rate)
                break
        assert best is not None
        best.path = best.path.with_name(f"{scene['id']}.mp3")
        shutil.copyfile(workdir / f"{scene['id']}-{best.rate}.mp3", best.path)
        log(
            f"{scene['id']}: {best.duration:.2f}s at {best.rate:+d}% "
            f"(window {window:.2f}s, {len(best.words)} word boundaries)"
        )
        if best.duration > window:
            log(f"WARNING: {scene['id']} still exceeds its window; master will duck the tail")
        best.speech_start = float(scene.get("speechStart", scene["start"]))
        generated.append(best)
    return generated


# --------------------------------------------------------------------------- #
# PowerShell fallback engine
# --------------------------------------------------------------------------- #

SPEAK_PS1 = r"""
param([string]$Text, [string]$OutPath, [string]$VoiceName, [int]$Rate)
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try { $synth.SelectVoice($VoiceName) } catch { }
$synth.Rate = [Math]::Max(-10, [Math]::Min(10, [int](($Rate - 6) / 2)))
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$synth.SetOutputToWaveFile($OutPath, $fmt)
$synth.Speak($Text)
$synth.Dispose()
"""


def generate_scenes_powershell(scenes: list[dict], workdir: Path, ffmpeg: str, ffprobe: str) -> list[SceneAudio]:
    script = workdir / "speak.ps1"
    script.write_text(SPEAK_PS1, encoding="utf-8")
    voice = "Microsoft David Desktop"
    generated: list[SceneAudio] = []
    for scene in scenes:
        raw = workdir / f"{scene['id']}-speech.wav"
        out = workdir / f"{scene['id']}.mp3"
        result = run(
            [
                "powershell.exe",
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(script),
                scene["text"],
                str(raw),
                voice,
                "12",
            ]
        )
        if result.returncode != 0 or not raw.exists():
            raise RuntimeError(f"PowerShell speech failed: {result.stderr.strip()}")
        encode = run([ffmpeg, "-y", "-i", str(raw), "-ar", "24000", "-b:a", "192k", str(out)])
        if encode.returncode != 0:
            raise RuntimeError(f"ffmpeg fallback encode failed: {encode.stderr[-800:]}")
        duration = probe_duration(out, ffprobe)
        # No boundary events from SAPI: distribute word timings by character weight.
        tokens = WORD_RE.findall(scene["text"])
        weights = [max(1, len(token)) for token in tokens]
        total_weight = sum(weights) or 1
        cursor = 0.0
        words: list[Word] = []
        for token, weight in zip(tokens, weights):
            span = duration * (weight / total_weight)
            words.append(Word(text=token, start=cursor, duration=span))
            cursor += span
        log(f"{scene['id']}: {duration:.2f}s via System.Speech fallback")
        generated.append(
            SceneAudio(
                scene=scene,
                path=out,
                duration=duration,
                words=words,
                rate=12,
                speech_start=float(scene.get("speechStart", scene["start"])),
            )
        )
    return generated


# --------------------------------------------------------------------------- #
# Captions
# --------------------------------------------------------------------------- #


def group_words(words: list[Word], max_words: int = 8) -> list[list[Word]]:
    groups: list[list[Word]] = []
    current: list[Word] = []
    for word in words:
        current.append(word)
        ends_phrase = word.text.endswith((".", ",", "—", ":", ";", "?", "!"))
        if len(current) >= max_words or (ends_phrase and len(current) >= 4):
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    return groups


def cue_groups(tokens: list[str], max_words: int = 8) -> list[list[str]]:
    groups: list[list[str]] = []
    current: list[str] = []
    for token in tokens:
        current.append(token)
        ends_phrase = token.endswith((".", ",", "—", ":", ";", "?", "!"))
        if len(current) >= max_words or (ends_phrase and len(current) >= 4):
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    return groups


def build_cues(scenes: list[SceneAudio]) -> list[dict]:
    """Caption text keeps the script's punctuation; timings come from TTS boundaries.

    edge-tts reports word boundaries without punctuation and can split em-dash
    compounds, so tokens are aligned to boundaries proportionally instead of by
    exact string match. Word-level precision is preserved to within one word.
    """
    cues: list[dict] = []
    for scene in scenes:
        tokens = WORD_RE.findall(scene.scene["text"])
        if not tokens or not scene.words:
            continue
        start_of_scene = scene.speech_start or float(scene.scene["start"])
        window_end = float(scene.scene["end"]) - 0.05
        boundaries = scene.words
        ratio = len(boundaries) / len(tokens)
        cursor = 0
        for group in cue_groups(tokens):
            first = min(len(boundaries) - 1, int(cursor * ratio))
            last = min(len(boundaries) - 1, int((cursor + len(group) - 1) * ratio))
            cursor += len(group)
            start = start_of_scene + boundaries[first].start
            end = start_of_scene + boundaries[last].start + boundaries[last].duration + 0.2
            end = min(end, window_end)
            text = " ".join(group).strip()
            if not text or end <= start:
                continue
            cues.append({"start": round(start, 3), "end": round(end, 3), "text": text})
    # Never let a cue overlap the next one.
    for current, following in zip(cues, cues[1:]):
        if current["end"] > following["start"] - 0.04:
            current["end"] = max(current["start"] + 0.6, following["start"] - 0.04)
    return cues


def srt_time(seconds: float) -> str:
    millis = int(round(max(0.0, seconds) * 1000))
    hours, millis = divmod(millis, 3_600_000)
    minutes, millis = divmod(millis, 60_000)
    secs, millis = divmod(millis, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def write_srt(cues: list[dict], path: Path) -> None:
    blocks = []
    for index, cue in enumerate(cues, start=1):
        blocks.append(
            f"{index}\n{srt_time(cue['start'])} --> {srt_time(cue['end'])}\n{cue['text']}\n"
        )
    path.write_text("\n".join(blocks), encoding="utf-8")


# --------------------------------------------------------------------------- #
# Mix
# --------------------------------------------------------------------------- #


def mix_scenes(scenes: list[SceneAudio], out: Path, ffmpeg: str, ffprobe: str) -> float:
    inputs: list[str] = []
    chains: list[str] = []
    for index, scene in enumerate(scenes):
        inputs.extend(["-i", str(scene.path)])
        delay_ms = int(round((scene.speech_start or float(scene.scene["start"])) * 1000))
        chains.append(
            f"[{index}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
            f"adelay={delay_ms}:all=1,apad[a{index}]"
        )
    mix_inputs = "".join(f"[a{index}]" for index in range(len(scenes)))
    filter_complex = (
        ";".join(chains)
        + f";{mix_inputs}amix=inputs={len(scenes)}:duration=longest:normalize=0,"
        + f"atrim=0:{TOTAL_SECONDS},asetpts=N/SR/TB,"
        + "loudnorm=I=-16:TP=-1.5:LRA=11[out]"
    )
    command = [
        ffmpeg,
        "-y",
        *inputs,
        "-filter_complex",
        filter_complex,
        "-map",
        "[out]",
        "-t",
        f"{TOTAL_SECONDS}",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-b:a",
        "192k",
        str(out),
    ]
    result = run(command)
    if result.returncode != 0:
        raise RuntimeError(f"ffmpeg mix failed:\n{result.stderr[-1500:]}")
    return probe_duration(out, ffprobe)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ffmpeg", required=True)
    parser.add_argument("--ffprobe", required=True)
    parser.add_argument("--out", default=str(Path("demo-video")))
    parser.add_argument("--voice", default=VOICE)
    args = parser.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="threadlock-audio-") as tmp:
        workdir = Path(tmp)
        try:
            scenes = generate_scenes_edge(SCENES, workdir, args.ffprobe, args.voice)
            engine = "edge-tts"
        except Exception as error:  # noqa: BLE001 - any TTS/network failure falls back
            log(f"edge-tts unavailable ({error}); falling back to Windows System.Speech")
            scenes = generate_scenes_powershell(SCENES, workdir, args.ffmpeg, args.ffprobe)
            engine = "powershell"

        cues = build_cues(scenes)
        voiceover = out_dir / "voiceover.mp3"
        duration = mix_scenes(scenes, voiceover, args.ffmpeg, args.ffprobe)

        write_srt(cues, out_dir / "captions.srt")
        timeline = {
            "duration": round(duration, 3),
            "engine": engine,
            "voice": args.voice if engine == "edge-tts" else "System.Speech",
            "scenes": [
                {
                    "id": scene["id"],
                    "chapter": scene["chapter"],
                    "start": scene["start"],
                    "end": scene["end"],
                    "speechStart": round(item.speech_start or float(scene["start"]), 3),
                    "audioSeconds": round(item.duration, 3),
                    "rate": item.rate,
                }
                for scene, item in zip(SCENES, scenes)
            ],
            "cues": cues,
        }
        (out_dir / "timeline.json").write_text(json.dumps(timeline, indent=2), encoding="utf-8")

    log(f"voiceover {duration:.2f}s, {len(cues)} caption cues, engine {engine}")
    if not 52.0 <= duration <= 54.6:
        log(f"WARNING: duration {duration:.2f}s outside the 52–54.6s target band")
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
