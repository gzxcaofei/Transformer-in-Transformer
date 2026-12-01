"""N-LTP (Chinese) + Stanza (German/English) SRL/dependency service.

Install:
  pip install -U fastapi uvicorn ltp stanza

Run:
  python semantic/srl_server.py

The plugin's default `nltp-stanza` provider routes Chinese to N-LTP and
German/English to Stanza on :8002. Models are lazy-loaded into the workspace
cache on first use.
"""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI
from pydantic import BaseModel

WORKSPACE = Path(__file__).resolve().parent.parent.parent
CACHE_ROOT = Path(os.environ.get("DIALECTIC_CACHE_DIR", WORKSPACE / ".dsh-dialectic"))
HF_CACHE = Path(os.environ.get("HF_HOME", CACHE_ROOT / "hf-cache"))
STANZA_DIR = Path(os.environ.get("STANZA_RESOURCES_DIR", CACHE_ROOT / "stanza-cache"))
HF_CACHE.mkdir(parents=True, exist_ok=True)
STANZA_DIR.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("HF_HOME", str(HF_CACHE))
os.environ.setdefault("TRANSFORMERS_CACHE", str(HF_CACHE))
os.environ.setdefault("STANZA_RESOURCES_DIR", str(STANZA_DIR))

app = FastAPI(title="dialectic-srl")

_nltp = None
_stanza: dict[str, object] = {}


class AnalyzeRequest(BaseModel):
    text: str
    engine: str = "nltp"
    candidates: list[dict] = []
    cosine: dict[str, float] = {}
    table: dict = {}


def candidate_actions(req: AnalyzeRequest):
    actions = []
    for candidate in req.candidates:
        term = candidate.get("term", "")
        score = float(req.cosine.get(term, candidate.get("score", 0)) or 0)
        actions.append({
            "term": term,
            "type": candidate.get("type"),
            "similarity": round(score, 4),
            "action": "boost" if score >= 0.5 else "keep",
        })
    return actions


def get_nltp():
    global _nltp
    if _nltp is None:
        from ltp import LTP

        _nltp = LTP("LTP/small")
    return _nltp


def get_stanza(lang: str):
    import stanza

    if lang not in _stanza:
        stanza.download(lang, model_dir=str(STANZA_DIR), processors="tokenize,pos,lemma,depparse", verbose=False)
        _stanza[lang] = stanza.Pipeline(
            lang,
            dir=str(STANZA_DIR),
            processors="tokenize,pos,lemma,depparse",
            download_method=None,
            verbose=False,
        )
    return _stanza[lang]


def nltp_payload(req: AnalyzeRequest):
    ltp = get_nltp()
    output = ltp.pipeline(req.text, tasks=["cws", "pos", "srl", "dep"])
    words = list(output.cws or [])
    pos = list(output.pos or [])
    dep = output.dep or {}
    heads = list(dep.get("head", [])) if isinstance(dep, dict) else []
    labels = list(dep.get("label", [])) if isinstance(dep, dict) else []

    tokens = []
    for index, word in enumerate(words):
        tokens.append({
            "id": index + 1,
            "text": word,
            "upos": pos[index] if index < len(pos) else None,
            "deprel": labels[index] if index < len(labels) else None,
            "head": heads[index] if index < len(heads) else None,
        })

    frames = []
    for frame in output.srl or []:
        arguments = []
        for argument in frame.get("arguments", []):
            if len(argument) >= 4:
                arguments.append({
                    "type": argument[0],
                    "beg": int(argument[2]),
                    "end": int(argument[3]),
                })
        frames.append({
            "predicate": int(frame.get("index", -1)),
            "arguments": arguments,
        })

    sentence = {
        "text": "".join(words),
        "tokens": tokens,
        "srl": frames,
        "dep": [
            {"id": token["id"], "head": token["head"], "rel": token["deprel"]}
            for token in tokens
        ],
    }
    return {
        "engine": "nltp",
        "tokens": words,
        "srl": frames,
        "dep": dep,
        "sentences": [sentence],
        "refined": candidate_actions(req),
    }


def stanza_lang(text: str) -> str:
    if any(ch in text for ch in "äöüßÄÖÜ"):
        return "de"
    words = {word.strip(".,;:!?()[]{}\"'").lower() for word in text.split()}
    german = {"der", "die", "das", "und", "ist", "sind", "ein", "eine", "einer", "des", "von", "mit", "als", "nicht", "sich", "wird", "durch", "auch", "zu", "den", "dem"}
    return "de" if words & german else "en"


def stanza_payload(req: AnalyzeRequest):
    lang = stanza_lang(req.text)
    doc = get_stanza(lang)(req.text)
    tokens = []
    sentences = []
    for sentence in doc.sentences:
        sentence_tokens = []
        for word in sentence.words:
            token = {
                "id": word.id,
                "text": word.text,
                "upos": word.upos,
                "deprel": word.deprel,
                "head": word.head,
            }
            tokens.append(token)
            sentence_tokens.append(token)
        sentences.append({
            "text": sentence.text,
            "tokens": sentence_tokens,
            "dep": [
                {"id": token["id"], "head": token["head"], "rel": token["deprel"]}
                for token in sentence_tokens
            ],
        })
    return {
        "engine": "stanza",
        "lang": lang,
        "tokens": tokens,
        "sentences": sentences,
        "refined": candidate_actions(req),
    }


@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    if req.engine == "nltp":
        return nltp_payload(req)
    return stanza_payload(req)


@app.get("/health")
def health():
    return {
        "ok": True,
        "engines": ["nltp", "stanza"],
        "cache": str(CACHE_ROOT),
        "nltp_loaded": _nltp is not None,
        "stanza_loaded": sorted(_stanza.keys()),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8002)
