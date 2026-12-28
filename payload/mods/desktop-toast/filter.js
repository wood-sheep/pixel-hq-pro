// Pure notification filter: returns why a macOS notification is skipped, or null to send it.
export const DEFAULTS = { notifyDone: true, notifyBlocked: true, skipWhenViewing: true };
export const COOLDOWN_MS = 5000;

// facts: { blocked, hasParent, unread (false: the owner has read the reply), viewing (Herdr is the front window), lastSentAt, now }. A worker's blocked and an unread-less blocked still notify.
export function skipReason(config, facts) {
  const c = { ...DEFAULTS, ...config };
  if (facts.blocked ? !c.notifyBlocked : !c.notifyDone) return facts.blocked ? "blocked-off" : "done-off";
  if (!facts.blocked) {
    if (facts.hasParent) return "worker-done";
    if (facts.unread === false) return c.skipWhenViewing && facts.viewing ? "viewing" : "already-read";
  }
  if (facts.lastSentAt != null && facts.now - facts.lastSentAt < COOLDOWN_MS) return "cooldown";
  return null;
}
