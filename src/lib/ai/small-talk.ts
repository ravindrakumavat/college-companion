// Companion small talk (Phase 5, E3 fix). Ravindra reported: saying
// "ok" got a full "Hello Riya! How can I help…" greeting back — and
// burned one of the 20 daily AI questions on it. Greetings,
// acknowledgements and thanks are answered here with a short canned
// one-liner: no provider call, no quota, no log row.
//
// Detection is deliberately strict — the WHOLE message must be
// small talk. Anything with a real word in it ("ok what is my
// attendance", "hi, when is my exam?") goes to the provider as
// before, so adversarial/other-student refusals are untouched.

export type SmallTalkKind = 'greeting' | 'thanks' | 'ack' | 'bye'

const GREETINGS = new Set([
  'hi',
  'hii',
  'hiii',
  'hello',
  'hey',
  'heyy',
  'namaste',
  'namaskar',
  'good morning',
  'good afternoon',
  'good evening',
  'gm',
  'yo',
  'hola',
])

const THANKS = new Set([
  'thanks',
  'thank you',
  'thankyou',
  'thank u',
  'thanks a lot',
  'thank you so much',
  'thanks so much',
  'many thanks',
  'shukriya',
  'dhanyavaad',
  'dhanyavad',
])

const ACKS = new Set([
  'ok',
  'okay',
  'k',
  'kk',
  'yes',
  'yeah',
  'yep',
  'yup',
  'no',
  'nope',
  'nah',
  'hmm',
  'hm',
  'alright',
  'all right',
  'fine',
  'cool',
  'great',
  'nice',
  'good',
  'perfect',
  'got it',
  'understood',
  'sure',
  'done',
  'right',
  'accha',
  'acha',
  'theek hai',
  'thik hai',
  'haan',
  'han',
  'nahi',
])

const BYES = new Set(['bye', 'byee', 'goodbye', 'good night', 'gn', 'see you', 'see ya'])

// Emoji-only messages that read as acknowledgement/thanks.
const ACK_EMOJI = new Set(['👍', '👌', '✅', '😊', '🙂', '❤️', '♥️', '👏', '🎉'])
const THANKS_EMOJI = new Set(['🙏'])

/** Words allowed inside a multi-token small-talk message, so
 * "ok thanks" and "thank you so much" match while any real
 * question word breaks the match. */
const SMALL_TALK_WORDS = new Set([
  ...[...GREETINGS, ...THANKS, ...ACKS, ...BYES].flatMap((phrase) => phrase.split(' ')),
  'so',
  'much',
  'a',
  'lot',
  'very',
  'please',
  'pls',
  'sir',
  'maam',
  'madam',
])

function normalise(message: string): string {
  return (
    message
      .trim()
      .toLowerCase()
      // Strip trailing punctuation/emoji decorations: "ok!", "thanks 🙏"
      .replace(/[\s.!?,;:…]+$/u, '')
      .replace(/\s+/g, ' ')
  )
}

/** Classify a message as small talk, or null when it should go to
 * the provider. Pure; unit-tested. */
export function smallTalkKind(message: string): SmallTalkKind | null {
  const raw = message.trim()
  if (!raw) return null
  // Emoji-only (one or more ack emoji, nothing else).
  const emojiOnly = raw.replace(/\s+/g, '')
  if (THANKS_EMOJI.has(emojiOnly)) return 'thanks'
  if ([...emojiOnly].length <= 4 && ACK_EMOJI.has(emojiOnly)) return 'ack'
  if (/^[\p{Extended_Pictographic}\uFE0F]+$/u.test(emojiOnly) && emojiOnly.length <= 8) {
    // Any other short emoji-only message is acknowledgement-shaped,
    // never a question the provider could answer from records.
    return 'ack'
  }

  const text = normalise(raw.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' '))
  if (!text) return 'ack'
  if (GREETINGS.has(text)) return 'greeting'
  if (THANKS.has(text)) return 'thanks'
  if (ACKS.has(text)) return 'ack'
  if (BYES.has(text)) return 'bye'

  // Short combos of pure small-talk words: "ok thanks", "hi thank
  // you", "yes please". Capped at 5 words; one real word (a subject,
  // a name, "attendance") breaks it and the provider answers.
  const words = text.split(' ')
  if (words.length <= 5 && words.every((w) => SMALL_TALK_WORDS.has(w))) {
    if (words.some((w) => THANKS.has(w) || w === 'thanks' || w === 'thank')) return 'thanks'
    if (words.some((w) => GREETINGS.has(w))) return 'greeting'
    if (words.some((w) => BYES.has(w))) return 'bye'
    return 'ack'
  }
  return null
}

const REPLIES: Record<SmallTalkKind, string> = {
  greeting: 'Hi! Ask me about your attendance, timetable, assignments or grades.',
  thanks: "You're welcome! Anything else about your records?",
  ack: '👍 Ask me anything about your attendance, timetable or assignments.',
  bye: 'Bye! 👋',
}

/** Canned one-liner for a small-talk message, or null. Never
 * re-greets by name — the user is already in a conversation. */
export function smallTalkReply(message: string): string | null {
  const kind = smallTalkKind(message)
  return kind ? REPLIES[kind] : null
}
