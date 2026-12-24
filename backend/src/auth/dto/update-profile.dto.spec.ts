import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateProfileDto } from './update-profile.dto.js';

describe('UpdateProfileDto', () => {
  it.each([
    ['  Friday  ', 'Friday'],
    ['Atlas', 'Atlas'],
    ['A'.repeat(30), 'A'.repeat(30)],
  ])('trims and accepts assistant name %j', async (value, expected) => {
    const dto = plainToInstance(UpdateProfileDto, { aiName: value });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.aiName).toBe(expected);
  });

  it.each([' ', 'X', 'A'.repeat(31)])(
    'rejects invalid assistant name %j',
    async (aiName) => {
      const errors = await validate(
        plainToInstance(UpdateProfileDto, { aiName }),
      );

      expect(errors.some((error) => error.property === 'aiName')).toBe(true);
    },
  );

  it('accepts supported assistant and regional preferences', async () => {
    const dto = plainToInstance(UpdateProfileDto, {
      assistantPersonality: 'calm',
      assistantResponseStyle: 'concise',
      assistantLanguage: 'Burmese',
      timeFormat: 'twenty_four_hour',
      dateFormat: 'year_month_day',
      weekStartsOn: 'monday',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects unsupported assistant and regional preferences', async () => {
    const errors = await validate(
      plainToInstance(UpdateProfileDto, {
        assistantPersonality: 'sarcastic',
        assistantResponseStyle: 'verbose',
        assistantLanguage: 'Thai',
        timeFormat: 'whenever',
        dateFormat: 'random',
        weekStartsOn: 'tuesday',
      }),
    );

    expect(errors.map(({ property }) => property).sort()).toEqual([
      'assistantLanguage',
      'assistantPersonality',
      'assistantResponseStyle',
      'dateFormat',
      'timeFormat',
      'weekStartsOn',
    ]);
  });
});
