import dotenv from 'dotenv';

dotenv.config();

export interface AriConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  app: string;
}

export interface AudioSocketConfig {
  host: string;
  port: number;
}

export interface DeepgramConfig {
  apiKey: string;
  language: string;
  model: string;
}

export interface LlmConfig {
  provider: 'openai' | 'anthropic' | 'gemini';
  apiKey: string;
  model: string;
  systemPrompt: string;
  maxTokens: number;
}

export interface ElevenLabsConfig {
  apiKey: string;
  voiceId: string;
  model: string;
}

export interface VadConfig {
  silenceThreshold: number;
  silenceDurationMs: number;
  speechMinDurationMs: number;
}

export interface Config {
  ari: AriConfig;
  audioSocket: AudioSocketConfig;
  deepgram: DeepgramConfig;
  llm: LlmConfig;
  elevenLabs: ElevenLabsConfig;
  vad: VadConfig;
  logLevel: string;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function envOrDefault(name: string, defaultValue: string): string {
  return process.env[name] || defaultValue;
}

function envIntOrDefault(name: string, defaultValue: number): number {
  const value = process.env[name];
  return value ? parseInt(value, 10) : defaultValue;
}

function getLlmApiKey(provider: string): string {
  switch (provider) {
    case 'openai':
      return requireEnv('OPENAI_API_KEY');
    case 'anthropic':
      return requireEnv('ANTHROPIC_API_KEY');
    case 'gemini':
      return requireEnv('GEMINI_API_KEY');
    default:
      throw new Error(`Unknown LLM provider: ${provider}`);
  }
}

function getLlmModel(provider: string): string {
  switch (provider) {
    case 'openai':
      return envOrDefault('OPENAI_MODEL', 'gpt-4o');
    case 'anthropic':
      return envOrDefault('ANTHROPIC_MODEL', 'claude-sonnet-4-20250514');
    case 'gemini':
      return envOrDefault('GEMINI_MODEL', 'gemini-2.0-flash');
    default:
      throw new Error(`Unknown LLM provider: ${provider}`);
  }
}

export function loadConfig(): Config {
  const provider = envOrDefault('LLM_PROVIDER', 'openai') as 'openai' | 'anthropic' | 'gemini';

  if (!['openai', 'anthropic', 'gemini'].includes(provider)) {
    throw new Error(`Invalid LLM_PROVIDER: ${provider}. Must be openai, anthropic, or gemini.`);
  }

  return Object.freeze({
    ari: {
      host: envOrDefault('ARI_HOST', 'asterisk'),
      port: envIntOrDefault('ARI_PORT', 8088),
      username: envOrDefault('ARI_USERNAME', 'voicebot'),
      password: envOrDefault('ARI_PASSWORD', 'voicebot_secret'),
      app: envOrDefault('ARI_APP', 'cavallo'),
    },
    audioSocket: {
      host: envOrDefault('AUDIOSOCKET_HOST', '0.0.0.0'),
      port: envIntOrDefault('AUDIOSOCKET_PORT', 9092),
    },
    deepgram: {
      apiKey: requireEnv('DEEPGRAM_API_KEY'),
      language: envOrDefault('DEEPGRAM_LANGUAGE', 'it'),
      model: envOrDefault('DEEPGRAM_MODEL', 'nova-3'),
    },
    llm: {
      provider,
      apiKey: getLlmApiKey(provider),
      model: getLlmModel(provider),
      systemPrompt: envOrDefault('LLM_SYSTEM_PROMPT', 'Sei un assistente vocale italiano. Rispondi in modo conciso e naturale.'),
      maxTokens: envIntOrDefault('LLM_MAX_TOKENS', 300),
    },
    elevenLabs: {
      apiKey: requireEnv('ELEVENLABS_API_KEY'),
      voiceId: requireEnv('ELEVENLABS_VOICE_ID'),
      model: envOrDefault('ELEVENLABS_MODEL', 'eleven_flash_v2_5'),
    },
    vad: {
      silenceThreshold: envIntOrDefault('VAD_SILENCE_THRESHOLD', 500),
      silenceDurationMs: envIntOrDefault('VAD_SILENCE_DURATION_MS', 800),
      speechMinDurationMs: envIntOrDefault('VAD_SPEECH_MIN_DURATION_MS', 250),
    },
    logLevel: envOrDefault('LOG_LEVEL', 'info'),
  });
}
