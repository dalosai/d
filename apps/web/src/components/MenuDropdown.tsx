import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { Icon, type IconName } from './Icon';

const MenuDropdownCloseContext = createContext<(() => void) | null>(null);

function useCloseOnOutside(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, ref]);
}

export interface MenuDropdownProps {
  menuLabel: string;
  icon: IconName;
  children: ReactNode;
  className?: string;
  placement?: 'auto' | 'end';
}

export function MenuDropdown({
  menuLabel,
  icon,
  children,
  className = '',
  placement = 'auto',
}: MenuDropdownProps) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useCloseOnOutside(rootRef, open, () => setOpen(false));

  function onTriggerClick(event: ReactMouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    setOpen((value) => !value);
  }

  return (
    <div
      ref={rootRef}
      className={`menu-dropdown${className ? ` ${className}` : ''}${open ? ' menu-dropdown--open' : ''}`}
    >
      <button
        type="button"
        className="icon-btn"
        onClick={onTriggerClick}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={menuLabel}
        title={menuLabel}
      >
        <Icon name={icon} size={22} />
      </button>
      {open ? (
        <MenuDropdownCloseContext.Provider value={() => setOpen(false)}>
          <ul
            id={menuId}
            role="menu"
            className={`dropdown-menu${placement === 'end' ? ' dropdown-menu--end' : ''}`}
          >
            {children}
          </ul>
        </MenuDropdownCloseContext.Provider>
      ) : null}
    </div>
  );
}

export interface MenuDropdownItemProps {
  label: string;
  selected?: boolean;
  onSelect: () => void;
}

export function MenuDropdownItem({ label, selected = false, onSelect }: MenuDropdownItemProps) {
  const close = useContext(MenuDropdownCloseContext);
  return (
    <li role="none">
      <button
        type="button"
        role="menuitemradio"
        className="dropdown-item"
        aria-checked={selected}
        onClick={() => {
          onSelect();
          close?.();
        }}
      >
        <span className="dropdown-item-label">{label}</span>
        {selected ? <Icon name="check" size={20} aria-hidden /> : null}
      </button>
    </li>
  );
}
