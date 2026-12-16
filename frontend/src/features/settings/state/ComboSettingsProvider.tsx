import { createContext, useContext, useState, type ReactNode } from 'react';
import type { FormComboDto } from '../../characters/api/characterDto';
const Context = createContext<{
  selected: FormComboDto[];
  setSelected: (value: FormComboDto[]) => void;
}>({ selected: [], setSelected: () => {} });
export function ComboSettingsProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<FormComboDto[]>([]);
  return <Context.Provider value={{ selected, setSelected }}>{children}</Context.Provider>;
}
export const useComboSettings = () => useContext(Context);
