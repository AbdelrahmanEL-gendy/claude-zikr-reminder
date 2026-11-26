"""Cut one recording of the 12 adhkar, read in order with a pause between
each, into sounds/01.mp3 .. sounds/12.mp3. Needs ffmpeg on the PATH.

    python tools/split_recording.py "path/to/recording.m4a"

Options: --noise -35 (dB counted as silence), --gap 0.8 (seconds of silence
that separate two adhkar), --expect 12.
"""

import argparse
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SOUNDS = os.path.join(os.path.dirname(HERE), "sounds")


def speech_spans(src, noise, gap):
    out = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", src, "-af", f"silencedetect=noise={noise}dB:d={gap}", "-f", "null", "-"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stderr
    duration = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out)
    if not duration:
        sys.exit("ffmpeg could not read the file.")
    h, m, s = duration.groups()
    total = int(h) * 3600 + int(m) * 60 + float(s)
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", out)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", out)]
    spans, cursor = [], 0.0
    for i, start in enumerate(starts):
        if start - cursor > 0.25:
            spans.append((cursor, start))
        cursor = ends[i] if i < len(ends) else total
    if total - cursor > 0.25:
        spans.append((cursor, total))
    return spans


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("--noise", type=float, default=-35)
    ap.add_argument("--gap", type=float, default=0.8)
    ap.add_argument("--expect", type=int, default=12)
    args = ap.parse_args()

    spans = speech_spans(args.src, args.noise, args.gap)
    print(f"Found {len(spans)} spoken parts:")
    for i, (a, b) in enumerate(spans, 1):
        print(f"  {i:2}: {a:7.2f}s - {b:7.2f}s  ({b - a:.2f}s)")
    if len(spans) != args.expect:
        sys.exit(f"Expected {args.expect}. Adjust --noise or --gap, nothing was written.")

    os.makedirs(SOUNDS, exist_ok=True)
    for i, (a, b) in enumerate(spans, 1):
        start = max(0.0, a - 0.15)
        length = (b + 0.25) - start
        dest = os.path.join(SOUNDS, f"{i:02}.mp3")
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{start:.3f}", "-t", f"{length:.3f}",
             "-i", args.src, "-af",
             f"loudnorm=I=-18:TP=-2:LRA=7,afade=t=in:d=0.05,afade=t=out:st={max(0.0, length - 0.2):.3f}:d=0.2",
             "-ac", "1", "-ar", "44100", "-b:a", "128k", dest],
            check=True,
        )
        print(f"wrote {dest}")


if __name__ == "__main__":
    main()
