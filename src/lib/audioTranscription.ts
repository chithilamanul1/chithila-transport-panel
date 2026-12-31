/**
 * Speech-to-Text Transcription for WhatsApp Voice Messages (PTT / Audio Notes)
 * Powered by OpenRouter Google Gemini with full support for Sri Lankan Sinhala,
 * Singlish, and English audio.
 */

export interface TranscribeAudioParams {
  base64Audio: string;
  mimeType?: string;
  languageHint?: string;
}

export async function transcribeSinhalaAudio(params: TranscribeAudioParams): Promise<string | null> {
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const directGeminiKey = (
    process.env.GEMINI_API_KEY?.startsWith("AIzaSy")
      ? process.env.GEMINI_API_KEY
      : process.env.GOOGLE_TTS_API_KEY?.startsWith("AIzaSy")
        ? process.env.GOOGLE_TTS_API_KEY
        : process.env.GEMINI_API_KEY || process.env.GOOGLE_TTS_API_KEY || ""
  ).trim();

  if (!params.base64Audio) {
    return null;
  }

  // Strip data URL prefix if present
  const cleanBase64 = params.base64Audio.replace(/^data:audio\/[a-zA-Z0-9.\-_+]+;base64,/, "").trim();
  if (!cleanBase64) {
    return null;
  }

  // Normalize mime type (WhatsApp voice notes are audio/ogg; codecs=opus)
  let mimeType = (params.mimeType || "audio/ogg").split(";")[0].trim().toLowerCase();
  if (!mimeType || mimeType === "audio" || mimeType === "application/octet-stream") {
    mimeType = "audio/ogg";
  }

  const audioFormat = mimeType.includes("mp3")
    ? "mp3"
    : mimeType.includes("wav")
      ? "wav"
      : "ogg";

  const promptText =
    "You are an expert Sri Lankan Sinhala and Singlish speech-to-text transcriber for a transport, logistics, and personal assistant platform.\n" +
    "Listen to this audio note carefully. The speaker is speaking in Sinhala, Singlish (Sinhala written in English alphabet), or English.\n" +
    "Examples of things the user might say:\n" +
    "• Daily routines, timetables, and chore lists (e.g. 'Mama me gedara amma. Mata timetable ekak hada ganna ona... paandara 4ta nagitinawa... ude kama... redi hodanna... mahanna thiyena ewa... 7ta kalin uyaaganna ona... 9 wenakota nidi yanna ona... Sanduda indan Sikuraada wenakan')\n" +
    "• Air Force passes (e.g. 'Air force pass ekak hadanna driver Bandara lorry WP PP-8993 NIC 870920326V phone 0776562266 heta')\n" +
    "• Invoices and transport dispatches (e.g. 'Invoice ekak hadanna client MAS Holdings amount 45000 route BIA to Biyagama vehicle WP PP-8993')\n" +
    "• Expenses, reminders, and errands (e.g. 'Kade giya 3500', 'remind me tomorrow morning')\n\n" +
    "Translate the Sinhala meaning cleanly into English or clear Singlish so the system can extract intent, keeping names, vehicle numbers, phone numbers, NICs, money amounts, all chore details, and time references exact.\n" +
    "Output ONLY the transcribed text. Do not include any greeting, intro, conversational filler, quotation marks, or markdown explanations.";

  // 1. Primary Engine: OpenRouter (Gemini 3.5 Flash for transcription, with automatic fallback)
  if (openRouterKey) {
    const modelCandidates = [
      ...new Set(
        [
          process.env.OPENROUTER_TRANSCRIBE_MODEL?.trim(),
          "google/gemini-3.5-flash",
          "google/gemini-3.8-flash",
          "google/gemini-3.5-flash-lite",
        ].filter((m): m is string => Boolean(m))
      ),
    ];

    for (const modelToUse of modelCandidates) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openRouterKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk",
            "X-Title": "Chithila Transport Speech AI",
          },
          body: JSON.stringify({
            model: modelToUse,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: promptText },
                  {
                    type: "input_audio",
                    input_audio: {
                      data: cleanBase64,
                      format: audioFormat,
                    },
                  },
                ],
              },
            ],
            temperature: 0.1,
            max_tokens: 1000,
          }),
          signal: AbortSignal.timeout(60000),
        });

        if (res.ok) {
          const data = await res.json().catch(() => null);
          const content = data?.choices?.[0]?.message?.content?.trim();
          if (content) {
            const cleaned = content.replace(/^["']|["']$/g, "").trim();
            console.log(`[Audio Transcribed via OpenRouter (${modelToUse})]:`, cleaned);
            return cleaned;
          }
        } else {
          const errText = await res.text().catch(() => "");
          console.warn(`[OpenRouter Audio Transcribe Error] ${modelToUse}`, res.status, errText.slice(0, 180));
        }
      } catch (err) {
        console.warn(`[OpenRouter Audio Transcribe Exception] ${modelToUse}`, err);
      }
    }
  }

  // 2. Secondary Engine: Direct Google Gemini API (if user set a valid, non-leaked key)
  if (directGeminiKey && !directGeminiKey.includes("ByWPPi")) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${directGeminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    inlineData: {
                      mimeType,
                      data: cleanBase64,
                    },
                  },
                  { text: promptText },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 1000,
            },
          }),
          signal: AbortSignal.timeout(60000),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidateText && typeof candidateText === "string") {
          const cleaned = candidateText.trim().replace(/^["']|["']$/g, "").trim();
          console.log("[Audio Transcribed via Direct Gemini]:", cleaned);
          return cleaned || null;
        }
      }
    } catch (err) {
      console.error("[Direct Gemini Audio Transcribe Exception]:", err);
    }
  }

  return null;
}
