import React from 'react';

import { fireEvent, render, screen, within } from '@testing-library/react';

import ScheduleModal from '../components/ScheduleModal';
import StepsModal from '../components/StepsModal';
import TemplateCard from '../components/TemplateCard';
import TemplateModal from '../components/TemplateModal';
import UpcomingRow from '../components/UpcomingRow';

import type { TaskSchedule, TaskTemplate } from '../../../store/maintenance/types';

const mockDispatch = jest.fn();
beforeEach(() => {
  // CRA resets mock implementations between tests, so set it up each time.
  mockDispatch.mockImplementation(() => ({ unwrap: () => Promise.resolve({ facilities: [], lanes: [] }) }));
});
jest.mock('react-redux', () => ({ useDispatch: () => mockDispatch }));
jest.mock('../../../contexts/CentreNavContext', () => ({
  useCentreNav: () => ({ activeCentre: { code: 'BLR01', timezone: 'Asia/Kolkata' } }),
}));
jest.mock('../../../store/store', () => ({}));
jest.mock('../../../rbac/permissions', () => ({ isGlobalScope: () => false }));
jest.mock('../../../store/centres/api', () => ({ getCentres: jest.fn(), getCentreDetails: jest.fn() }));
jest.mock('../../../store/maintenance/api', () => ({
  createTemplate: jest.fn(),
  updateTemplate: jest.fn(),
  uploadMaintenanceFile: jest.fn(),
  scheduleTask: jest.fn(),
  rescheduleNextTask: jest.fn(),
  unscheduleTask: jest.fn(),
}));

const tpl = (over: Partial<TaskTemplate> = {}): TaskTemplate =>
  ({
    id: 't1',
    title: 'Check the gym',
    description: 'desc',
    category: 'general',
    equipment: null,
    taskType: 'other',
    freqN: 1,
    freqUnit: 'week',
    steps: [],
    priority: 'medium',
    status: 'active',
    videoUrl: null,
    defaultLane: null,
    workCategory: 'general',
    centres: 'all',
    dueStyle: 'fixed',
    ...over,
  }) as unknown as TaskTemplate;

const renderSchedule = (t: TaskTemplate) =>
  render(<ScheduleModal facilityCode="BLR01" template={t} onClose={jest.fn()} onScheduled={jest.fn()} />);

describe('ScheduleModal (centre schedules a task)', () => {
  it('daily: no date field, says it starts today, button is "Start this task"', () => {
    renderSchedule(tpl({ freqUnit: 'day' }));
    expect(document.querySelector('input[type="date"]')).toBeNull();
    expect(screen.getByText(/First task:/)).toBeInTheDocument();
    expect(screen.getByText(/then every day/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start this task/ })).toBeInTheDocument();
  });

  it('weekly with a weekday: no date field and shows the exact first date', () => {
    renderSchedule(tpl({ freqUnit: 'week', weekday: 4 }));
    expect(document.querySelector('input[type="date"]')).toBeNull();
    expect(screen.getByText(/then every Friday/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start this task/ })).toBeInTheDocument();
  });

  it('weekly with NO weekday: the centre picks a date, normal button', () => {
    renderSchedule(tpl({ freqUnit: 'week', weekday: null }));
    expect(document.querySelector('input[type="date"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Confirm Schedule/ })).toBeInTheDocument();
  });

  it('every 2 weeks with a weekday says every 2 weeks', () => {
    renderSchedule(tpl({ freqN: 2, freqUnit: 'week', weekday: 0 }));
    expect(screen.getByText(/every 2 weeks Monday/)).toBeInTheDocument();
  });

  it('monthly and quarterly start today with no picker', () => {
    const { unmount } = renderSchedule(tpl({ freqUnit: 'month' }));
    expect(document.querySelector('input[type="date"]')).toBeNull();
    unmount();
    renderSchedule(tpl({ freqN: 3, freqUnit: 'month' }));
    expect(document.querySelector('input[type="date"]')).toBeNull();
    expect(screen.getByRole('button', { name: /Start this task/ })).toBeInTheDocument();
  });

  it('one-time: with a date -> auto, without a date -> picker', () => {
    const { unmount } = renderSchedule(tpl({ freqUnit: 'once', onceDate: '2026-12-20' }));
    expect(document.querySelector('input[type="date"]')).toBeNull();
    unmount();
    renderSchedule(tpl({ freqUnit: 'once', onceDate: null }));
    expect(document.querySelector('input[type="date"]')).not.toBeNull();
  });

  it('Machines & Lanes keeps the date picker and the lane field', () => {
    renderSchedule(tpl({ workCategory: 'machines_lanes', taskType: 'mech', freqUnit: 'week' }));
    expect(document.querySelector('input[type="date"]')).not.toBeNull();
    expect(screen.getByText('Lane')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm Schedule/ })).toBeInTheDocument();
  });
});

