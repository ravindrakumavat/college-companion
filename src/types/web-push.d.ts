// Minimal local types for web-push 4.0.0 (exact pin), which ships
// no bundled TypeScript declarations. Only the surface src/lib/push.ts
// uses is declared — this avoids a second dependency (@types/web-push)
// for one small module. Shapes follow the package's own source
// (src/index.js, src/web-push-lib.js, src/web-push-error.js).
declare module 'web-push' {
  export interface PushSubscriptionKeys {
    p256dh: string
    auth: string
  }

  export interface PushSubscription {
    endpoint: string
    keys: PushSubscriptionKeys
  }

  export interface SendNotificationOptions {
    vapidDetails?: {
      subject: string
      publicKey: string
      privateKey: string
    }
    TTL?: number
    urgency?: 'very-low' | 'low' | 'normal' | 'high'
    topic?: string
  }

  export interface SendNotificationResult {
    statusCode: number
    headers: Record<string, string>
    body: string
  }

  export class WebPushError extends Error {
    statusCode: number
    headers: Record<string, string>
    body: string
    endpoint: string
    constructor(
      message: string,
      statusCode: number,
      headers: Record<string, string>,
      body: string,
      endpoint: string,
    )
  }

  export function setVapidDetails(subject: string, publicKey: string, privateKey: string): void

  export function sendNotification(
    subscription: PushSubscription,
    payload?: string,
    options?: SendNotificationOptions,
  ): Promise<SendNotificationResult>

  export function generateVAPIDKeys(): { publicKey: string; privateKey: string }
}
