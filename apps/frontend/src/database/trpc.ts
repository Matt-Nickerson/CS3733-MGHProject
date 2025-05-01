import { createTRPCReact } from '@trpc/react-query';
import { httpBatchLink } from '@trpc/client';
import { QueryClient } from '@tanstack/react-query';
import type { appRouter } from '../../../backend/src/app';

// Create the React Query client
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

// Create the TRPC client
export const trpc = createTRPCReact<typeof appRouter>();

// Create a TRPC client for provider
export const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: '/api',
    }),
  ],
});

// Note: The backward compatibility layer (useTRPC function) has been removed - 
// pls pls make sure to use direct TRPC hooks (trpc.router.procedure.useQuery/useMutation)
