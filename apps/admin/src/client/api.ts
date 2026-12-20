import { healthResponseSchema } from '@zitdcars/shared';
import { queryOptions } from '@tanstack/react-query';

export const healthQuery = queryOptions({
  queryKey: ['health'],
  queryFn: async () => {
    const res = await fetch('/api/health');
    return healthResponseSchema.parse(await res.json());
  },
});
