import { createTRPCReact } from '@trpc/react-query';
import { createTRPCClient, httpBatchLink } from '@trpc/client';
import { QueryClient } from '@tanstack/react-query';
import type { AppRouter } from '../../../apps/backend/src/app';

// Create a new QueryClient instance
export const queryClient = new QueryClient();

// Create the tRPC client
export const trpcClient = createTRPCClient<AppRouter>({
    links: [
        httpBatchLink({
            url: '/api', // Express server endpoint
        }),
    ],
});

// Export the tRPC React hooks
export const trpc = createTRPCReact<AppRouter>();

// Backward compatibility for components still using the old API
// @deprecated - Use trpc instead
export const useTRPC = () => trpc;

// Create a context wrapper for compatibility
export const createTRPCContext = () => ({
    TRPCProvider: trpc.Provider,
    useTRPC: () => trpc,
    useTRPCClient: () => trpcClient
});
