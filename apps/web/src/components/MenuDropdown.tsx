import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';
import { computeMenuCoords } from './menuPosition';

const MenuDropdownCloseContext = createContext<(() => void) | null>(null);

function useCloseOnOutside(
  triggerRef: RefObject<HTMLElement | null>,
  menuRef: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      onClose();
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
  }, [open, onClose, triggerRef, menuRef]);
}

export interface MenuDropdownProps {
  menuLabel: string;
  icon: IconName;
  children: ReactNode;
  className?: string;
  placement?: 'auto' | 'end';
  preferRight?: boolean;
}

export function MenuDropdown({
  menuLabel,
  icon,
  children,
  className = '',
  placement = 'auto',
  preferRight = false,
}: MenuDropdownProps) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number } | null>(null);

  const close = useCallback(() => setOpen(false), []);

  useCloseOnOutside(triggerRef, menuRef, open, close);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) {
      return;
    }
    const triggerRect = trigger.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    setMenuCoords(
      computeMenuCoords(triggerRect, menuRect.width, menuRect.height, {
        alignEnd: placement === 'end',
        preferRight,
      }),
    );
  }, [placement, preferRight]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuCoords(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition, children]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onReposition = () => updatePosition();
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, updatePosition]);

  function onTriggerClick(event: ReactMouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    setOpen((value) => !value);
  }

  const menuPortal =
    open && typeof document !== 'undefined'
      ? createPortal(
          <MenuDropdownCloseContext.Provider value={close}>
            <ul
              ref={menuRef}
              id={menuId}
              role="menu"
              className="dropdown-menu dropdown-menu--portal"
              style={{
                position: 'fixed',
                top: menuCoords?.top ?? -9999,
                left: menuCoords?.left ?? -9999,
                visibility: menuCoords ? 'visible' : 'hidden',
              }}
            >
              {children}
            </ul>
          </MenuDropdownCloseContext.Provider>,
          document.body,
        )
      : null;

  return (
    <div
      ref={rootRef}
      className={`menu-dropdown${className ? ` ${className}` : ''}${open ? ' menu-dropdown--open' : ''}`}
    >
      <button
        ref={triggerRef}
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
      {menuPortal}
    </div>
  );
}

export interface MenuDropdownItemProps {
  label: string;
  selected?: boolean;
  onSelect: () => void;
}

export function MenuDropdownItem({ label, selected = false, onSelect }: MenuDropdownItemProps) {
  const closeMenu = useContext(MenuDropdownCloseContext);
  return (
    <li role="none">
      <button
        type="button"
        role="menuitemradio"
        className="dropdown-item"
        aria-checked={selected}
        onClick={() => {
          onSelect();
          closeMenu?.();
        }}
      >
        <span className="dropdown-item-label">{label}</span>
        {selected ? <Icon name="check" size={20} aria-hidden /> : null}
      </button>
    </li>
  );
}
