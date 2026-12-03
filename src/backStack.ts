import { useEffect, useRef } from 'react';
import { setGlobalAndroidBackHandler } from './nativeAlarm';

type BackEntry = {
  id: number;
  handler: () => void;
};

let seq = 1;
const stack: BackEntry[] = [];
let initialized = false;

function handleTopBack(): boolean {
  if (stack.length === 0) return false;
  const top = stack[stack.length - 1];
  top.handler();
  return true;
}

export function initBackSystem(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  setGlobalAndroidBackHandler(handleTopBack);

  window.addEventListener('popstate', () => {
    if (stack.length > 0) {
      handleTopBack();
    }
  });
}

export function useBackHandler(active: boolean, onBack: () => void): void {
  const cbRef = useRef(onBack);
  cbRef.current = onBack;

  useEffect(() => {
    initBackSystem();
    if (!active) return;

    const id = seq++;
    const entry: BackEntry = {
      id,
      handler: () => cbRef.current(),
    };
    stack.push(entry);

    // Empilha estado leve no history para gesto voltar no navegador mobile também funcionar
    try {
      window.history.pushState({ agendaModal: id }, '');
    } catch {
      // ignora
    }

    return () => {
      const idx = stack.findIndex((item) => item.id === id);
      if (idx >= 0) stack.splice(idx, 1);
    };
  }, [active]);
}
