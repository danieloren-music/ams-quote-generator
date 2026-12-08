let activeActivities = 0;

export function isActivityActive() {
  return activeActivities > 0;
}

export function beginActivity() {
  if (typeof window === 'undefined') return () => {};

  activeActivities += 1;
  window.dispatchEvent(new CustomEvent('app-activity', { detail: { active: true } }));

  let finished = false;
  return () => {
    if (finished) return;
    finished = true;
    activeActivities = Math.max(0, activeActivities - 1);
    window.dispatchEvent(new CustomEvent('app-activity', { detail: { active: isActivityActive() } }));
  };
}
