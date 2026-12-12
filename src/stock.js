// When an item counts as low (1.0.49, B17): at or below its own "Reorder at"; without one, its category's number
// in Settings, Stock; without that, the studio's number there; without that, 10. The screens apply the same rule
// (reorderAt in public/app-features.js). `settings` is the `inventory` part of the studio settings.
const number = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function reorderAt(item, settings = {}) {
  const own = number(item && item.reorder_point);
  if (own !== null) return own;
  const cat = String((item && (item.category || item.item_type)) || '').toLowerCase();
  const byCategory = Object.entries((settings && settings.categoryThresholds) || {}).find(([k]) => k.toLowerCase() === cat);
  const fromCategory = byCategory ? number(byCategory[1]) : null;
  if (fromCategory !== null) return fromCategory;
  const studio = number(settings && settings.reorderThreshold);
  return studio !== null ? studio : 10;
}
