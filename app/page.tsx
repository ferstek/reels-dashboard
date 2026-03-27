'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  CartesianGrid,
} from 'recharts';

type TabKey = 'tabla' | 'insights';
type SortKey =
  | 'account'
  | 'title'
  | 'postedAt'
  | 'views'
  | 'likes'
  | 'comments'
  | 'saves'
  | 'duration'
  | 'viewsPerDay'
  | 'engagementRate'
  | 'score';

type SortDirection = 'asc' | 'desc';

type ReelRow = {
  id: string | number;
  account: string;
  title: string;
  postedAt: string;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  duration: number;
  url: string;
  hashtags: string[];
  viewsPerDay: number;
  engagementRate: number;
  score: number;
  hotLevel: 'hot' | 'warm' | 'normal';
  autoTags: string[];
};

function formatNumber(n: number) {
  return new Intl.NumberFormat('es-AR').format(n || 0);
}

function formatDate(dateString?: string) {
  if (!dateString) return '-';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;

  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');

  return `${dd}/${mm}/${yyyy} - ${hh}:${mi}:${ss}`;
}

function formatDuration(seconds?: number) {
  if (!seconds || seconds < 0) return '-';
  const total = Math.floor(seconds);
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function getDaysSince(dateString?: string) {
  if (!dateString) return 1;
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return 1;
  const diffMs = Date.now() - date.getTime();
  return Math.max(diffMs / (1000 * 60 * 60 * 24), 1);
}

function pickNumber(item: any, keys: string[]) {
  for (const key of keys) {
    const value = item?.[key];
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '' && !isNaN(Number(value))) {
      return Number(value);
    }
  }
  return 0;
}

function pickString(item: any, keys: string[]) {
  for (const key of keys) {
    const value = item?.[key];
    if (typeof value === 'string' && value.trim() !== '') return value;
  }
  return '';
}

function pickArray(item: any, keys: string[]) {
  for (const key of keys) {
    const value = item?.[key];
    if (Array.isArray(value)) return value;
  }
  return [];
}

function percentileRank(value: number, values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  let count = 0;
  for (const v of sorted) {
    if (v <= value) count++;
  }
  return count / sorted.length;
}

function normalizeScore(value: number, values: number[]) {
  return percentileRank(value, values) * 100;
}

function detectAutoTags(title: string, hashtags: string[]) {
  const text = `${title} ${hashtags.join(' ')}`.toLowerCase();
  const tags: string[] = [];
  const hasAny = (words: string[]) => words.some((w) => text.includes(w));

  if (hasAny(['promo', 'promoción', 'promocion', 'off', 'descuento', 'cuotas', 'envío gratis', 'envio gratis'])) {
    tags.push('Promo');
  }
  if (hasAny(['podcast', 'episodio', 'entrevist', 'capítulo', 'capitulo'])) {
    tags.push('Podcast');
  }
  if (hasAny(['unboxing', 'abrimos', 'apertura'])) {
    tags.push('Unboxing');
  }
  if (hasAny(['tip', 'tips', 'idea', 'ideas', 'cómo', 'como'])) {
    tags.push('Tips');
  }
  if (hasAny(['antes y después', 'antes y despues', 'transformación', 'transformacion'])) {
    tags.push('Antes/Después');
  }
  if (hasAny(['vaso', 'taza', 'fanal', 'manta', 'almohadón', 'almohadon', 'ingresos', 'producto'])) {
    tags.push('Producto');
  }
  if (hasAny(['hogar', 'living', 'cocina', 'mesa', 'decoración', 'decoracion', 'deco', 'estilo'])) {
    tags.push('Deco');
  }
  if (hasAny(['equipo', 'detrás de escena', 'detras de escena', 'backstage'])) {
    tags.push('Behind scenes');
  }
  if (tags.length === 0) tags.push('General');
  return tags.slice(0, 3);
}

function captionLabel(title: string, index: number) {
  const clean = (title || '').replace(/\s+/g, ' ').trim();
  if (!clean) return `Reel ${index + 1}`;

  const words = clean.split(' ').slice(0, 4).join(' ');
  return words.length > 28 ? words.slice(0, 28) + '…' : words;
}

