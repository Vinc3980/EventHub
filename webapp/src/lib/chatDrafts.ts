import { CHAT_DRAFT_PREFIX } from './constants';

/** Per-conversation unsent draft persistence (survives switching + reloads). */
export function draftKey(chatId: string): string {
  return `${CHAT_DRAFT_PREFIX}${chatId}`;
}

export function loadChatDraft(chatId: string): string {
  if (!chatId || typeof window === 'undefined' || !window.localStorage) return '';
  try {
    return window.localStorage.getItem(draftKey(chatId)) ?? '';
  } catch {
    return '';
  }
}

export function saveChatDraft(chatId: string, text: string): void {
  if (!chatId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (text.length === 0) window.localStorage.removeItem(draftKey(chatId));
    else window.localStorage.setItem(draftKey(chatId), text);
  } catch {
    // Storage may be full or blocked (private mode); drafts are best-effort.
  }
}

export function clearChatDraft(chatId: string): void {
  saveChatDraft(chatId, '');
}
