import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import { StatusChip } from './StatusChip';
import { StatusCard } from './StatusCard';
import { FormField, Input } from './FormField';
import { Modal } from './Modal';
import { Button } from './Button';

describe('StatusChip', () => {
  it('always shows the status as text', () => {
    render(<StatusChip status="OBJECTION_RAISED" />);
    expect(screen.getByText('! Objection raised')).toBeInTheDocument();
  });
});

describe('StatusCard', () => {
  it('is a link and shows ACTION NEEDED only when emphasised with a count', () => {
    const { rerender } = render(
      <MemoryRouter>
        <StatusCard title="Objected" count={1} icon="warning" percent={17} subText="Needs your action" to="/applications" emphasis />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /Objected/ })).toHaveAttribute('href', '/applications');
    expect(screen.getByText('ACTION NEEDED')).toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <StatusCard title="Objected" count={0} icon="warning" percent={0} subText="Needs your action" to="/applications" emphasis />
      </MemoryRouter>,
    );
    expect(screen.queryByText('ACTION NEEDED')).not.toBeInTheDocument();
  });
});

describe('FormField', () => {
  it('links label, required state and error to the input', () => {
    render(
      <FormField label="Email" required error="Enter a valid email">
        <Input />
      </FormField>,
    );
    const input = screen.getByLabelText(/Email/);
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter a valid email');
  });
});

describe('Modal', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Open</Button>
        <Modal open={open} title="Confirm" onClose={() => setOpen(false)} footer={<Button onClick={() => setOpen(false)}>OK</Button>}>
          <p>Body</p>
        </Modal>
      </>
    );
  }

  it('is a labelled modal dialog, closes on Escape and returns focus', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Confirm' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});