describe('TemplateModal (Add Task, General)', () => {
  const open = () => {
    render(<TemplateModal centreName="Bangalore" facilityCode="BLR01" onClose={jest.fn()} onSaved={jest.fn()} />);
    fireEvent.click(screen.getByText('General'));
  };

  it('weekday is optional: nothing selected by default, toggles on and off', () => {
    open();
    const mon = screen.getByRole('button', { name: 'Mon' });
    expect(screen.getByText(/No fixed day/)).toBeInTheDocument();
    fireEvent.click(mon);
    expect(screen.getByText(/Centres start on the next Mon/)).toBeInTheDocument();
    fireEvent.click(mon);
    expect(screen.getByText(/No fixed day/)).toBeInTheDocument();
  });

  it('Priority and Frequency are both present; Monthly has no day-of-month picker', () => {
    open();
    expect(screen.getByText('Priority')).toBeInTheDocument();
    const freq = screen.getAllByRole('combobox').find(s => within(s).queryByText('Quarterly')) as HTMLElement;
    fireEvent.change(freq, { target: { value: 'monthly' } });
    expect(screen.queryByText(/Day of the month/)).toBeNull();
    expect(screen.queryByText(/Day of the week/)).toBeNull();
  });

  it('checklist items are cards with a title and an image slot', () => {
    open();
    expect(screen.getByText(/No checklist items yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }));
    expect(screen.getByText('Item Title')).toBeInTheDocument();
    expect(screen.getByText('Upload Image')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.queryByText('Item Title')).toBeNull();
  });

  it('Due rule only shows for weekly / every 2 weeks', () => {
    open();
    expect(screen.getByText('Due rule')).toBeInTheDocument();
    const freq = screen.getAllByRole('combobox').find(s => within(s).queryByText('Quarterly')) as HTMLElement;
    fireEvent.change(freq, { target: { value: 'daily' } });
    expect(screen.queryByText('Due rule')).toBeNull();
  });
});

describe('StepsModal image viewer', () => {
  const steps = [{ stepId: 's1', order: 1, title: 'Look', imageUrl: 'https://x/img.png', videoUrl: null }];

  it('opens the image on the same page with an X, closes by X, Esc and backdrop', () => {
    render(<StepsModal steps={steps as never} title="T" onClose={jest.fn()} />);
    expect(document.querySelector('a[target="_blank"]')).toBeNull();
    fireEvent.click(screen.getByTitle('Click to enlarge'));
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    fireEvent.click(screen.getAllByLabelText('Close image')[1]);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByTitle('Click to enlarge'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByTitle('Click to enlarge'));
    fireEvent.click(screen.getAllByLabelText('Close image')[0]);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });
});

describe('UpcomingRow (collapsed future dates)', () => {
  const mkRow = (id: string, d: string) =>
    ({ id, scheduledDate: d, templateId: 't1', template: tpl() }) as unknown as TaskSchedule;
  const rows = ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01'].map((d, i) => mkRow(`r${i}`, d));

  it('shows 3 dates then +2 more; click a date opens its card; show less collapses', () => {
    render(<UpcomingRow renderCard={r => <div key={r.id}>CARD {r.scheduledDate}</div>} rows={rows} />);
    expect(screen.getByText('+2 more')).toBeInTheDocument();
    expect(screen.queryByText(/CARD/)).toBeNull();
    fireEvent.click(screen.getAllByTitle('Open this one')[0]);
    expect(screen.getByText(/CARD 2027-01-04/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('+2 more'));
    expect(screen.getAllByTitle('Open this one')).toHaveLength(5);
    fireEvent.click(screen.getByText('show less'));
    expect(screen.getAllByTitle('Open this one')).toHaveLength(3);
  });
});

describe('TemplateCard day tag', () => {
  const card = (t: TaskTemplate) => render(<TemplateCard canManage={false} template={t} onViewSteps={jest.fn()} />);

  it('shows "Fri · any day", "Fri", "Any day" and nothing for a plain weekly task', () => {
    const { unmount } = card(tpl({ weekday: 4, dueStyle: 'anyday' }));
    expect(screen.getByText('Fri · any day')).toBeInTheDocument();
    unmount();
    const r2 = card(tpl({ weekday: 4, dueStyle: 'fixed' }));
    expect(screen.getByText('Fri')).toBeInTheDocument();
    r2.unmount();
    const r3 = card(tpl({ weekday: null, dueStyle: 'anyday' }));
    expect(screen.getByText('Any day')).toBeInTheDocument();
    r3.unmount();
    card(tpl({ weekday: null, dueStyle: 'fixed' }));
    expect(screen.queryByText(/any day|^Fri$|^Mon$/i)).toBeNull();
  });

  it('shows no day tag for a daily task or a Machines & Lanes task', () => {
    const { unmount } = card(tpl({ freqUnit: 'day', weekday: null, dueStyle: 'fixed' }));
    expect(screen.queryByText(/any day/i)).toBeNull();
    unmount();
    card(tpl({ workCategory: 'machines_lanes', weekday: null, dueStyle: 'fixed' }));
    expect(screen.queryByText(/any day/i)).toBeNull();
  });
});

describe('Editing the weekday asks first', () => {
  const edit = (t: TaskTemplate) => render(<TemplateModal template={t} onClose={jest.fn()} onSaved={jest.fn()} />);

  it('asks to confirm when the weekday changes, and does not save if cancelled', () => {
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
    edit(tpl({ weekday: 4 }));
    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Task' }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy.mock.calls[0][0]).toMatch(/Friday to Tuesday/);
    expect(confirmSpy.mock.calls[0][0]).toMatch(/every centre/);
    expect(mockDispatch).not.toHaveBeenCalledWith(expect.anything());
  });

  it('does not ask when the weekday is unchanged', () => {
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
    edit(tpl({ weekday: 4 }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Task' }));
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('does not ask for a task that had no weekday before', () => {
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
    edit(tpl({ weekday: null }));
    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Task' }));
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});
