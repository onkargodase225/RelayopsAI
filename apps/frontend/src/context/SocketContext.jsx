import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthContext.jsx';
import { getAccessToken, resolveApiOrigin } from '../services/api.js';

const SocketContext = createContext({ connected: false, lastEvent: null });

export function SocketProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setConnected(false);
      return undefined;
    }

    const token = getAccessToken();
    if (!token) return undefined;

    const socketUrl = import.meta.env.VITE_SOCKET_URL || resolveApiOrigin();
    const socket = io(socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('event.created', (payload) => {
      setLastEvent({ type: 'event.created', payload, at: Date.now() });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    });

    socket.on('delivery.updated', (payload) => {
      setLastEvent({ type: 'delivery.updated', payload, at: Date.now() });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['deliveries'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      if (payload?.eventRefId) {
        queryClient.invalidateQueries({ queryKey: ['event', payload.eventRefId] });
      }
      if (payload?.deliveryId) {
        queryClient.invalidateQueries({ queryKey: ['delivery', payload.deliveryId] });
      }
    });

    socket.on('integration.updated', () => {
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [isAuthenticated, queryClient]);

  return (
    <SocketContext.Provider value={{ connected, lastEvent }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}

