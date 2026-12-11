import 'server-only'

// AI provider abstraction (Phase 3, C1). One interface; Gemini
// Flash-Lite (free tier only) is the first implementation, called
// with plain fetch — no SDK dependency. Swapping providers means
// writing one new implementation of AiProvider; features (caps,
// metering, context, UI) never change.
//
// Locked rules: cost cap is $0. There is no paid tier and no
// fallback to a paid model — when the provider is unconfigured,
// rate-limited or erroring, the companion is simply unavailable.
// The API key comes from GEMINI_API_KEY (environment only), is read
// server-side, and is never logged or sent to the browser.

export type AiGenerateInput = {
  system: string
  context: string
  question: string
}

export type AiGenerateResult = {
  text: string
  promptTokens: number | null
  completionTokens: number | null
}

/** Typed provider failure. `quota` = the free-tier quota / rate
 * limit was hit (HTTP 429) — the companion reports unavailable and
 * never retries against a paid model. `unconfigured` = no API key.
 * Everything else is a plain provider error. */
export class AiProviderError extends Error {
  readonly kind: 'quota' | 'unconfigured' | 'error'

  constructor(kind: 'quota' | 'unconfigured' | 'error', message: string) {
    super(message)
    this.name = 'AiProviderError'
    this.kind = kind
  }
}

export interface AiProvider {
  readonly name: string
  readonly model: string
  isConfigured(): boolean
  generate(input: AiGenerateInput): Promise<AiGenerateResult>
}

// gemini-2.5-flash-lite was retired 2026-10-20; the -latest alias
// tracks the current Flash-Lite so retirements don't break the
// companion. Still Flash-Lite, still free tier only.
export const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest'

const GEMINI_TIMEOUT_MS = 30_000
const MAX_OUTPUT_TOKENS = 800

class GeminiProvider implements AiProvider {
  readonly name = 'gemini'
  readonly model: string
  private readonly apiKey: string | undefined

  constructor() {
    this.model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL
    this.apiKey = process.env.GEMINI_API_KEY?.trim() || undefined
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey)
  }

  async generate(input: AiGenerateInput): Promise<AiGenerateResult> {
    if (!this.apiKey) {
      throw new AiProviderError('unconfigured', 'GEMINI_API_KEY is not set.')
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS)
    let response: Response
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: input.system }] },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Context (the signed-in user's own records):\n${input.context}\n\nQuestion: ${input.question}`,
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: MAX_OUTPUT_TOKENS,
            },
          }),
          signal: controller.signal,
        },
      )
    } catch (error) {
      // Network failure or timeout. The error object never contains
      // the key (it travels in a header, not the URL).
      throw new AiProviderError(
        'error',
        error instanceof Error && error.name === 'AbortError'
          ? 'The AI provider timed out.'
          : 'The AI provider could not be reached.',
      )
    } finally {
      clearTimeout(timer)
    }

    if (response.status === 429) {
      throw new AiProviderError('quota', 'The free-tier AI quota is exhausted for now.')
    }
    if (!response.ok) {
      // Do not echo the provider body: it can contain request detail
      // we do not want in logs or UI. Status alone is enough.
      // Status + model only in server logs (never the key or body)
      // so a retired model / bad key is diagnosable from Vercel logs.
      console.error(
        `AI provider error: HTTP ${response.status} model=${this.model}`,
      )
      throw new AiProviderError('error', `The AI provider returned HTTP ${response.status}.`)
    }

    const data = (await response.json().catch(() => null)) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[]
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
    } | null
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim()
    if (!text) {
      throw new AiProviderError('error', 'The AI provider returned an empty answer.')
    }
    return {
      text,
      promptTokens: data?.usageMetadata?.promptTokenCount ?? null,
      completionTokens: data?.usageMetadata?.candidatesTokenCount ?? null,
    }
  }
}

/** Returned when no provider key is configured: the companion is
 * disabled cleanly and the rest of the app is unaffected. */
class UnavailableProvider implements AiProvider {
  readonly name = 'unavailable'
  readonly model: string

  constructor(model: string) {
    this.model = model
  }

  isConfigured(): boolean {
    return false
  }

  async generate(): Promise<AiGenerateResult> {
    throw new AiProviderError('unconfigured', 'No AI provider is configured.')
  }
}

export function getAiProvider(): AiProvider {
  const gemini = new GeminiProvider()
  return gemini.isConfigured() ? gemini : new UnavailableProvider(gemini.model)
}
