import React, { createContext, useContext, useState, useEffect } from 'react';

export type ChamberTheme = 'light' | 'dark';

interface ThemeContextValue {
  theme: ChamberTheme;
  isLight: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ChamberTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  isLight: true,
  toggleTheme: () => {},
  setTheme: () => {},
});

const STORAGE_KEY = 'chamber_theme_mode';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ChamberTheme>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore storage access errors
    }
    return 'light';
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore storage access errors
    }
  }, [theme]);

  const toggleTheme = () => {
    setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isLight: theme === 'light',
        toggleTheme,
        setTheme: setThemeState,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
