import { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { trpc, queryClient, trpcClient } from './trpc';

interface TRPCProviderProps {
  children: ReactNode;
}

export function TRPCProvider({ children }: TRPCProviderProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        {children}
      </trpc.Provider>
    </QueryClientProvider>
  );
} 