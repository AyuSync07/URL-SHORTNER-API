import { useState, useEffect, useCallback, useRef } from 'react';
import { snipApi } from '../services/snipApi.js';

export function useSnipLinks() {
  const [links, setLinks] = useState([]);
  const [stats, setStats] = useState({
    totalLinks: 0,
    totalClicks: 0,
    activeLinks: 0,
    expiringSoonLinks: 0,
    expiredLinks: 0,
    topLink: null,
  });
  const [apiHealth, setApiHealth] = useState({
    status: 'checking', // 'online' | 'degraded' | 'offline' | 'checking'
    database: 'disconnected',
  });
  const [query, setQuery] = useState({
    search: '',
    status: 'all',
    sort: 'clicks',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedLink, setSelectedLink] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [lastTicket, setLastTicket] = useState(null);

  const selectedIdRef = useRef(null);
  const lastTicketIdRef = useRef(null);

  useEffect(() => {
    selectedIdRef.current = selectedLink ? selectedLink.id : null;
  }, [selectedLink]);

  useEffect(() => {
    lastTicketIdRef.current = lastTicket ? lastTicket.id : null;
  }, [lastTicket]);

  const refreshHealth = useCallback(async () => {
    try {
      const data = await snipApi.getHealth();
      setApiHealth({
        status: data.database === 'connected' ? 'online' : 'degraded',
        database: data.database || 'disconnected',
      });
    } catch {
      setApiHealth({ status: 'offline', database: 'disconnected' });
    }
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const data = await snipApi.getStats();
      setStats(data);
    } catch {
      // handled gracefully by health badge
    }
  }, []);

  const refreshLinks = useCallback(
    async (overrideQuery) => {
      const activeQuery = overrideQuery || query;
      setLoading(true);
      setError(null);
      try {
        const data = await snipApi.getUrls(activeQuery);
        setLinks(Array.isArray(data) ? data : []);
      } catch (err) {
        setError(err.message || 'Failed to fetch links.');
      } finally {
        setLoading(false);
      }
    },
    [query]
  );

  const refreshDetails = useCallback(async (id) => {
    if (!id) return null;
    setLoadingDetails(true);
    try {
      const doc = await snipApi.getUrlById(id);
      if (selectedIdRef.current === id) {
        setSelectedLink(doc);
      }
      if (lastTicketIdRef.current === id) {
        setLastTicket(doc);
      }
      return doc;
    } catch {
      return null;
    } finally {
      setLoadingDetails(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshHealth(), refreshStats(), refreshLinks()]);
    if (selectedIdRef.current) {
      await refreshDetails(selectedIdRef.current);
    }
    if (lastTicketIdRef.current && lastTicketIdRef.current !== selectedIdRef.current) {
      try {
        const updatedTicket = await snipApi.getUrlById(lastTicketIdRef.current);
        if (lastTicketIdRef.current === updatedTicket.id) {
          setLastTicket(updatedTicket);
        }
      } catch {
        // ticket may have been deleted
      }
    }
  }, [refreshHealth, refreshStats, refreshLinks, refreshDetails]);

  useEffect(() => {
    refreshHealth();
    refreshStats();
  }, [refreshHealth, refreshStats]);

  useEffect(() => {
    const timer = setTimeout(() => {
      refreshLinks(query);
    }, query.search ? 180 : 0);
    return () => clearTimeout(timer);
  }, [query, refreshLinks]);

  // Refresh clicks & telemetry automatically when user returns from redirect tab
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshAll();
      }
    };
    const handleFocus = () => {
      refreshAll();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [refreshAll]);

  const openInspector = useCallback(async (id) => {
    if (!id) return;
    setLoadingDetails(true);
    try {
      const doc = await snipApi.getUrlById(id);
      setSelectedLink(doc);
    } finally {
      setLoadingDetails(false);
    }
  }, []);

  const closeInspector = useCallback(() => {
    setSelectedLink(null);
  }, []);

  const createLink = useCallback(
    async (payload) => {
      const created = await snipApi.createUrl(payload);
      setLastTicket(created);
      await Promise.all([refreshStats(), refreshLinks()]);
      return created;
    },
    [refreshStats, refreshLinks]
  );

  const updateLink = useCallback(
    async (id, payload) => {
      const updated = await snipApi.updateUrl(id, payload);
      setSelectedLink(updated);
      if (lastTicketIdRef.current === id) {
        setLastTicket(updated);
      }
      await Promise.all([refreshStats(), refreshLinks()]);
      return updated;
    },
    [refreshStats, refreshLinks]
  );

  const deleteLink = useCallback(
    async (id) => {
      await snipApi.deleteUrl(id);
      if (selectedIdRef.current === id) {
        setSelectedLink(null);
      }
      if (lastTicketIdRef.current === id) {
        setLastTicket(null);
      }
      await Promise.all([refreshStats(), refreshLinks()]);
    },
    [refreshStats, refreshLinks]
  );

  const checkAlias = useCallback((alias) => snipApi.checkAlias(alias), []);

  return {
    links,
    stats,
    apiHealth,
    query,
    setQuery,
    loading,
    error,
    selectedLink,
    loadingDetails,
    lastTicket,
    setLastTicket,
    openInspector,
    closeInspector,
    createLink,
    updateLink,
    deleteLink,
    checkAlias,
    refreshAll,
    refreshStats,
    refreshLinks,
    refreshDetails,
  };
}
