# SRL layer (cosine + SRL merged)

The plugin has no separate embedding stage. The lexical funnel computes TF-IDF
cosine, then the 3 candidates + cosine scores are passed to one SRL provider.
The SRL provider adds syntax roles (subject/object/attribute) that cosine alone
cannot provide.

```
coarse cosine -> Ctrl+F -> context-vector -> 3 candidates + cosine
                                                  |
                                                  v
                                     SRL provider (N-LTP/Stanza)
                                                  |
                                                  v
                                     A0/A1 spans + dependency roles
                                                  |
                                                  v
                                table true_topic / inversion evidence
```

## Provider

```js
import { registerSrlProvider } from '@local/dialectic-audit'

registerSrlProvider('my-srl', {
  name: 'my-srl',
  analyze: async ({ text, candidates, cosine, table }) => ({
    refined: candidates.map(c => ({ term: c.term, action: 'keep', similarity: cosine[c.term] || 0 }))
  })
})
```

Built-in `nltp-stanza` router:

- Chinese -> N-LTP on `http://127.0.0.1:8002/analyze`
- German/English -> Stanza on the same endpoint
- Start with:
  ```powershell
  dsh-dialectic\.venv\Scripts\python.exe semantic\srl_server.py
  ```
- Select with `.dsh-dialectic/settings.json`: `"srl": "nltp-stanza"`.

The service is started on `:8002`; models are lazy-loaded on the first
`/analyze` call. The first Chinese/German request may download the model. Until
the service is reachable, the table falls back to structural detection and
`srl.mode = "lexical-only"`.

## What the service returns

Each response includes:

- `tokens`: token/UPOS/deprel/head;
- `sentences[].srl`: N-LTP frames with `A0` (agent) and `A1` (patient);
- `sentences[].dep`: dependency roles (`SBV`, `VOB`, `nsubj`, `obj`, ...);
- `refined`: candidate actions derived from the supplied cosine.

`analyzeTopicRole` uses the SRL `A1` span to pick the displaced/true topic; the
inversion detector uses the same `A0/A1` and dependency data. This is why the
real SRL path changes the matrix rather than only adding candidate scores.

## Install / compatibility

Runtime packages live in `dsh-dialectic/.venv`:

```bash
pip install fastapi uvicorn "ltp==4.2.13" "stanza==1.15.1"
# LTP 4.2.13 requires the older HuggingFace/Transformers tokenizer API.
pip install "transformers==4.36.2" "huggingface_hub==0.19.4" "tokenizers==0.15.2"
```

- N-LTP uses `LTP/small` and the `pipeline(..., tasks=["cws","pos","srl","dep"])` API.
- Stanza uses `tokenize,pos,lemma,depparse` (lemma is a depparse prerequisite).
- Model caches: `.dsh-dialectic/hf-cache` and `.dsh-dialectic/stanza-cache`.
- `sentence-transformers` may report a dependency conflict with the pinned
  hub/transformers versions; it is not used by this plugin.
