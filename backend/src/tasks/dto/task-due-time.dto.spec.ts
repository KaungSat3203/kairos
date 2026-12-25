import { validate } from 'class-validator';
import { CreateTaskDto } from './create-task.dto.js';
import { UpdateTaskDto } from './update-task.dto.js';

describe('task due-time validation', () => {
  it('accepts a valid optional wall-clock time on create and update', async () => {
    const createErrors = await validate(
      Object.assign(new CreateTaskDto(), {
        title: 'Send report',
        dueDate: '2026-12-31',
        dueTime: '17:05',
      }),
    );
    const updateErrors = await validate(
      Object.assign(new UpdateTaskDto(), { dueTime: '17:05' }),
    );

    expect(createErrors).toHaveLength(0);
    expect(updateErrors).toHaveLength(0);
  });

  it.each(['24:00', '17:60', '5:00 PM'])(
    'rejects invalid time %s',
    async (dueTime) => {
      const errors = await validate(
        Object.assign(new CreateTaskDto(), {
          title: 'Send report',
          dueDate: '2026-12-31',
          dueTime,
        }),
      );

      expect(errors.some((error) => error.property === 'dueTime')).toBe(true);
    },
  );
});