export default function Page() {
  const [activeTab, setActiveTab] = useState<TabKey>('tabla');

  const [handlesText, setHandlesText] = useState('tiendaballerina');
  const [loading, setLoading] = useState(false);
  const [apiRows, setApiRows] = useState<any[]>([]);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [sortKey, setSortKey] = useState<SortKey>('score');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  useEffect(() => {
    document.title = 'Dashboard de Reels - by TIENDA BALLERINA';
  }, []);

  async function fetchReelsFromApify() {
    try {
      setLoading(true);
      setError('');

      const handles = handlesText
        .split(/[\n,]/)
        .map((h) => h.trim())
        .filter(Boolean);

      const response = await fetch('/api/reels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handles }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.detail || data?.error || 'Error con Apify');
      }

      setApiRows(Array.isArray(data.items) ? data.items : []);
    } catch (err: any) {
      setError(err.message || 'Error desconocido');
    } finally {
      setLoading(false);
    }
  }

  function handleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(nextKey);
      setSortDirection('desc');
    }
  }

  const rawRows = useMemo(() => {
    return apiRows.map((item: any, index: number) => {
      const account = pickString(item, ['ownerUsername', 'username']) || '-';
      const title = pickString(item, ['caption', 'title']) || 'Sin caption';
      const postedAt = pickString(item, ['timestamp', 'takenAtTimestamp', 'createdAt']) || '';

      const views = pickNumber(item, [
        'playCount',
        'videoPlayCount',
        'videoViewCount',
        'viewsCount',
        'viewCount',
      ]);

      const likes = pickNumber(item, ['likesCount', 'likes']);
      const comments = pickNumber(item, ['commentsCount', 'comments']);
      const saves = pickNumber(item, ['savesCount', 'saveCount']);
      const duration = pickNumber(item, ['videoDuration', 'duration']);
      const url = pickString(item, ['url', 'inputUrl']);
      const hashtags = pickArray(item, ['hashtags']);

      const daysAgo = getDaysSince(postedAt);
      const viewsPerDay = views / daysAgo;
      const engagementRate = views > 0 ? ((likes + comments + saves) / views) * 100 : 0;

      return {
        id: item.id || index,
        account,
        title,
        postedAt,
        views,
        likes,
        comments,
        saves,
        duration,
        url,
        hashtags,
        viewsPerDay,
        engagementRate,
      };
    });
  }, [apiRows]);

  const rowsWithScore = useMemo<ReelRow[]>(() => {
    const allViews = rawRows.map((r) => r.views);
    const allViewsPerDay = rawRows.map((r) => r.viewsPerDay);
    const allER = rawRows.map((r) => r.engagementRate);
    const allComments = rawRows.map((r) => r.comments);

    return rawRows.map((row) => {
      const recencyDays = getDaysSince(row.postedAt);
      const freshnessScore = Math.max(0, 100 - recencyDays * 3);

      const viewsScore = normalizeScore(row.views, allViews);
      const velocityScore = normalizeScore(row.viewsPerDay, allViewsPerDay);
      const erScore = normalizeScore(row.engagementRate, allER);
      const commentsScore = normalizeScore(row.comments, allComments);

      const score =
        viewsScore * 0.28 +
        velocityScore * 0.30 +
        erScore * 0.24 +
        freshnessScore * 0.10 +
        commentsScore * 0.08;

      let hotLevel: ReelRow['hotLevel'] = 'normal';
      if (velocityScore >= 85 || (recencyDays <= 5 && row.viewsPerDay > 20000)) {
        hotLevel = 'hot';
      } else if (velocityScore >= 65 || row.engagementRate >= 4) {
        hotLevel = 'warm';
      }

      return {
        ...row,
        score,
        hotLevel,
        autoTags: detectAutoTags(row.title, row.hashtags),
      };
    });
  }, [rawRows]);

  const filteredRows = useMemo(() => {
    let rows = [...rowsWithScore];

    rows = rows.filter((row) => {
      const searchText = search.toLowerCase().trim();

      const matchesSearch =
        !searchText ||
        row.account.toLowerCase().includes(searchText) ||
        row.title.toLowerCase().includes(searchText) ||
        row.hashtags.join(' ').toLowerCase().includes(searchText) ||
        row.autoTags.join(' ').toLowerCase().includes(searchText);

      const matchesAccount = accountFilter === 'all' ? true : row.account === accountFilter;

      const rowDate = row.postedAt ? new Date(row.postedAt) : null;
      const matchesFrom = !fromDate || !rowDate || rowDate >= new Date(`${fromDate}T00:00:00`);
      const matchesTo = !toDate || !rowDate || rowDate <= new Date(`${toDate}T23:59:59`);

      return matchesSearch && matchesAccount && matchesFrom && matchesTo;
    });

    rows.sort((a, b) => {
      const direction = sortDirection === 'asc' ? 1 : -1;
      const aValue = a[sortKey];
      const bValue = b[sortKey];

      if (typeof aValue === 'number' && typeof bValue === 'number') {
        return (aValue - bValue) * direction;
      }

      const aText = String(aValue || '').toLowerCase();
      const bText = String(bValue || '').toLowerCase();

      if (aText < bText) return -1 * direction;
      if (aText > bText) return 1 * direction;
      return 0;
    });

    return rows;
  }, [rowsWithScore, search, accountFilter, fromDate, toDate, sortKey, sortDirection]);

  const summary = useMemo(() => {
    return {
      totalViews: filteredRows.reduce((acc, r) => acc + r.views, 0),
      totalLikes: filteredRows.reduce((acc, r) => acc + r.likes, 0),
      totalComments: filteredRows.reduce((acc, r) => acc + r.comments, 0),
      totalSaves: filteredRows.reduce((acc, r) => acc + r.saves, 0),
      avgEngagement:
        filteredRows.length > 0
          ? filteredRows.reduce((acc, r) => acc + r.engagementRate, 0) / filteredRows.length
          : 0,
      avgViewsPerDay:
        filteredRows.length > 0
          ? filteredRows.reduce((acc, r) => acc + r.viewsPerDay, 0) / filteredRows.length
          : 0,
      hotCount: filteredRows.filter((r) => r.hotLevel === 'hot').length,
    };
  }, [filteredRows]);

  const hotReels = useMemo(() => {
    return filteredRows
      .filter((r) => r.hotLevel !== 'normal')
      .sort((a, b) => b.viewsPerDay - a.viewsPerDay)
      .slice(0, 6);
  }, [filteredRows]);

  const accounts = Array.from(new Set(rowsWithScore.map((r) => r.account))).filter(Boolean);

  const insightsTopViews = useMemo(() => {
    return [...filteredRows]
      .sort((a, b) => b.views - a.views)
      .slice(0, 8)
      .map((r, index) => ({
        name: captionLabel(r.title, index),
        fullTitle: r.title,
        account: r.account,
        value: r.views,
      }));
  }, [filteredRows]);

  const insightsTopLikes = useMemo(() => {
    return [...filteredRows]
      .sort((a, b) => b.likes - a.likes)
      .slice(0, 8)
      .map((r, index) => ({
        name: captionLabel(r.title, index),
        fullTitle: r.title,
        account: r.account,
        value: r.likes,
      }));
  }, [filteredRows]);

  const insightsTopComments = useMemo(() => {
    return [...filteredRows]
      .sort((a, b) => b.comments - a.comments)
      .slice(0, 8)
      .map((r, index) => ({
        name: captionLabel(r.title, index),
        fullTitle: r.title,
        account: r.account,
        value: r.comments,
      }));
  }, [filteredRows]);

  const reelsPerDay = useMemo(() => {
    const sourceRows =
      !fromDate && !toDate
        ? filteredRows.filter((row) => {
            if (!row.postedAt) return false;
            const d = new Date(row.postedAt);
            const cutoff = new Date();
            cutoff.setDate(cutoff.getDate() - 30);
            return d >= cutoff;
          })
        : filteredRows;

    const counts = new Map<string, number>();

    for (const row of sourceRows) {
      if (!row.postedAt) continue;
      const d = new Date(row.postedAt);
      const key = `${String(d.getDate()).padStart(2, '0')}/${String(
        d.getMonth() + 1
      ).padStart(2, '0')}/${d.getFullYear()}`;

      counts.set(key, (counts.get(key) || 0) + 1);
    }

    return Array.from(counts.entries())
      .map(([date, reels]) => ({ date, reels }))
      .sort((a, b) => {
        const [da, ma, ya] = a.date.split('/').map(Number);
        const [db, mb, yb] = b.date.split('/').map(Number);
        return new Date(ya, ma - 1, da).getTime() - new Date(yb, mb - 1, db).getTime();
      });
  }, [filteredRows, fromDate, toDate]);

  const tagDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of filteredRows) {
      for (const tag of row.autoTags) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredRows]);

  const COLORS = ['#8b5cf6', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#a855f7', '#64748b'];

  function sortLabel(label: string, key: SortKey) {
    if (sortKey !== key) return label;
    return `${label} ${sortDirection === 'asc' ? '↑' : '↓'}`;
  }

  function exportCSV() {
    if (filteredRows.length === 0) return;

    const headers = [
      'Cuenta',
      'Caption',
      'Fecha publicación',
      'Vistas',
      'Likes',
      'Comentarios',
      'Guardados',
      'Duración',
      'Hashtags',
      'Tags automáticos',
      'Views/día',
      'ER',
      'Score',
      'Hot level',
      'URL',
    ];

    const escapeCSV = (value: any) => {
      const str = String(value ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };

    const lines = filteredRows.map((row) =>
      [
        row.account,
        row.title,
        formatDate(row.postedAt),
        row.views,
        row.likes,
        row.comments,
        row.saves,
        formatDuration(row.duration),
        row.hashtags.join(', '),
        row.autoTags.join(', '),
        Math.round(row.viewsPerDay),
        row.engagementRate.toFixed(2) + '%',
        Math.round(row.score),
        row.hotLevel,
        row.url,
      ]
        .map(escapeCSV)
        .join(',')
    );

    const csv = [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const blobUrl = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = 'reels_dashboard_tibal.csv';
    link.click();

    URL.revokeObjectURL(blobUrl);
  }

  const theme = {
    pageBg: '#111315',
    cardBg: '#1b1e22',
    cardBorder: '#2a2f36',
    text: '#f4f4f5',
    textSoft: '#a1a1aa',
    inputBg: '#15181c',
    inputBorder: '#343a40',
    thBg: '#1b1e22',
    rowBorder: '#2b3138',
    buttonBg: '#f4f4f5',
    buttonText: '#111315',
    secondaryButtonBg: '#23272d',
    secondaryButtonText: '#f4f4f5',
    link: '#8ab4ff',
    hot: '#ef4444',
    warm: '#f59e0b',
    normal: '#64748b',
    badgeBg: '#262b31',
    tabActive: '#f4f4f5',
    tabActiveText: '#111315',
    tabIdle: '#23272d',
    tabIdleText: '#f4f4f5',
    chartGrid: '#2f3640',
  };

  return (
    <main
      style={{
        background: theme.pageBg,
        minHeight: '100vh',
        padding: '24px',
        color: theme.text,
      }}
    >
      <div style={{ maxWidth: '1720px', margin: '0 auto' }}>
        <div
          style={{
            background: theme.cardBg,
            borderRadius: '20px',
            padding: '24px',
            marginBottom: '20px',
            boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
            border: `1px solid ${theme.cardBorder}`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div>
              <h1 style={{ fontSize: '32px', marginBottom: '8px' }}>Dashboard de Reels - by TIENDA BALLERINA</h1>
              <p style={{ color: theme.textSoft }}>
                Monitoreo de reels con tabla operativa e insights visuales en pestañas separadas.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <TabButton active={activeTab === 'tabla'} onClick={() => setActiveTab('tabla')} theme={theme}>
                Tabla
              </TabButton>
              <TabButton active={activeTab === 'insights'} onClick={() => setActiveTab('insights')} theme={theme}>
                Insights
              </TabButton>
            </div>
          </div>
        </div>

        <div
          style={{
            background: theme.cardBg,
            padding: '20px',
            borderRadius: '20px',
            marginBottom: '20px',
            boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
            border: `1px solid ${theme.cardBorder}`,
          }}
        >
          <h3 style={{ marginBottom: '10px' }}>Cuentas a monitorear</h3>

          <input
            type="text"
            value={handlesText}
            onChange={(e) => setHandlesText(e.target.value)}
            placeholder="tiendaballerina, zarahome, ikea"
            style={{
              ...inputStyle,
              background: theme.inputBg,
              border: `1px solid ${theme.inputBorder}`,
              color: theme.text,
              marginBottom: '10px',
            }}
          />

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              onClick={fetchReelsFromApify}
              disabled={loading}
              style={{
                ...primaryButtonStyle,
                background: loading ? '#999' : theme.buttonBg,
                color: theme.buttonText,
              }}
            >
              {loading ? 'Cargando...' : 'Actualizar'}
            </button>

            <button
              onClick={exportCSV}
              disabled={filteredRows.length === 0}
              style={{
                ...secondaryButtonStyle,
                background: theme.secondaryButtonBg,
                color: theme.secondaryButtonText,
                border: `1px solid ${theme.cardBorder}`,
                opacity: filteredRows.length === 0 ? 0.6 : 1,
              }}
            >
              Exportar CSV
            </button>
          </div>

          <p style={{ marginTop: '10px', color: theme.textSoft, fontSize: '13px' }}>
            Podés separar cuentas con coma.
          </p>

          {error && <p style={{ color: '#ef4444', marginTop: '10px' }}>{error}</p>}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
            gap: '16px',
            marginBottom: '20px',
          }}
        >
          <StatCard title="Vistas totales" value={formatNumber(summary.totalViews)} theme={theme} />
          <StatCard title="Likes totales" value={formatNumber(summary.totalLikes)} theme={theme} />
          <StatCard title="Comentarios" value={formatNumber(summary.totalComments)} theme={theme} />
          <StatCard title="Guardados" value={formatNumber(summary.totalSaves)} theme={theme} />
          <StatCard title="ER promedio" value={`${summary.avgEngagement.toFixed(2)}%`} theme={theme} />
          <StatCard title="Reels hot" value={formatNumber(summary.hotCount)} theme={theme} />
        </div>

        {activeTab === 'tabla' ? (
          <>
            <div
              style={{
                background: theme.cardBg,
                borderRadius: '20px',
                padding: '20px',
                marginBottom: '20px',
                boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
                border: `1px solid ${theme.cardBorder}`,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '2fr 1fr 1fr 1fr',
                  gap: '12px',
                }}
              >
                <input
                  type="text"
                  placeholder="Buscar por cuenta, caption, hashtag o tag..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{
                    ...inputStyle,
                    background: theme.inputBg,
                    border: `1px solid ${theme.inputBorder}`,
                    color: theme.text,
                  }}
                />

                <select
                  value={accountFilter}
                  onChange={(e) => setAccountFilter(e.target.value)}
                  style={{
                    ...inputStyle,
                    background: theme.inputBg,
                    border: `1px solid ${theme.inputBorder}`,
                    color: theme.text,
                  }}
                >
                  <option value="all">Todas las cuentas</option>
                  {accounts.map((acc) => (
                    <option key={acc} value={acc}>
                      {acc}
                    </option>
                  ))}
                </select>

                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  style={{
                    ...inputStyle,
                    background: theme.inputBg,
                    border: `1px solid ${theme.inputBorder}`,
                    color: theme.text,
                  }}
                />

                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  style={{
                    ...inputStyle,
                    background: theme.inputBg,
                    border: `1px solid ${theme.inputBorder}`,
                    color: theme.text,
                  }}
                />
              </div>
            </div>

            <div
              style={{
                background: theme.cardBg,
                borderRadius: '20px',
                padding: '20px',
                marginBottom: '20px',
                boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
                border: `1px solid ${theme.cardBorder}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
                <h2 style={{ fontSize: '22px' }}>Alertas de reels hot</h2>
                <p style={{ color: theme.textSoft, fontSize: '14px' }}>
                  Detectados por velocidad, frescura y engagement
                </p>
              </div>

              {hotReels.length === 0 ? (
                <p style={{ color: theme.textSoft }}>Todavía no hay reels hot con los filtros actuales.</p>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: '16px',
                  }}
                >
                  {hotReels.map((row) => (
                    <div
                      key={row.id}
                      style={{
                        border: `1px solid ${theme.cardBorder}`,
                        borderRadius: '16px',
                        padding: '16px',
                        background: theme.cardBg,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', marginBottom: '8px' }}>
                        <strong>{row.account}</strong>
                        <HotBadge level={row.hotLevel} theme={theme} />
                      </div>

                      <div style={{ color: theme.textSoft, fontSize: '13px', marginBottom: '10px' }}>
                        {formatDate(row.postedAt)}
                      </div>

                      <div style={{ lineHeight: 1.45, marginBottom: '12px' }}>
                        {row.title.slice(0, 120)}
                        {row.title.length > 120 ? '...' : ''}
                      </div>

                      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', color: theme.textSoft, fontSize: '13px', marginBottom: '12px' }}>
                        <span>Views/día: {formatNumber(Math.round(row.viewsPerDay))}</span>
                        <span>ER: {row.engagementRate.toFixed(2)}%</span>
                        <span>Score: {Math.round(row.score)}</span>
                      </div>

                      <a
                        href={row.url}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          display: 'inline-block',
                          padding: '8px 12px',
                          background: theme.buttonBg,
                          color: theme.buttonText,
                          borderRadius: '8px',
                          textDecoration: 'none',
                          fontSize: '13px',
                          fontWeight: 600,
                        }}
                      >
                        Ver reel
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              style={{
                background: theme.cardBg,
                borderRadius: '20px',
                padding: '20px',
                boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
                border: `1px solid ${theme.cardBorder}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
                <h2 style={{ fontSize: '22px' }}>Ranking de reels</h2>
                <p style={{ color: theme.textSoft, fontSize: '14px' }}>{filteredRows.length} reels</p>
              </div>

              <div
                style={{
                  overflow: 'auto',
                  maxHeight: '72vh',
                  border: `1px solid ${theme.cardBorder}`,
                  borderRadius: '12px',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', background: theme.cardBg }}>
                  <thead>
                    <tr>
                      <SortableTh label="Hot" theme={theme} />
                      <SortableTh label={sortLabel('Cuenta', 'account')} onClick={() => handleSort('account')} theme={theme} />
                      <SortableTh label={sortLabel('Caption', 'title')} onClick={() => handleSort('title')} theme={theme} />
                      <SortableTh label={sortLabel('Fecha publicación', 'postedAt')} onClick={() => handleSort('postedAt')} theme={theme} />
                      <SortableTh label={sortLabel('Vistas', 'views')} onClick={() => handleSort('views')} theme={theme} />
                      <SortableTh label={sortLabel('Likes', 'likes')} onClick={() => handleSort('likes')} theme={theme} />
                      <SortableTh label={sortLabel('Comentarios', 'comments')} onClick={() => handleSort('comments')} theme={theme} />
                      <SortableTh label={sortLabel('Guardados', 'saves')} onClick={() => handleSort('saves')} theme={theme} />
                      <SortableTh label={sortLabel('Duración', 'duration')} onClick={() => handleSort('duration')} theme={theme} />
                      <SortableTh label="Tags automáticos" theme={theme} />
                      <SortableTh label={sortLabel('Views/día', 'viewsPerDay')} onClick={() => handleSort('viewsPerDay')} theme={theme} />
                      <SortableTh label={sortLabel('ER', 'engagementRate')} onClick={() => handleSort('engagementRate')} theme={theme} />
                      <SortableTh label={sortLabel('Score', 'score')} onClick={() => handleSort('score')} theme={theme} />
                      <SortableTh label="Reel" theme={theme} />
                    </tr>
                  </thead>

                  <tbody>
                    {filteredRows.map((row) => (
                      <ExpandableRow key={row.id} row={row} theme={theme} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '20px',
                marginBottom: '20px',
              }}
            >
              <ChartCard title="Top reels por vistas" theme={theme}>
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart data={insightsTopViews}>
                    <XAxis
                      dataKey="name"
                      tick={{ fill: theme.textSoft, fontSize: 11 }}
                      interval={0}
                      angle={-12}
                      textAnchor="end"
                      height={60}
                    />
                    <YAxis tick={{ fill: theme.textSoft, fontSize: 12 }} />
                    <Tooltip
                      formatter={(value: any) => [formatNumber(Number(value)), 'Vistas']}
                      labelFormatter={(_, payload: any) => {
                        const row = payload?.[0]?.payload;
                        return row ? `${row.account} — ${row.fullTitle}` : '';
                      }}
                      contentStyle={{
                        background: theme.cardBg,
                        border: `1px solid ${theme.cardBorder}`,
                        color: theme.text,
                      }}
                    />
                    <Bar dataKey="value" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="Top reels por likes" theme={theme}>
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart data={insightsTopLikes}>
                    <XAxis
                      dataKey="name"
                      tick={{ fill: theme.textSoft, fontSize: 11 }}
                      interval={0}
                      angle={-12}
                      textAnchor="end"
                      height={60}
                    />
                    <YAxis tick={{ fill: theme.textSoft, fontSize: 12 }} />
                    <Tooltip
                      formatter={(value: any) => [formatNumber(Number(value)), 'Likes']}
                      labelFormatter={(_, payload: any) => {
                        const row = payload?.[0]?.payload;
                        return row ? `${row.account} — ${row.fullTitle}` : '';
                      }}
                      contentStyle={{
                        background: theme.cardBg,
                        border: `1px solid ${theme.cardBorder}`,
                        color: theme.text,
                      }}
                    />
                    <Bar dataKey="value" fill="#22c55e" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '20px',
                marginBottom: '20px',
              }}
            >
              <ChartCard title="Top reels por comentarios" theme={theme}>
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart data={insightsTopComments}>
                    <XAxis
                      dataKey="name"
                      tick={{ fill: theme.textSoft, fontSize: 11 }}
                      interval={0}
                      angle={-12}
                      textAnchor="end"
                      height={60}
                    />
                    <YAxis tick={{ fill: theme.textSoft, fontSize: 12 }} />
                    <Tooltip
                      formatter={(value: any) => [formatNumber(Number(value)), 'Comentarios']}
                      labelFormatter={(_, payload: any) => {
                        const row = payload?.[0]?.payload;
                        return row ? `${row.account} — ${row.fullTitle}` : '';
                      }}
                      contentStyle={{
                        background: theme.cardBg,
                        border: `1px solid ${theme.cardBorder}`,
                        color: theme.text,
                      }}
                    />
                    <Bar dataKey="value" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard
                title={
                  !fromDate && !toDate
                    ? 'Cantidad de reels por día (últimos 30 días)'
                    : 'Cantidad de reels por día'
                }
                theme={theme}
              >
                <ResponsiveContainer width="100%" height={320}>
                  <LineChart data={reelsPerDay}>
                    <CartesianGrid stroke={theme.chartGrid} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fill: theme.textSoft, fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fill: theme.textSoft, fontSize: 12 }} />
                    <Tooltip
                      formatter={(value: any) => [formatNumber(Number(value)), 'Reels']}
                      contentStyle={{
                        background: theme.cardBg,
                        border: `1px solid ${theme.cardBorder}`,
                        color: theme.text,
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="reels"
                      stroke="#06b6d4"
                      strokeWidth={3}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr',
                gap: '20px',
              }}
            >
              <ChartCard title="Distribución de tags automáticos" theme={theme}>
                <ResponsiveContainer width="100%" height={340}>
                  <PieChart>
                    <Pie
                      data={tagDistribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={110}
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                    >
                      {tagDistribution.map((_, index) => (
                        <Cell key={index} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: theme.cardBg,
                        border: `1px solid ${theme.cardBorder}`,
                        color: theme.text,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function TabButton({
  active,
  children,
  onClick,
  theme,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
  theme: any;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '10px 16px',
        borderRadius: '10px',
        border: 'none',
        cursor: 'pointer',
        fontWeight: 700,
        background: active ? theme.tabActive : theme.tabIdle,
        color: active ? theme.tabActiveText : theme.tabIdleText,
      }}
    >
      {children}
    </button>
  );
}

function ChartCard({
  title,
  children,
  theme,
}: {
  title: string;
  children: React.ReactNode;
  theme: any;
}) {
  return (
    <div
      style={{
        background: theme.cardBg,
        borderRadius: '20px',
        padding: '20px',
        boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
        border: `1px solid ${theme.cardBorder}`,
      }}
    >
      <h3 style={{ marginBottom: '14px' }}>{title}</h3>
      {children}
    </div>
  );
}

function StatCard({
  title,
  value,
  theme,
}: {
  title: string;
  value: string;
  theme: any;
}) {
  return (
    <div
      style={{
        background: theme.cardBg,
        borderRadius: '20px',
        padding: '20px',
        boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
        border: `1px solid ${theme.cardBorder}`,
      }}
    >
      <div style={{ fontSize: '14px', color: theme.textSoft, marginBottom: '8px' }}>{title}</div>
      <div style={{ fontSize: '28px', fontWeight: 700 }}>{value}</div>
    </div>
  );
}

function SortableTh({
  label,
  onClick,
  theme,
}: {
  label: string;
  onClick?: () => void;
  theme: any;
}) {
  return (
    <th
      onClick={onClick}
      style={{
        textAlign: 'left',
        padding: '12px',
        borderBottom: `1px solid ${theme.cardBorder}`,
        color: theme.textSoft,
        fontSize: '14px',
        verticalAlign: 'top',
        cursor: onClick ? 'pointer' : 'default',
        userSelect: 'none',
        position: 'sticky',
        top: 0,
        background: theme.thBg,
        zIndex: 2,
        boxShadow: `0 1px 0 ${theme.cardBorder}`,
      }}
    >
      {label}
    </th>
  );
}

function HotBadge({
  level,
  theme,
}: {
  level: 'hot' | 'warm' | 'normal';
  theme: any;
}) {
  const map = {
    hot: { label: 'HOT', color: theme.hot },
    warm: { label: 'WARM', color: theme.warm },
    normal: { label: 'NORMAL', color: theme.normal },
  };

  return (
    <span
      style={{
        display: 'inline-block',
        padding: '4px 8px',
        borderRadius: '999px',
        fontSize: '11px',
        fontWeight: 700,
        background: theme.badgeBg,
        color: map[level].color,
      }}
    >
      {map[level].label}
    </span>
  );
}

function ExpandableRow({
  row,
  theme,
}: {
  row: ReelRow;
  theme: any;
}) {
  const [expanded, setExpanded] = useState(false);

  const maxChars = 110;
  const needsTrim = row.title.length > maxChars;
  const captionToShow =
    expanded || !needsTrim ? row.title : row.title.slice(0, maxChars).trim() + '...';

  return (
    <tr>
      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        <HotBadge level={row.hotLevel} theme={theme} />
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}`, fontWeight: 600 }}>
        {row.account}
      </td>

      <td
        style={{
          ...tdStyle,
          borderBottom: `1px solid ${theme.rowBorder}`,
          maxWidth: '340px',
        }}
      >
        <div style={{ lineHeight: 1.5, whiteSpace: 'normal' }}>
          {captionToShow}
          {needsTrim && (
            <button
              onClick={() => setExpanded((prev) => !prev)}
              style={{
                marginLeft: '8px',
                padding: 0,
                border: 'none',
                background: 'transparent',
                color: theme.link,
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              {expanded ? 'ver menos' : 'ver más'}
            </button>
          )}
        </div>
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {formatDate(row.postedAt)}
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {formatNumber(row.views)}
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {formatNumber(row.likes)}
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {formatNumber(row.comments)}
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {row.saves > 0 ? formatNumber(row.saves) : '-'}
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {formatDuration(row.duration)}
      </td>

      <td
        style={{
          ...tdStyle,
          borderBottom: `1px solid ${theme.rowBorder}`,
          maxWidth: '210px',
        }}
      >
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {row.autoTags.map((tag) => (
            <span
              key={tag}
              style={{
                display: 'inline-block',
                padding: '4px 8px',
                borderRadius: '999px',
                fontSize: '11px',
                background: theme.badgeBg,
                color: theme.textSoft,
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {formatNumber(Math.round(row.viewsPerDay))}
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {row.engagementRate.toFixed(2)}%
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {Math.round(row.score)}
      </td>

      <td style={{ ...tdStyle, borderBottom: `1px solid ${theme.rowBorder}` }}>
        {row.url ? (
          <a
            href={row.url}
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'inline-block',
              padding: '8px 12px',
              background: theme.buttonBg,
              color: theme.buttonText,
              borderRadius: '8px',
              textDecoration: 'none',
              fontSize: '13px',
              fontWeight: 600,
            }}
          >
            Ver reel
          </a>
        ) : (
          '-'
        )}
      </td>
    </tr>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: '12px',
  fontSize: '14px',
  outline: 'none',
};

const primaryButtonStyle: React.CSSProperties = {
  padding: '10px 16px',
  borderRadius: '10px',
  border: 'none',
  cursor: 'pointer',
  fontWeight: 600,
};

const secondaryButtonStyle: React.CSSProperties = {
  padding: '10px 16px',
  borderRadius: '10px',
  cursor: 'pointer',
  fontWeight: 600,
};

const tdStyle: React.CSSProperties = {
  padding: '12px',
  fontSize: '14px',
  verticalAlign: 'top',
};
