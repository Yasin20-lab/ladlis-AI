"""Summarize the isolated Chrome benchmark. No chat text, recordings or identifiers."""

from pathlib import Path
from math import ceil
from statistics import median
from collections import defaultdict, Counter
import json


def rows(tag):
    root = Path(".cache") / ("bench-" + tag)
    calls = defaultdict(list)
    for line in root.with_suffix(".server").read_text().splitlines():
        data = json.loads(line)
        calls[data["case"]].extend(data["calls"])
    results = []
    for line in root.with_suffix(".jsonl").read_text().splitlines():
        d = json.loads(line)
        case = d["id"]
        models = calls[case]
        offset = (d.get("end") or 0) if d["mic"] else 0
        trace = d.get("trace", {})

        def delay(field, origin=offset):
            if field in d and origin is not None:
                return round(d[field] - origin, 1)

        pcm = d.get("pcm")
        if trace.get("segments"):
            pcm = next(
                (
                    seg["pcm"] + d.get("request", 0) - trace.get("submission", 0)
                    for seg in trace["segments"]
                    if "pcm" in seg
                ),
                None,
            )
        first = next(
            (
                c["first"]
                for c in models
                if "tts" not in c["model"] and c["first"] is not None
            ),
            None,
        )
        succeeded = bool(d.get("complete") and d.get("sound"))
        row = dict(
            id=case,
            language=d["group"],
            mic=d["mic"],
            activation=d.get("activation"),
            vad=delay("request") if d["mic"] else None,
            recognition=delay("stt"),
            firstToken=first,
            firstText=delay("first") if d.get("complete") else None,
            firstSentence=delay("sentence"),
            memory=d.get("memory"),
            fullReply=delay("complete"),
            speechStart=delay("tts"),
            audioData=round(pcm - offset, 1) if pcm is not None else None,
            firstAudio=delay("sound") if succeeded else None,
            textToAudio=delay("sound", d.get("first")) if succeeded else None,
            early=bool(d.get("complete") and d.get("tts") and d["tts"] < d["complete"]),
            audioRoute=d.get("native")
            or next(
                (
                    m["model"]
                    for m in models
                    if "tts" in m["model"] and m["first"] is not None
                ),
                None,
            ),
            status="started"
            if succeeded
            else "no audio"
            if d.get("complete")
            else "no reply",
            requests=d["ttsCalls"],
            calls=models,
        )
        results.append(row)
    return results


def quant(data, key):
    values = sorted(row[key] for row in data if row[key] != None)
    if not values:
        return "—"
    return f"{median(values):.0f}/{values[ceil(0.95 * len(values)) - 1]:.0f} ({len(values)})"


if __name__ == "__main__":
    table = []
    data = {}
    for tag in ["before", "after"]:
        r = data[tag] = rows(tag)
        print(
            tag,
            len(r),
            Counter(v["status"] for v in r),
            Counter(c["status"] for v in r for c in v["calls"]),
        )
        print(
            "early",
            sum(v["early"] for v in r),
            "of",
            sum(bool(v["requests"]) for v in r),
        )
        for key in [
            "activation",
            "vad",
            "recognition",
            "firstToken",
            "firstText",
            "firstSentence",
            "memory",
            "fullReply",
            "speechStart",
            "audioData",
            "firstAudio",
            "textToAudio",
        ]:
            groups = [
                [v for v in r if v["language"] == lang] for lang in ("bn", "hi", "en")
            ]
            groups += [[v for v in r if v["mic"] == flag] for flag in (False, True)] + [
                r[:1],
                r[1:],
            ]
            table.append(
                "| "
                + " | ".join([tag, key] + [quant(group, key) for group in groups])
                + " |"
            )
        print(
            "audio by language",
            [
                (lang, quant([v for v in r if v["language"] == lang], "firstAudio"))
                for lang in ("bn", "hi", "en")
            ],
        )
        print(
            "typed",
            [
                (k, quant([v for v in r if not v["mic"]], k))
                for k in ["firstText", "textToAudio", "firstAudio", "fullReply"]
            ],
        )
        print(
            "mic",
            [
                (k, quant([v for v in r if v["mic"]], k))
                for k in ["recognition", "firstText", "firstAudio", "fullReply"]
            ],
        )
    Path("tests/latency.json").write_text(json.dumps(data, indent=2), encoding="utf8")
    Path("tests/timings.md").write_text(
        """# Chrome timing samples

Milliseconds shown as median / nearest-rank p95 (number of observations). A dash means there was no usable observation. Each run starts one server, one browser and one conversation. The first request is cold and all later requests are warm. Individual language columns combine typed and recorded turns. For voice, the time origin is the end of the injected question, for text it is submission. Activation measures synthetic input startup only. First token is time from the successful SDK request to the first non-empty model chunk, measured at the server. Recognition is time to a transcript in the combined stream. Full reply is the end of the chat stream. First audio measures the first non-silent Web Audio sample or native speech start event. Data excludes unavailable measurements and failed replies. Consult latency.json for every trial including errors.

| Version | Stage | Bengali | Hindi | English | Typed | Mic | Cold | Warm |
|---|---|---|---|---|---|---|---|---|
"""
        + "\n".join(table)
        + "\n",
        encoding="utf8",
    )
