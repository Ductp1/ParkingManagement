import { useEffect, useRef } from 'react';
import type { useLayoutEditing } from './useLayoutEditing';

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Phím tắt của trình vẽ sơ đồ (hoàn tác, xoay, xóa, mũi tên); bỏ qua khi đang mở hộp thoại hoặc gõ trong ô nhập. */
export function useLayoutShortcuts(editing: ReturnType<typeof useLayoutEditing>, dialogOpen: boolean) {
  // Phím tắt nghe ở window vì Safari không focus nút khi bấm chuột. Ref giữ trạng thái mới nhất.
  const latest = useRef({ editing, dialogOpen });
  useEffect(() => {
    latest.current = { editing, dialogOpen };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { editing: current, dialogOpen: open } = latest.current;
      const target = e.target as HTMLElement;
      if (open || target.closest?.('input, textarea, select, dialog, [role="dialog"]')) return;
      const command = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (command && (key === 'z' || key === 'y')) {
        e.preventDefault();
        if (key === 'y' || e.shiftKey) current.redo();
        else current.undo();
        return;
      }
      if (e.key === 'Escape') current.clearSelection();
      if (!current.selected.length) return;
      if (key === 'r' && !command) return current.rotateSelection();
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        current.deleteSelection();
      } else if (ARROWS[e.key]) {
        e.preventDefault();
        current.nudge(...ARROWS[e.key]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
