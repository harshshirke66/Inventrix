"use client";

import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => {
    const client: QueryClient = new QueryClient({
      mutationCache: new MutationCache({
        // One change (a pick, an order, a receipt) shows up on many screens.
        onSuccess: () => void client.invalidateQueries(),
        // Actions without their own error message still have to report failure.
        onError: (error, _variables, _context, mutation) => {
          if (!mutation.options.onError) window.alert(error.message);
        },
      }),
      defaultOptions: {
        queries: {
          staleTime: 30 * 1000,
          // Workers check boxes in from phones, so open screens re-read on their own.
          refetchInterval: 15 * 1000,
          retry: 1,
        },
      },
    });
    return client;
  });

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
