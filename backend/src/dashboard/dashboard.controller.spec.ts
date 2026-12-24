import { DashboardController } from './dashboard.controller.js';

describe('DashboardController', () => {
  it('uses the authenticated user id for the overview', async () => {
    const dashboardService = {
      findOverview: vi.fn().mockResolvedValue({ date: '2026-12-24' }),
    };
    const controller = new DashboardController(dashboardService as never);

    await expect(
      controller.findOverview({
        sub: 'user_123',
        email: 'user@example.com',
      }),
    ).resolves.toEqual({ date: '2026-12-24' });
    expect(dashboardService.findOverview).toHaveBeenCalledWith('user_123');
  });
});
