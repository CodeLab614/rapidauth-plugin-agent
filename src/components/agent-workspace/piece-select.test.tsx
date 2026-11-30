import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PieceSelect } from './piece-select';

const captured = vi.hoisted(() => ({ onValueChange: null as null | ((value: string) => void) }));

vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <div data-testid="menu">{children}</div>,
  DropdownMenuTrigger: ({ children, disabled }: { children: ReactNode; disabled?: boolean }) => (
    <div data-testid="trigger" data-disabled={disabled ? 'true' : 'false'}>
      {children}
    </div>
  ),
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuRadioGroup: ({
    children,
    value,
    onValueChange,
  }: {
    children: ReactNode;
    value: string;
    onValueChange: (value: string) => void;
  }) => {
    captured.onValueChange = onValueChange;
    return <div data-value={value}>{children}</div>;
  },
  DropdownMenuRadioItem: ({ children, value }: { children: ReactNode; value: string }) => (
    <div data-option={value}>{children}</div>
  ),
}));

const options = [
  { value: 'auto', label: 'Auto' },
  { value: 'high', label: 'High' },
];

describe('PieceSelect', () => {
  it('shows the filter-piece trigger with the name, selected label and every option', () => {
    const onValueChange = vi.fn();
    const html = renderToStaticMarkup(
      <PieceSelect
        label="Reasoning"
        value="high"
        options={options}
        placeholder="Reasoning"
        icon={<svg data-testid="icon" />}
        onValueChange={onValueChange}
      />,
    );

    expect(html).toContain('aria-label="Reasoning"');
    expect(html).toContain('data-testid="icon"');
    expect(html).toContain('>High<');
    expect(html).toContain('data-option="auto"');
    expect(html).toContain('data-value="high"');
    expect(html).toContain('data-disabled="false"');
    captured.onValueChange?.('auto');
    expect(onValueChange).toHaveBeenCalledWith('auto');
  });

  it('falls back to the placeholder and dims the piece when disabled', () => {
    const html = renderToStaticMarkup(
      <PieceSelect
        label="Model"
        value="missing"
        options={[]}
        placeholder="Loading models…"
        disabled
        onValueChange={vi.fn()}
      />,
    );

    expect(html).toContain('Loading models…');
    expect(html).toContain('opacity-50');
    expect(html).toContain('data-disabled="true"');
  });
});
