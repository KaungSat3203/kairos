import { PlannedController } from './planned.controller.js';

describe('PlannedController', () => {
  it('uses the authenticated user id for the planned query', async () => {
    const plannedService = {
      findAll: vi.fn().mockResolvedValue({ timeZone: 'UTC', items: [] }),
    };
    const controller = new PlannedController(plannedService as never);

    await expect(
      controller.findAll(
        { sub: 'user_123', email: 'user@example.com' },
        { historyPage: 0 },
      ),
    ).resolves.toEqual({ timeZone: 'UTC', items: [] });
    expect(plannedService.findAll).toHaveBeenCalledWith('user_123', 0);
  });
});
