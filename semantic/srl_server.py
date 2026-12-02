"""Local syntax service for the Transformer in Transformer kernel.

  Chinese          N-LTP   segmentation, POS, dependency, SRL (A0 / A1)
  German, English  Stanza  Universal Dependencies (nsubj / obj / obl / nmod)

Standard-library HTTP server on 127.0.0.1; models load on first use and are
cached under ~/.dsh-dialectic/models. Nothing leaves the machine except the
first model download.

  GET  /health
  POST /warm      {"lang": "zh" | "de" | "en"}: load an engine ahead of the first question
  POST /analyze   {"text": "...", "engine": "nltp" | "stanza", "lang": "zh" | "de" | "en"}
"""

from __future__ import annotations

import json
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = "127.0.0.1"
PORT = int(os.environ.get("DIALECTIC_SRL_PORT", "8002"))
CACHE = Path(os.environ.get("DIALECTIC_CACHE_DIR", Path.home() / ".dsh-dialectic" / "models"))
HF_CACHE = Path(os.environ.get("HF_HOME", CACHE / "hf"))
STANZA_CACHE = Path(os.environ.get("STANZA_RESOURCES_DIR", CACHE / "stanza"))
os.environ.setdefault("HF_HOME", str(HF_CACHE))
os.environ.setdefault("STANZA_RESOURCES_DIR", str(STANZA_CACHE))

LTP_MODEL = os.environ.get("DIALECTIC_LTP_MODEL", "LTP/small")
STANZA_PACKAGE = os.environ.get("DIALECTIC_STANZA_PACKAGE", "default")
MAX_BODY = 256 * 1024
MAX_SENTENCES = 40
SENTENCE = re.compile(r"[^。！？!?；;\n]+[。！？!?；;]*")

# One lock per engine: loading Stanza must not hold a Chinese question.
_locks = {"nltp": threading.Lock(), "stanza": threading.Lock()}
_ltp = None
_stanza: dict = {}


def load_ltp():
    global _ltp
    if _ltp is None:
        from ltp import LTP

        HF_CACHE.mkdir(parents=True, exist_ok=True)
        _ltp = LTP(LTP_MODEL)
    return _ltp


def load_stanza(lang):
    if lang not in _stanza:
        import stanza

        STANZA_CACHE.mkdir(parents=True, exist_ok=True)
        options = dict(package=STANZA_PACKAGE, processors="tokenize,mwt,pos,lemma,depparse", verbose=False)
        try:
            _stanza[lang] = stanza.Pipeline(lang, dir=str(STANZA_CACHE), download_method=None, **options)
        except Exception:
            stanza.download(lang, model_dir=str(STANZA_CACHE), **options)
            _stanza[lang] = stanza.Pipeline(lang, dir=str(STANZA_CACHE), download_method=None, **options)
    return _stanza[lang]


def split_zh(text):
    return [part.strip() for part in SENTENCE.findall(text) if part.strip()][:MAX_SENTENCES]


def token_span(words, text, used=()):
    """Token range whose surface is `text`; LTP pipelines return text, not indices."""
    for beg in range(len(words)):
        surface = ""
        for end in range(beg, len(words)):
            surface += words[end]
            if surface == text and (beg, end) not in used:
                return beg, end
            if len(surface) >= len(text):
                break
    return None


def read_frames(frames, words):
    rows, seen = [], []
    for frame in frames or []:
        index = frame.get("index")
        if index is None:
            span = token_span(words, str(frame.get("predicate", "")), seen)
            if span is None:
                continue
            seen.append(span)
            index = span[1]
        arguments = []
        for item in frame.get("arguments", []):
            if len(item) >= 4:
                span = (int(item[2]), int(item[3]))
            else:
                span = token_span(words, str(item[1]))
            if span:
                arguments.append({"type": item[0], "beg": span[0], "end": span[1]})
        rows.append({"predicate": int(index), "arguments": arguments})
    return rows


def analyze_zh(text):
    sentences = split_zh(text)
    if not sentences:
        return []
    output = load_ltp().pipeline(sentences, tasks=["cws", "pos", "dep", "srl"])
    rows = []
    for index, sentence in enumerate(sentences):
        words, tags = output.cws[index], output.pos[index]
        dep, frames = output.dep[index], output.srl[index]
        tokens, cursor = [], 0
        for i, word in enumerate(words):
            start = sentence.find(word, cursor)
            start = cursor if start < 0 else start
            cursor = start + len(word)
            tokens.append({
                "id": i + 1, "text": word, "upos": tags[i],
                "head": int(dep["head"][i]), "deprel": dep["label"][i],
                "start": start, "end": cursor,
            })
        rows.append({
            "text": sentence,
            "tokens": tokens,
            "srl": read_frames(frames, words),
        })
    return rows


def analyze_latin(text, lang):
    rows = []
    for sentence in load_stanza(lang)(text).sentences[:MAX_SENTENCES]:
        base = sentence.tokens[0].start_char or 0
        tokens = []
        for token in sentence.tokens:
            for word in token.words:
                start = word.start_char if word.start_char is not None else token.start_char
                end = word.end_char if word.end_char is not None else token.end_char
                tokens.append({
                    "id": word.id, "text": word.text, "upos": word.upos,
                    "head": word.head, "deprel": word.deprel,
                    "start": start - base, "end": end - base,
                })
        rows.append({"text": sentence.text, "tokens": tokens})
    return rows


def language(payload):
    lang = payload.get("lang")
    if payload.get("engine") == "stanza" or lang in ("de", "en"):
        return "de" if lang == "de" else "en"
    return "zh"


def warm(payload):
    lang = language(payload)
    with _locks["nltp" if lang == "zh" else "stanza"]:
        load_ltp() if lang == "zh" else load_stanza(lang)
    return {"ok": True, "lang": lang}


def analyze(payload):
    text = str(payload.get("text") or "")
    lang = language(payload)
    engine = "nltp" if lang == "zh" else "stanza"
    if not text.strip():
        return {"engine": engine, "lang": lang, "sentences": []}
    with _locks[engine]:
        sentences = analyze_zh(text) if lang == "zh" else analyze_latin(text, lang)
    return {"engine": engine, "lang": lang, "sentences": sentences}


class Handler(BaseHTTPRequestHandler):
    server_version = "dialectic-srl"
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        pass

    def reply(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def trusted(self):
        # A web page must not reach the service through DNS rebinding.
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]")
        return host in ("127.0.0.1", "localhost", "::1") and not self.headers.get("Origin")

    def do_GET(self):
        if not self.trusted():
            return self.reply(403, {"ok": False})
        if self.path != "/health":
            return self.reply(404, {"ok": False})
        self.reply(200, {"ok": True, "nltp": _ltp is not None, "stanza": sorted(_stanza)})

    def do_POST(self):
        if not self.trusted():
            return self.reply(403, {"ok": False})
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            return self.reply(413, {"ok": False})
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
            if self.path == "/warm":
                return self.reply(200, warm(payload))
            if self.path == "/analyze":
                return self.reply(200, analyze(payload))
            return self.reply(404, {"ok": False})
        except Exception as error:  # the kernel falls back to its own parser
            print(f"{self.path}: {error!r}", file=sys.stderr, flush=True)
            return self.reply(500, {"ok": False, "error": type(error).__name__})


if __name__ == "__main__":
    print(f"dialectic-srl on http://{HOST}:{PORT}", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
