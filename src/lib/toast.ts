export type ToastKind = 'ok' | 'error' | 'active' | 'quoted' | 'won' | 'lost' | 'archived';
export const toast = (msg: string, kind: ToastKind = 'ok') => {
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { msg, kind } }));
};
