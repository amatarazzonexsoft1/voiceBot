# Cavallo VoiceBot — TODO

## Completato
- [x] Scaffolding progetto (package.json, tsconfig, .env, .gitignore)
- [x] Configurazione centralizzata (src/config.ts)
- [x] Infrastruttura Asterisk Docker (6 config files + docker-compose + Dockerfile)
- [x] ARI client (src/asterisk/ari-client.ts)
- [x] AudioSocket TCP server con parser TLV (src/asterisk/audio-socket.ts)
- [x] Audio utilities — downsample, chunking, RMS (src/utils/audio.ts)
- [x] VAD energy-based (src/pipeline/vad.ts)
- [x] Deepgram STT streaming (src/pipeline/stt.ts)
- [x] LLM abstraction — OpenAI/Claude/Gemini (src/pipeline/llm.ts)
- [x] ElevenLabs TTS streaming con barge-in (src/pipeline/tts.ts)
- [x] Call session orchestrator (src/session/call-session.ts)
- [x] Entry point completo (src/index.ts)

## Prossimi passi
- [ ] Testare con Docker Compose e softphone SIP
- [ ] Verificare che AudioSocket module sia presente nell'immagine Asterisk
- [ ] Aggiungere unit test per VAD, audio utils, AudioSocket parser
- [ ] Fine-tuning VAD thresholds con audio reale
- [ ] Configurare trunk SIP per numero VoIP reale
