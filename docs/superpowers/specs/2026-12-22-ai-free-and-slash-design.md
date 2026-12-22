# Free AI and AI in the / menu

## Why

The assistant needs an API key, which most people do not have, and its quick actions appear only after selecting text. It should be free to start and reachable while typing.

## Approaches

| Way | Gets | Costs |
|---|---|---|
| Online free services | Quick to build, strong Persian | The user signs up for a key, daily limits, may block some countries |
| Offline model | No account, private, works offline | A download of a few GB, slow on weak computers, weaker Persian |
| Ollama helper | Little code | The user installs another program |

Picked: online services first, then the offline model.

## Step 1: AI in the / menu

- `/fix`, `/rewrite`, `/shorter`, `/translate`, `/continue` work on the current paragraph, with no selecting. Persian names match too.
- `/summary` reads the whole note and puts the result below the paragraph.
- `/ai` opens a box for your own request on the current paragraph.
- Results appear in the existing card: Replace, Put below, Retry, Discard. Nothing changes until you press one.
- Opened files offer replace only, never formatted blocks.
- With no assistant set up, choosing a command opens the AI settings.

## Step 2: free online services

- AI settings get OpenRouter, Groq and Gemini beside the current providers, each with its address filled in and a link to get a key.
- OpenRouter lists only its free models. Groq and Gemini list what the key allows, and the hint says limits apply.
- Keys stay in the system keyring, one per service.
- Errors for a reached limit or a blocked country are shown in plain words.

## Step 3: offline model

- One button downloads it, like the voice models. Nothing is downloaded before that.
- It runs as a separate llama.cpp server process on 127.0.0.1, shipped with the installer. Linking llama.cpp into the app beside whisper.cpp would clash, since both carry their own copy of ggml.
- It starts on first use and stops with the app.
- The model is chosen only after comparing small candidates on Persian fix, rewrite and summary. If none is good enough, step 3 is reported back instead of shipped.

## Not doing

- No shared or built-in API key.
- No text leaves the computer unless the user chose an online service and ran a command.
