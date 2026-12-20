/** Pure helpers for "What's around me": distance, bearing and spoken direction. */

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Compass bearing from point 1 to point 2, 0..360, 0 = north. */
export function bearingDegrees(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const CARDINAL_EN = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const CARDINAL_AR = ['الشمال', 'الشمال الشرقي', 'الشرق', 'الجنوب الشرقي', 'الجنوب', 'الجنوب الغربي', 'الغرب', 'الشمال الغربي'];
const REL_EN = ['ahead', 'ahead to the right', 'to your right', 'behind to the right', 'behind you', 'behind to the left', 'to your left', 'ahead to the left'];
const REL_AR = ['قدامك', 'قدامك ناحية اليمين', 'على يمينك', 'ورا ناحية اليمين', 'وراك', 'ورا ناحية الشمال', 'على شمالك', 'قدامك ناحية الشمال'];

const sector = (deg: number) => Math.round((((deg % 360) + 360) % 360) / 45) % 8;

/** Direction words. With a heading: relative to where the phone points. Without: compass. */
export function describeDirection(bearing: number, heading: number | null, isAr: boolean): string {
  if (heading === null || !Number.isFinite(heading)) {
    const i = sector(bearing);
    return isAr ? `ناحية ${CARDINAL_AR[i]}` : `toward the ${CARDINAL_EN[i]}`;
  }
  const i = sector(bearing - heading);
  return isAr ? REL_AR[i] : REL_EN[i];
}

export function describeDistance(m: number, isAr: boolean): string {
  const r = m < 100 ? Math.max(5, Math.round(m / 5) * 5) : Math.round(m / 10) * 10;
  return isAr ? `حوالي ${r} متر` : `about ${r} metres`;
}
