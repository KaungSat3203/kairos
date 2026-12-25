import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateEventDto } from './update-event.dto.js';

describe('UpdateEventDto outcome validation', () => {
  it.each(['cancelled', 'completed', 'missed'])(
    'accepts the %s outcome',
    async (status) => {
      const errors = await validate(
        plainToInstance(UpdateEventDto, { status }),
      );
      expect(errors).toHaveLength(0);
    },
  );

  it.each([null, 'scheduled', 'unknown'])(
    'rejects invalid outcome %j',
    async (status) => {
      const errors = await validate(
        plainToInstance(UpdateEventDto, { status }),
      );
      expect(errors.some((error) => error.property === 'status')).toBe(true);
    },
  );
});
