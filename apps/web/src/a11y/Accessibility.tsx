import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/** Text size steps for A- / A / A+ (PRD §4.3): 87.5% / 100% / 112.5% of the root font size. */
export const TEXT_SIZES = [87.5, 100, 112.5] as const;
type TextSize = (typeof TEXT_SIZES)[number];

type A11yState = {
  textSize: TextSize;
  setTextSize: (s: TextSize) => void;
  highContrast: boolean;
  toggleHighContrast: () => void;
};

const Ctx = createContext<A11yState | null>(null);
const SIZE_KEY = 'eseva.textSize';
const HC_KEY = 'eseva.highContrast';

function readSize(): TextSize {
  const v = Number(localStorage.getItem(SIZE_KEY));
  return (TEXT_SIZES as readonly number[]).includes(v) ? (v as TextSize) : 100;
}

export function AccessibilityProvider({ children }: { children: ReactNode }) {
  const [textSize, setSize] = useState<TextSize>(readSize);
  const [highContrast, setHc] = useState(() => localStorage.getItem(HC_KEY) === 'true');

  useEffect(() => {
    document.documentElement.style.fontSize = `${textSize}%`;
    localStorage.setItem(SIZE_KEY, String(textSize));
  }, [textSize]);

  useEffect(() => {
    document.documentElement.classList.toggle('hc', highContrast);
    localStorage.setItem(HC_KEY, String(highContrast));
  }, [highContrast]);

  const setTextSize = useCallback((s: TextSize) => setSize(s), []);
  const toggleHighContrast = useCallback(() => setHc((v) => !v), []);
  const value = useMemo(
    () => ({ textSize, setTextSize, highContrast, toggleHighContrast }),
    [textSize, setTextSize, highContrast, toggleHighContrast],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAccessibility() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAccessibility must be used inside AccessibilityProvider');
  return v;
}
