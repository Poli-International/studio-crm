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

// The items that will be used up within 30 days, at the pace of the last 30 (1.0.98). used: { item number: how many }
export function runningOut(items, used) {
  return items.map((i) => ({ name: i.name, quantity: Number(i.quantity) || 0, days: Math.floor((Number(i.quantity) || 0) / ((used[i.id] || 0) / 30)) }))
    .filter((i) => i.days <= 30).sort((a, b) => a.days - b.days);   // nothing used: Infinity or NaN, not listed
}
