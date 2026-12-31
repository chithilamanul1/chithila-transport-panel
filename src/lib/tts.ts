/**
 * Sinhala & Multilingual Text-to-Speech (TTS) Engine
 * Primary Engine: OpenRouter TTS (POST /api/v1/audio/speech + Chat Completions audio stream fallback)
 * Fallback Engine: Google Translate TTS (audio/mp3) if OpenRouter TTS is unavailable
 */

/**
 * Gets the active Google AI / Cloud API key, preferring valid keys starting with 'AIzaSy'.
 */
// Cooldown cache so a revoked/403 Google key doesn't spam 4 failed HTTP calls per voice note
let googleKeyDeniedUntil = 0;

function getGoogleApiKey(): string {
  if (Date.now() < googleKeyDeniedUntil) return "";
  const ttsKey = (process.env.GOOGLE_TTS_API_KEY || "").trim();
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const googleKey = (process.env.GOOGLE_API_KEY || "").trim();
  const geminiKeyAlt = (process.env.GEMINI_KEY || "").trim();

  for (const k of [ttsKey, geminiKey, googleKey, geminiKeyAlt]) {
    if (k.startsWith("AIzaSy")) return k;
  }
  for (const k of [ttsKey, geminiKey, googleKey, geminiKeyAlt]) {
    if (k && !k.includes("ByWPPi") && !k.startsWith("AQ.")) return k;
  }
  return ttsKey || geminiKey || googleKey || geminiKeyAlt;
}

/**
 * Encapsulates raw 16-bit little-endian PCM audio in a standard 44-byte RIFF WAV container.
 * Required for Gemini Flash Audio which outputs raw PCM 24000Hz mono.
 */
