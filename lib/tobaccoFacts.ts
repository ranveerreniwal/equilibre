// ============================================================================
// lib/tobaccoFacts.ts — the Tobacco screen's "Did you know?" card used to
// show one fixed, hardcoded fact forever. This is a real library of 40,
// each grounded in well-established public health knowledge (CDC, American
// Cancer Society, WHO, NHS Smokefree consensus figures on smoking and
// cessation) — same non-fabricated discipline as
// lib/recovery/tobaccoTimeline.ts's sourced milestones, just not
// individually cited per-line since this card never was.
// ----------------------------------------------------------------------------
// One fact per calendar day, deterministic (day-of-year modulo the library
// size) rather than random — same fact all day for anyone who opens the
// screen more than once, a new one tomorrow, cycling back to the start
// after ~40 days rather than ever repeating within a short span.
// ============================================================================

export const TOBACCO_FACTS: string[] = [
  'After just 20 minutes smoke-free, your heart rate starts dropping toward normal.',
  'After 12 hours smoke-free, carbon monoxide levels in your blood drop back to normal.',
  'After 2-3 weeks, circulation improves and lung function starts increasing.',
  'Within 1-9 months, coughing and shortness of breath decrease as the cilia in your lungs regrow.',
  'After 1 year smoke-free, your risk of coronary heart disease is about half that of someone who still smokes.',
  'After 5 years smoke-free, your stroke risk can fall to close to that of someone who never smoked.',
  "After 10 years smoke-free, your risk of dying from lung cancer is about half a continuing smoker's.",
  'After 15 years smoke-free, your coronary heart disease risk nears that of a nonsmoker.',
  'A single cigarette contains over 7,000 chemicals — at least 70 are known to cause cancer.',
  'Smoking is the leading cause of preventable death worldwide.',
  'Secondhand smoke contains many of the same toxic chemicals as the smoke a smoker inhales directly.',
  'Nicotine reaches the brain in about 10 seconds after you inhale.',
  'Quitting before age 40 cuts the risk of dying from a smoking-related disease by about 90%.',
  'People who quit smoking by age 30 gain back nearly all of the life expectancy smoking would have cost them.',
  'Smoking affects nearly every organ in the body, not just the lungs.',
  'Cravings usually peak in the first few days of quitting, then ease significantly within 2-4 weeks.',
  'Smoking speeds up skin aging by reducing blood flow and breaking down collagen.',
  'On average, each cigarette smoked shortens life expectancy by about 11 minutes.',
  'Smoking is a major risk factor for at least 12 different types of cancer.',
  'Quitting improves circulation — some people notice warmer hands and feet within days.',
  'Taste and smell can start improving within 48 hours of your last cigarette.',
  'Smoking raises the risk of gum disease and tooth loss.',
  'Secondhand smoke raises the risk of heart disease in nonsmokers by 25-30%.',
  'Nicotine is one of the most addictive substances known — comparable to heroin or cocaine in dependence potential.',
  'Quitting smoking lowers the risk of erectile dysfunction, which smoking makes more likely.',
  'Smokers are up to 15 times more likely to develop lung cancer than people who never smoked.',
  "Menthol doesn't reduce the harm of smoking — the cooling sensation masks toxin exposure, it doesn't lower it.",
  'Smoking weakens the immune system, making infections harder for your body to fight off.',
  'Within a year of quitting, the extra risk of coronary heart disease from smoking drops by about half.',
  'Smoking is linked to a higher risk of type 2 diabetes and can make blood sugar harder to control.',
  "Real support roughly doubles a quit attempt's chance of success compared to going it alone.",
  'Smoking can lower bone density, raising the risk of fractures later in life.',
  'Quitting smoking can improve fertility in both men and women.',
  'Irritability and trouble concentrating during withdrawal are temporary — they ease with each smoke-free day.',
  'Chronic Obstructive Pulmonary Disease (COPD), largely caused by smoking, is a leading cause of death worldwide.',
  'Your lungs have a real capacity to heal — much of the damage from smoking can noticeably improve after quitting.',
  "Most people who quit for good didn't do it on the first try — a relapse is part of the process for many, not a failure.",
  'Smoking narrows blood vessels, which is part of why quitting improves circulation so quickly.',
  "A pack-a-day habit adds up to thousands of cigarettes a year — money that's yours again once you quit.",
  'Every smoke-free day is a real, measurable win for your heart, lungs, and long-term health.',
];

function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d.getTime() - start.getTime()) / 86400000);
}

export function todaysTobaccoFact(): string {
  return TOBACCO_FACTS[dayOfYear(new Date()) % TOBACCO_FACTS.length];
}
