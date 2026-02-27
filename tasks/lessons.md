# Lessons Learned

## @ipcom/asterisk-ari API
- La versione è 0.0.165, non 1.x
- Metodi corretti: `answerChannel()`, `createBridge()`, `addChannels()`, `closeWebSocket()`
- NON usare: `answer()`, `create()`, `addChannel()`, `disconnectWebSocket()`