export function pcmToWav(
  pcmBuffer: Buffer,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  // If already WAV (starts with 'RIFF'), return as is
  if (
    pcmBuffer.length >= 12 &&
    pcmBuffer.toString("ascii", 0, 4) === "RIFF" &&
    pcmBuffer.toString("ascii", 8, 12) === "WAVE"
  ) {
    return pcmBuffer;
  }

  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const chunkSize = 36 + dataSize;
  const header = Buffer.alloc(44);

  // RIFF chunk descriptor
  header.write("RIFF", 0);
  header.writeUInt32LE(chunkSize, 4);
  header.write("WAVE", 8);

  // "fmt " sub-chunk
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
  header.writeUInt16LE(1, 20); // AudioFormat (1 for PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);

  // "data" sub-chunk
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

/**
 * Strips markdown, emojis, URLs, and technical codes so TTS reads clean speech.
 */
export function cleanTextForTTS(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, "") // Code blocks
    .replace(/`[^`]+`/g, "") // Inline code
    .replace(/https?:\/\/\S+/g, "") // URLs
    .replace(/[*_~#]/g, "") // Markdown emphasis
    .replace(/^[•\-\*]\s+/gm, "") // List bullets
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "") // Emojis
    .replace(/\b(?:Ref|PO|NIC|AF|CTS|SRX)-[A-Za-z0-9-_]+\b/g, "") // Serial / ref IDs
    .replace(/Reply with a number:[\s\S]*/i, "") // Menu prompts
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Converts structured or Singlish bot replies into a warm, natural 1-2 sentence spoken script
 * in authentic colloquial Sri Lankan Sinhala script (or English) using fast AI.
 * This ensures Google's Sinhala voice pronounces every word naturally without robotic choking.
 */
export async function prepareSpokenScriptForVoiceNote(
  rawText: string,
  preferredLang?: "si" | "en"
): Promise<{ text: string; lang: "si" | "en" }> {
  const cleaned = cleanTextForTTS(rawText);
  if (!cleaned) return { text: "", lang: "si" };

  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const hasSinhalaUnicode = /[\u0D80-\u0DFF]/.test(cleaned);

  // If already clean Sinhala Unicode and short, use directly
  if (hasSinhalaUnicode && cleaned.length < 120 && !cleaned.includes("\n")) {
    return { text: cleaned, lang: "si" };
  }

  if (openRouterKey) {
    try {
      const isEnglishOnly = preferredLang === "en" || (!hasSinhalaUnicode && /^[A-Za-z0-9\s.,!?'"-]+$/.test(cleaned) && !/\b(?:eka|naha|karan|thiyen|inna|giya|oyage|mata|apita|heta|ada|machan|karannada)\b/i.test(cleaned));

      const systemPrompt = isEnglishOnly
        ? "You are creating a natural spoken audio script for a WhatsApp voice note response from a friendly personal assistant.\n" +
          "Convert this written text into a short, warm, natural 1-2 sentence spoken message in English.\n" +
          "Never read bullet points, IDs, or 'reply with a number'. Keep it under 25 words. Output ONLY the spoken text."
        : "You are creating a natural spoken audio script for a WhatsApp voice note response from a friendly Sri Lankan assistant and close buddy.\n" +
          "Convert this written text into a short, warm, natural 1-2 sentence spoken message in colloquial spoken Sri Lankan Sinhala script (e.g. 'හරි මචං, මම ඒ වියදම සේව් කරගත්තා.', 'ඔන්න පාස් එක රෙඩි කරලා දැම්මා මචං.', 'අම්මගේ වියදම් ටික මම අප්ඩේට් කරා.').\n" +
          "Use natural conversational words like 'මචං', 'හරි', 'ඔන්න', 'කරලා තියෙන්නේ'. Never sound robotic, bookish or formal. Never read codes, bullet points, or IDs. Keep it under 22 words. Output ONLY the Sinhala Unicode script.";

      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk",
          "X-Title": "Chithila Spoken Script AI",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash-lite",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: cleaned.slice(0, 500) },
          ],
          temperature: 0.2,
          max_tokens: 90,
        }),
        signal: AbortSignal.timeout(3500),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const script = data?.choices?.[0]?.message?.content?.trim();
        if (script) {
          const scriptHasSinhala = /[\u0D80-\u0DFF]/.test(script);
          return {
            text: script.replace(/^["']|["']$/g, "").trim(),
            lang: scriptHasSinhala ? "si" : isEnglishOnly ? "en" : "si",
          };
        }
      }
    } catch (err) {
      console.warn("[TTS Script Conversion Fallback]", err);
    }
  }

  // Fast regex fallback
  const lang = hasSinhalaUnicode ? "si" : preferredLang || "si";
  return { text: cleaned, lang };
}

/**
 * Splits text into chunks <= maxLength at sentence boundaries.
 */
function splitIntoTTSChunks(text: string, maxLength = 160): string[] {
  if (text.length <= maxLength) return [text];

  const sentences = text.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+$/g) || [text];
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    if (current.length + trimmed.length + 1 <= maxLength) {
      current = current ? `${current} ${trimmed}` : trimmed;
    } else {
      if (current) chunks.push(current);
      if (trimmed.length > maxLength) {
        const words = trimmed.split(" ");
        let sub = "";
        for (const w of words) {
          if (sub.length + w.length + 1 <= maxLength) {
            sub = sub ? `${sub} ${w}` : w;
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        if (sub) current = sub;
        else current = "";
      } else {
        current = trimmed;
      }
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

/**
 * Synthesizes expressive, human-like speech using Google's flagship Gemini Flash Audio models.
 * Uses native multimodal speech synthesis with human conversational warmth and Sri Lankan cadence.
 */
async function synthesizeGeminiFlashTTS(
  text: string,
  preferredVoice: "Puck" | "Aoede" | "Charon" | "Fenrir" | "Kore" = "Puck"
): Promise<Buffer | null> {
  const apiKey = getGoogleApiKey();
  if (!apiKey) return null;

  // Active production models that support native AUDIO generation
  const candidateModels = [
    "gemini-2.0-flash",
    "gemini-2.5-flash",
    "gemini-2.0-flash-exp",
    "gemini-1.5-flash",
  ];

  const speechPrompt =
    `You are speaking as a friendly Sri Lankan personal assistant on WhatsApp. Say the following text aloud with a natural, warm, human conversational tone. Speak smoothly with authentic Sri Lankan cadence and clear pronunciation. Do not read bullet points, asterisks, or IDs. Do not output any preface or text, speak only the exact message:\n\n${text}`;

  for (const model of candidateModels) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const payload = {
        contents: [
          {
            role: "user",
            parts: [{ text: speechPrompt }],
          },
        ],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: preferredVoice,
              },
            },
          },
        },
      };

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        if (res.status === 401 || res.status === 403) {
          googleKeyDeniedUntil = Date.now() + 60 * 60 * 1000;
          console.warn(
            `[Gemini Flash TTS] API key returned HTTP ${res.status} (${model}) — skipping direct Gemini TTS for 1 hour and using fallback voice.`
          );
          return null;
        }
        console.warn(`[Gemini Flash TTS] Model ${model} returned HTTP ${res.status}: ${errText.slice(0, 120)}`);
        continue;
      }

      const data = await res.json().catch(() => null);
      const candidate = data?.candidates?.[0];
      const part = candidate?.content?.parts?.find((p: any) => p?.inlineData?.data);
      if (part?.inlineData?.data) {
        const rawBuf = Buffer.from(part.inlineData.data, "base64");
        const mimeType = (part.inlineData.mimeType || "").toLowerCase();
        // Convert raw PCM to standard WAV if needed
        const audioBuf =
          mimeType.includes("pcm") || !rawBuf.toString("ascii", 0, 4).startsWith("RIFF")
            ? pcmToWav(rawBuf, 24000)
            : rawBuf;

        console.log(`[Gemini Flash TTS] Generated voice note successfully using ${model} (${audioBuf.length} bytes, voice: ${preferredVoice})`);
        return audioBuf;
      }
    } catch (err: any) {
      console.warn(`[Gemini Flash TTS Exception for ${model}]`, err?.message || err);
    }
  }

  return null;
}

/**
 * Synthesizes South Asian English or Sinhala speech using Google Cloud Text-to-Speech API.
 * Uses Journey / Neural2 studio voices.
 */
async function synthesizeGoogleCloudTTS(text: string, lang: "si" | "en" = "en"): Promise<Buffer | null> {
  const apiKey = getGoogleApiKey();
  if (!apiKey) return null;

  // South Asian voices with Journey human-actor synthesis
  const voiceConfigs =
    lang === "en"
      ? [
          { languageCode: "en-IN", name: "en-IN-Journey-D" }, // Male human Journey voice
          { languageCode: "en-IN", name: "en-IN-Neural2-B" },
          { languageCode: "en-IN", name: "en-IN-Journey-F" }, // Female human Journey voice
          { languageCode: "en-IN", name: "en-IN-Wavenet-B" },
        ]
      : [
          { languageCode: "si-LK", name: "si-LK-Standard-A" },
        ];

  for (const voice of voiceConfigs) {
    try {
      const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: { text },
          voice,
          audioConfig: {
            audioEncoding: "MP3",
            speakingRate: 1.02,
            pitch: 0.0,
          },
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.audioContent) {
          console.log(`[Google Cloud TTS] Synthesized audio with ${voice.name} (${lang})`);
          return Buffer.from(data.audioContent, "base64");
        }
      } else if (res.status === 401 || res.status === 403) {
        googleKeyDeniedUntil = Date.now() + 60 * 60 * 1000;
        console.warn(`[Google Cloud TTS] API key returned HTTP ${res.status} — skipping for 1 hour.`);
        return null;
      }
    } catch (err: any) {
      console.warn(`[Google Cloud TTS Exception for ${voice.name}]`, err?.message || err);
    }
  }

  return null;
}

/**
 * Synthesizes expressive, natural speech via OpenRouter.
 * 1. Tries OpenRouter dedicated TTS endpoint: POST /api/v1/audio/speech
 * 2. Falls back to OpenRouter Chat Completions streaming audio output (modalities: ["text", "audio"])
 */
async function synthesizeOpenRouterTTS(
  text: string,
  lang: "si" | "en" = "si"
): Promise<Buffer | null> {
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  if (!openRouterKey) return null;

  const referer = process.env.NEXT_PUBLIC_APP_URL || "https://panel.seranex.lk";
  const preferredVoice = (process.env.OPENROUTER_TTS_VOICE || "nova").trim();

  // 1. Dedicated OpenRouter /api/v1/audio/speech endpoint
  const speechModels = [
    process.env.OPENROUTER_TTS_MODEL?.trim(),
    "openai/gpt-4o-mini-tts",
    "openai/tts-1",
  ].filter((m): m is string => Boolean(m));

  for (const model of [...new Set(speechModels)]) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": referer,
          "X-Title": "Sera AI WhatsApp TTS",
        },
        body: JSON.stringify({
          model,
          input: text,
          voice: preferredVoice,
          response_format: "mp3",
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        const arrBuf = await res.arrayBuffer();
        if (arrBuf.byteLength > 256) {
          console.log(`[OpenRouter TTS] Generated voice note via /audio/speech (${model}, ${arrBuf.byteLength} bytes)`);
          return Buffer.from(arrBuf);
        }
      } else {
        const errTxt = await res.text().catch(() => "");
        console.warn(`[OpenRouter TTS /audio/speech] ${model} HTTP ${res.status}: ${errTxt.slice(0, 140)}`);
      }
    } catch (err: any) {
      console.warn(`[OpenRouter TTS /audio/speech Exception] ${model}:`, err?.message || err);
    }
  }

  // 2. OpenRouter Chat Completions streaming audio output
  const audioChatModels = [
    process.env.OPENROUTER_AUDIO_MODEL?.trim(),
    "openai/gpt-audio-mini",
    "openai/gpt-audio",
  ].filter((m): m is string => Boolean(m));

  const readPrompt =
    lang === "si"
      ? `Read the following Sinhala message aloud verbatim with a warm, natural Sri Lankan voice. Say ONLY the exact words below, with no intro or extra commentary:\n\n${text}`
      : `Read the following message aloud verbatim with a warm, natural conversational voice. Say ONLY the exact words below, with no intro or extra commentary:\n\n${text}`;

  for (const model of [...new Set(audioChatModels)]) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": referer,
          "X-Title": "Sera AI WhatsApp Audio Output",
        },
        body: JSON.stringify({
          model,
          modalities: ["text", "audio"],
          audio: {
            voice: preferredVoice === "nova" ? "alloy" : preferredVoice,
            format: "mp3",
          },
          stream: true,
          messages: [{ role: "user", content: readPrompt }],
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (!res.ok || !res.body) {
        const errTxt = await res.text().catch(() => "");
        console.warn(`[OpenRouter Audio Chat] ${model} HTTP ${res.status}: ${errTxt.slice(0, 140)}`);
        continue;
      }

      const rawStream = await res.text();
      const base64Parts: string[] = [];
      for (const line of rawStream.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload);
          const audioChunk = parsed?.choices?.[0]?.delta?.audio?.data;
          if (typeof audioChunk === "string" && audioChunk.length > 0) {
            base64Parts.push(audioChunk);
          }
        } catch {
          // ignore malformed SSE keepalive line
        }
      }

      if (base64Parts.length > 0) {
        const audioBuf = Buffer.from(base64Parts.join(""), "base64");
        if (audioBuf.byteLength > 256) {
          console.log(`[OpenRouter Audio Chat] Generated voice note via ${model} (${audioBuf.byteLength} bytes)`);
          return audioBuf;
        }
      }
    } catch (err: any) {
      console.warn(`[OpenRouter Audio Chat Exception] ${model}:`, err?.message || err);
    }
  }

  return null;
}

/**
 * Generates an MP3 audio Buffer using OpenRouter TTS (primary), with fallback to Google TTS.
 * @param text The text to synthesize into spoken speech.
 * @param preferredLang "si" for Sinhala (default), or "en" for English.
 */
export async function generateSinhalaTTS(
  text: string,
  preferredLang?: "si" | "en"
): Promise<Buffer | null> {
  // 1. Prepare natural spoken script (converts Singlish / raw templates into natural spoken Sinhala or English)
  const { text: spokenScript, lang } = await prepareSpokenScriptForVoiceNote(text, preferredLang);
  if (!spokenScript) return null;

  // 2. Primary: OpenRouter TTS (dedicated /audio/speech + streaming audio chat fallback)
  const openRouterAudio = await synthesizeOpenRouterTTS(spokenScript, lang);
  if (openRouterAudio) return openRouterAudio;

  // 3. Optional Secondary: Direct Google Gemini / Cloud TTS only if explicitly configured & not denied
  if (getGoogleApiKey()) {
    const geminiAudio = await synthesizeGeminiFlashTTS(spokenScript);
    if (geminiAudio) return geminiAudio;

    const cloudAudio = await synthesizeGoogleCloudTTS(spokenScript, lang);
    if (cloudAudio) return cloudAudio;
  }

  // 4. Final Fallback: Google Translate TTS (audio/mp3)
  const chunks = splitIntoTTSChunks(spokenScript, 160);
  const audioBuffers: Buffer[] = [];

  for (const chunk of chunks) {
    try {
      // Use gtx client endpoint with proper headers
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=${lang}&client=gtx`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
          Accept: "audio/mpeg,audio/*;q=0.9",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const arrayBuf = await res.arrayBuffer();
        if (arrayBuf.byteLength > 0) {
          audioBuffers.push(Buffer.from(arrayBuf));
        }
      } else {
        // Fallback to tw-ob if gtx fails
        const urlFallback = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=${lang}&client=tw-ob`;
        const resFb = await fetch(urlFallback, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
          signal: AbortSignal.timeout(8000),
        });
        if (resFb.ok) {
          const arrayBuf = await resFb.arrayBuffer();
          if (arrayBuf.byteLength > 0) {
            audioBuffers.push(Buffer.from(arrayBuf));
          }
        }
      }
    } catch (err) {
      console.warn("[Google Sinhala TTS] Error generating audio chunk:", err);
    }
  }

  if (audioBuffers.length === 0) return null;
  return Buffer.concat(audioBuffers);
}
