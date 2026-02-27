# Workflow Orchestration

## 1. Plan Node Default

- Enter plan mode for ANY non-trivial task (3+ steps or architectural decisions)
- If something goes sideways, STOP and re-plan immediately – don't keep pushing
- Use plan mode for verification steps, not just building
- Write detailed specs upfront to reduce ambiguity

## 2. Subagent Strategy

- Use subagents liberally to keep main context window clean
- Offload research, exploration, and parallel analysis to subagents
- For complex problems, throw more compute at it via subagents
- One task per subagent for focused execution

## 3. Self-Improvement Loop

- After ANY correction from the user: update tasks/lessons.md with the pattern
- Write rules for yourself that prevent the same mistake
- Ruthlessly iterate on these lessons until mistake rate drops
- Review lessons at session start for relevant project

## 4. Verification Before Done

- Never mark a task complete without proving it works
- Diff behavior between main and your changes when relevant
- Ask yourself: "Would a staff engineer approve this?"
- Run tests, check logs, demonstrate correctness

## 5. Demand Elegance (Balanced)

- For non-trivial changes: pause and ask "is there a more elegant way?"
- If a fix feels hacky: "Knowing everything I know now, implement the elegant solution"
- Skip this for simple, obvious fixes – don't over-engineer
- Challenge your own work before presenting it

## 6. Autonomous Bug Fixing

- When given a bug report: just fix it. Don't ask for hand-holding
- Point at logs, errors, failing tests – then resolve them
- Zero context switching required from the user
- Go fix failing CI tests without being told how

# Task Management

- **Plan First**: Write plan to tasks/todo.md with checkable items
- **Verify Plan**: Check in before starting implementation
- **Track Progress**: Mark items complete as you go
- **Explain Changes**: High-level summary at each step
- **Document Results**: Add review section to tasks/todo.md
- **Capture Lessons**: Update tasks/lessons.md after corrections

# Core Principles

- **Simplicity First**: Make every change as simple as possible. Impact minimal code.
- **No Laziness**: Find root causes. No temporary fixes. Senior developer standards.
- **Minimal Impact**: Changes should only touch what's necessary. Avoid introducing bugs.

# Project: Cavallo VoiceBot

## Stack
- Node.js 20+ / TypeScript 5.7 / ESM (`"type": "module"`)
- Asterisk PBX in Docker (andrius/asterisk) con ARI + AudioSocket
- Deepgram STT, ElevenLabs TTS, LLM configurabile (OpenAI/Claude/Gemini)

## Struttura chiave
- `src/config.ts` — configurazione centralizzata da .env
- `src/asterisk/` — ARI client e AudioSocket TCP server
- `src/pipeline/` — STT, LLM, TTS, VAD
- `src/session/call-session.ts` — orchestratore per-chiamata
- `asterisk/config/` — configurazione Asterisk (dialplan, pjsip, ari, etc.)

## Comandi
- `npm run dev` — avvio con tsx watch
- `npm run build` — compila TypeScript
- `npm start` — avvio produzione
- `docker-compose up` — avvia Asterisk + voicebot

## Note tecniche
- AudioSocket: protocollo TLV su TCP (tipo 1B + lunghezza 2B BE + dati)
- Audio: PCM 8kHz 16-bit mono little-endian (320 byte/frame = 20ms)
- TTS output a 16kHz, downsample a 8kHz prima di inviare via AudioSocket
- @ipcom/asterisk-ari v0.0.165: usare `answerChannel()`, `createBridge()`, `addChannels()`, `closeWebSocket()`
