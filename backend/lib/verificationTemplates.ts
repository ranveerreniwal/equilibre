// ============================================================================
// backend/lib/verificationTemplates.ts — the non-AI fallback for task-
// verification questions, and the shared types both the fallback and the AI
// path (app/api/verification-questions+api.ts) use.
// ----------------------------------------------------------------------------
// Pure, synchronous, no network calls — this is what runs with no Anthropic
// key configured, AND what the client falls back to if the API route itself
// is unreachable (offline), AND what the API route falls back to if the
// model's response fails validation. One implementation, three fallback
// paths into it, so there's never a dead end.
//
// Design rule enforced everywhere below: at least one REQUIRED (non-'text')
// question always comes first. 'text' is always additive/optional — never
// the only question — otherwise there'd be nothing that actually requires
// having done the task to answer.
// ============================================================================

export type AnswerType = 'chips' | 'emoji' | 'text';

export interface VerificationQuestion {
  question: string;
  type: AnswerType;
  options?: string[]; // required for 'chips'/'emoji', omitted for 'text'
}

export interface VerificationAnswer {
  question: string;
  type: AnswerType;
  answer: string;
}

// What actually gets stored (Challenges' reflection jsonb, or
// goal_reflections.answers) — 'skipped' true means `answers` is empty and no
// question was actually answered, which is always allowed, never punished.
export interface ReflectionPayload {
  version: 1;
  source: 'ai' | 'template' | 'skipped';
  skipped: boolean;
  answers: VerificationAnswer[];
}

const EMOJI_GENERIC = ['😊', '😌', '😐', '😕'];

interface Template {
  test: RegExp;
  build: (opts: { subjects?: string[] }) => VerificationQuestion[];
}

// Ordered most-specific-first — e.g. "wash the dishes in the kitchen" should
// hit the dishes template, not the more generic tidy/clean one.
const TEMPLATES: Template[] = [
  {
    test: /dish|\bsink\b/i,
    build: () => [
      { question: 'What was the worst thing in the sink?', type: 'chips', options: ['Pan', 'Mug graveyard', 'Mystery bowl', 'Other'] },
      { question: "How's the kitchen feel now?", type: 'emoji', options: ['😊', '😌', '😐', '😅'] },
    ],
  },
  {
    test: /outdoor|outside|touch grass|\bpark\b|fresh air/i,
    build: () => [
      { question: "Where'd you go?", type: 'chips', options: ['Walk', 'Park', 'Balcony', 'Other'] },
      { question: 'How was it?', type: 'emoji', options: ['😊', '😌', '😐', '🥵'] },
    ],
  },
  {
    test: /\bstudy\b|studied|revis|homework|read a chapter|practice question|assignment/i,
    build: ({ subjects }) => [
      {
        question: 'What did you cover?',
        type: 'chips',
        options: [...(subjects?.length ? subjects.slice(0, 4) : ['Math', 'Reading']), 'Other'],
      },
      { question: 'How focused did you feel?', type: 'emoji', options: ['😤', '🙂', '😐', '🥱'] },
    ],
  },
  {
    test: /screen break|put.*phone|phone down|log off|unplug/i,
    build: () => [
      { question: 'What did you do instead?', type: 'chips', options: ['Stretched', 'Talked to someone', 'Drank water', 'Other'] },
      { question: 'How do you feel?', type: 'emoji', options: ['😊', '😌', '😐', '😩'] },
    ],
  },
  {
    test: /exercise|workout|\byoga\b|\brun\b|\bjog|\bgym\b/i,
    build: () => [
      { question: 'What kind of movement?', type: 'chips', options: ['Stretching', 'Cardio', 'Strength', 'Other'] },
      { question: 'How does your body feel?', type: 'emoji', options: ['💪', '😌', '😐', '😮‍💨'] },
    ],
  },
  {
    test: /\bsleep\b|bed early|wind down/i,
    build: () => [
      { question: 'How rested do you feel right now?', type: 'emoji', options: ['😴', '😌', '😐', '😵‍💫'] },
    ],
  },
  {
    test: /breath|meditat|mindful/i,
    build: () => [
      { question: 'How do you feel now?', type: 'emoji', options: ['😌', '🙂', '😐', '😤'] },
    ],
  },
  {
    test: /drink water|hydrat/i,
    build: () => [
      { question: 'How do you feel?', type: 'emoji', options: ['😊', '😌', '😐', '😴'] },
    ],
  },
  {
    test: /\b(clean|tidy|declutter|organi[sz]e)\b/i,
    build: () => [
      { question: 'What did you tidy?', type: 'chips', options: ['Clothes', 'Desk', 'Floor', 'Other'] },
      { question: "How's it feel now?", type: 'emoji', options: ['😊', '😌', '😐', '😅'] },
    ],
  },
];

// The last-resort default when nothing above matches — still one required
// (emoji) question, plus one genuinely optional one to make up for not
// being able to be specific.
function genericFallback(): VerificationQuestion[] {
  return [
    { question: "How'd it go?", type: 'emoji', options: EMOJI_GENERIC },
    { question: 'Anything you want to note? (optional)', type: 'text' },
  ];
}

export function templateQuestionsFor(taskText: string, opts: { subjects?: string[] } = {}): VerificationQuestion[] {
  const text = taskText ?? '';
  for (const t of TEMPLATES) {
    if (t.test.test(text)) return t.build(opts);
  }
  return genericFallback();
}
