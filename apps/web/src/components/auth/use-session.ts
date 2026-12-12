import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@client/lib/api";
import { ApiClientError } from "@client/lib/api-client";

const sessionKey = ["session"];

export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: async () => {
      try {
        return await api.me();
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 401) return null;
        throw error;
      }
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
    staleTime: 0,
    refetchOnReconnect: false,
  });
}

export function useLogout(onSuccess: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.logout,
    networkMode: "always",
    onSuccess() {
      client.setQueryData(sessionKey, null);
      onSuccess();
    },
  });
}
