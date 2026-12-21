import { createContext, useContext, type ReactNode } from 'react';

export interface DropdownPlacementContextValue {
  preferMenuRight: boolean;
}

const DropdownPlacementContext = createContext<DropdownPlacementContextValue>({
  preferMenuRight: false,
});

export function DropdownPlacementProvider({
  preferMenuRight,
  children,
}: {
  preferMenuRight: boolean;
  children: ReactNode;
}) {
  return (
    <DropdownPlacementContext.Provider value={{ preferMenuRight }}>
      {children}
    </DropdownPlacementContext.Provider>
  );
}

export function useDropdownPlacement(): DropdownPlacementContextValue {
  return useContext(DropdownPlacementContext);
}
