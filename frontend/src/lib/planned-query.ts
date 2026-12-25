export const plannedQueryKey = (userId: string, historyPage = 0) =>
  ["planned", userId, historyPage] as const;
