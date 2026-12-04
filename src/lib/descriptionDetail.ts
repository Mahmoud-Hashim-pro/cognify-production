/**
 * One shared "how detailed should descriptions be" preference. It is the same
 * value the Visual Companion already reads, so changing it in Settings or
 * Onboarding really changes what the camera tools say.
 */
export type DescriptionDetail = 'concise' | 'standard' | 'detailed';

export const DESCRIPTION_DETAIL_KEY = 'rafiqi_vision_detail_level';

export function getDescriptionDetail(): DescriptionDetail {
  try {
    const v = window.localStorage.getItem(DESCRIPTION_DETAIL_KEY);
    if (v === 'concise' || v === 'standard' || v === 'detailed') return v;
  } catch {}
  return 'standard';
}

export function setDescriptionDetail(level: DescriptionDetail): void {
  try {
    window.localStorage.setItem(DESCRIPTION_DETAIL_KEY, level);
  } catch {}
}

/** Extra prompt line for a photo description. Empty for the standard level. */
export function descriptionDetailInstruction(level: DescriptionDetail, isAr: boolean): string {
  if (level === 'concise') {
    return isAr
      ? '\nمستوى التفصيل: جملة أو جملتين بس، على أهم حاجة وأي عائق.'
      : '\nDetail level: one or two short sentences, only the most important things and any obstacle.';
  }
  if (level === 'detailed') {
    return isAr
      ? '\nمستوى التفصيل: وصف مفصل في 4 إلى 6 جمل يشمل الألوان والإضاءة وأماكن الأشياء بالنسبة لبعضها.'
      : '\nDetail level: a thorough description in 4 to 6 sentences, including colors, lighting and where things are relative to each other.';
  }
  return '';
}
